import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileDown,
  Settings as SettingsIcon,
  Sparkles,
} from 'lucide-react';
import { generateStudyGuide } from '../core/gemini';
import {
  clearLegacyGuideStorage,
  DEFAULT_SETTINGS,
  getSettings,
  getStudyGuide,
  savePrintPayload,
  saveSettings,
  saveStudyGuide,
} from '../core/storage';
import { buildVisualOnlySegments, segmentTranscript } from '../core/transcript';
import { ProgressStepper } from './components/ProgressStepper';
import { SectionCard } from './components/SectionCard';
import { SettingsView } from './components/SettingsView';
import type {
  CapturedFrame,
  ExtensionMessage,
  ExtensionSettings,
  ExtractedLecturePayload,
  PipelineStage,
  PrintPreferences,
  SegmentFrames,
  StudyGuide,
} from '../types/notes';

type ActiveTab = 'notes' | 'settings';

async function getActiveYouTubeTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !tab.url.includes('youtube.com/watch')) {
    throw new Error('Open a YouTube lecture watch page (youtube.com/watch?v=...) first.');
  }
  return tab.id;
}

async function sendTabMessage<TResponse>(tabId: number, message: ExtensionMessage): Promise<TResponse> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as TResponse;
  } catch {
    throw new Error('Could not reach the YouTube tab. Refresh the YouTube page and try again.');
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('notes');
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [guide, setGuide] = useState<StudyGuide | null>(null);
  const [stage, setStage] = useState<PipelineStage>('idle');
  const [progressDetail, setProgressDetail] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [printPrefs, setPrintPrefs] = useState<PrintPreferences>({
    density: 'spacious',
    monochrome: false,
  });

  useEffect(() => {
    clearLegacyGuideStorage()
      .catch(() => {})
      .then(() => Promise.all([getSettings(), getStudyGuide()]))
      .then(([loadedSettings, loadedGuide]) => {
        setSettings(loadedSettings);
        if (loadedGuide) {
          setGuide(loadedGuide);
        }
      });
  }, []);

  const handleSaveSettings = async (next: ExtensionSettings) => {
    await saveSettings(next);
    setSettings(next);
  };

  const handleGenerateNotes = async () => {
    setErrorMessage('');
    if (!settings.apiKey.trim()) {
      setErrorMessage('Add your Gemini API key in Settings before generating notes.');
      setActiveTab('settings');
      return;
    }

    try {
      const tabId = await getActiveYouTubeTabId();

      setStage('fetching_transcript');
      setProgressDetail('Reading YouTube captions and chapter markers...');
      const extractRes = await sendTabMessage<{
        ok: boolean;
        payload?: ExtractedLecturePayload;
        error?: string;
      }>(tabId, { type: 'EXTRACT_TRANSCRIPT' });

      if (!extractRes.ok || !extractRes.payload) {
        throw new Error(extractRes.error || 'Failed to extract transcript.');
      }

      const { metadata, cues, chapters } = extractRes.payload;
      const isVisualOnly = cues.length === 0;
      const segments = isVisualOnly
        ? buildVisualOnlySegments(chapters, metadata.durationSec)
        : segmentTranscript(cues, chapters, metadata.durationSec);
      if (segments.length === 0) {
        throw new Error('Could not determine lecture duration or segments for this video.');
      }

      setStage('sampling_frames');
      setProgressDetail(
        isVisualOnly
          ? `No captions returned by YouTube; capturing sharpest whiteboard/slide frames across ${segments.length} segments...`
          : `Scoring crisp whiteboard & slide frames across ${segments.length} segments...`
      );
      const sampleRes = await sendTabMessage<{
        ok: boolean;
        frames?: SegmentFrames[];
        error?: string;
      }>(tabId, {
        type: 'SAMPLE_SEGMENT_FRAMES',
        segments: segments.map((s) => ({
          index: s.index,
          startSec: s.startSec,
          endSec: s.endSec,
        })),
      });

      if (!sampleRes.ok || !sampleRes.frames) {
        throw new Error(sampleRes.error || 'Failed to capture video frames.');
      }

      const framesMap = new Map<number, CapturedFrame[]>();
      for (const item of sampleRes.frames) {
        framesMap.set(item.segmentIndex, item.candidates);
      }

      setStage('generating_notes');
      setProgressDetail(`Generating structured notes (0 / ${segments.length})...`);
      const generated = await generateStudyGuide({
        apiKey: settings.apiKey,
        model: settings.model,
        metadata,
        segments,
        framesBySegment: framesMap,
        onProgress: (completed, total) => {
          setProgressDetail(`Generating structured notes (${completed} / ${total})...`);
        },
      });

      await saveStudyGuide(generated);
      setGuide(generated);
      setStage('ready');
      setProgressDetail(`Ready — ${generated.sections.length} study sections created.`);
    } catch (error) {
      setStage('error');
      setProgressDetail('');
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSeekVideo = async (seconds: number) => {
    try {
      const tabId = await getActiveYouTubeTabId();
      await sendTabMessage(tabId, { type: 'SEEK_VIDEO', seconds });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSelectFrame = async (sectionId: string, frameIndex: number) => {
    if (!guide) {
      return;
    }
    const updated: StudyGuide = {
      ...guide,
      sections: guide.sections.map((section) =>
        section.id === sectionId ? { ...section, bestFrameIndex: frameIndex } : section
      ),
    };
    setGuide(updated);
    await saveStudyGuide(updated);
  };

  const handleCaptureCurrentFrame = async (sectionId: string) => {
    if (!guide) {
      return;
    }
    try {
      const tabId = await getActiveYouTubeTabId();
      const res = await sendTabMessage<{ ok: boolean; frame?: CapturedFrame; error?: string }>(
        tabId,
        { type: 'CAPTURE_CURRENT_FRAME' }
      );
      if (!res.ok || !res.frame) {
        throw new Error(res.error || 'Could not capture the current frame.');
      }
      const capturedFrame = res.frame;
      const updated: StudyGuide = {
        ...guide,
        sections: guide.sections.map((section) => {
          if (section.id !== sectionId) {
            return section;
          }
          const nextCandidates = [...section.candidates, capturedFrame];
          return {
            ...section,
            candidates: nextCandidates,
            bestFrameIndex: nextCandidates.length - 1,
          };
        }),
      };
      setGuide(updated);
      await saveStudyGuide(updated);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleExportPdf = async () => {
    if (!guide) {
      return;
    }
    setErrorMessage('');
    try {
      await savePrintPayload({ guide, preferences: printPrefs });
      const printUrl = chrome.runtime.getURL('print.html');
      if (chrome.tabs?.create) {
        await chrome.tabs.create({ url: printUrl });
      } else {
        window.open(printUrl, '_blank');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const isRunning =
    stage === 'fetching_transcript' ||
    stage === 'sampling_frames' ||
    stage === 'generating_notes';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold leading-tight text-slate-900">LectureSnap AI</h1>
              <p className="text-[10px] text-slate-500">YouTube to Exam-Ready Notes</p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeTab === 'notes'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Notes
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeTab === 'settings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SettingsIcon className="h-3.5 w-3.5" />
              Settings
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 p-3.5 space-y-3">
        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div className="flex-1">{errorMessage}</div>
          </div>
        )}

        {activeTab === 'settings' ? (
          <SettingsView settings={settings} onSave={handleSaveSettings} />
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateNotes}
                  disabled={isRunning}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isRunning ? 'Processing Lecture...' : 'Generate Notes'}
                </button>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={!guide || isRunning}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Export PDF
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-slate-500">PDF Layout:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPrintPrefs((prev) => ({
                        ...prev,
                        density: prev.density === 'compact' ? 'spacious' : 'compact',
                      }))
                    }
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {printPrefs.density === 'compact' ? 'Compact' : 'Spacious'}
                  </button>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={printPrefs.monochrome}
                    onChange={(e) =>
                      setPrintPrefs((prev) => ({ ...prev, monochrome: e.target.checked }))
                    }
                    className="accent-slate-800"
                  />
                  <span>B&amp;W Print Mode</span>
                </label>
              </div>
            </div>

            <ProgressStepper stage={stage} detail={progressDetail} />

            {guide ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs">
                  <h2 className="text-sm font-bold text-slate-900 leading-snug">
                    {guide.videoTitle}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {guide.channelName} • {guide.sections.length} sections
                  </p>
                </div>

                {guide.sections.map((section, idx) => (
                  <SectionCard
                    key={section.id}
                    section={section}
                    index={idx}
                    onSeek={handleSeekVideo}
                    onSelectFrame={handleSelectFrame}
                    onCaptureCurrentFrame={handleCaptureCurrentFrame}
                  />
                ))}
              </div>
            ) : (
              stage === 'idle' && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-2">
                  <BookOpen className="mx-auto h-7 w-7 text-indigo-500" />
                  <h2 className="text-xs font-semibold text-slate-900">
                    Ready to capture your lecture
                  </h2>
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Navigate to any YouTube lecture video and click <strong>Generate Notes</strong> to extract the transcript, rank the clearest slide/board frames, and build structured notes.
                  </p>
                </div>
              )
            )}
          </>
        )}
      </main>
    </div>
  );
}
