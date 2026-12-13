import { Camera, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { MathBlock } from './MathBlock';
import type { StudySection } from '../../types/notes';

interface SectionCardProps {
  section: StudySection;
  index: number;
  onSeek: (seconds: number) => void;
  onSelectFrame: (sectionId: string, frameIndex: number) => void;
  onCaptureCurrentFrame: (sectionId: string) => void;
}

export function SectionCard({
  section,
  index,
  onSeek,
  onSelectFrame,
  onCaptureCurrentFrame,
}: SectionCardProps) {
  const candidates = section.candidates;
  const activeIdx = Math.max(0, Math.min(candidates.length - 1, section.bestFrameIndex));
  const activeFrame = candidates[activeIdx];

  const handleCycleNext = () => {
    if (candidates.length <= 1) {
      return;
    }
    onSelectFrame(section.id, (activeIdx + 1) % candidates.length);
  };

  const handleCyclePrev = () => {
    if (candidates.length <= 1) {
      return;
    }
    onSelectFrame(section.id, (activeIdx - 1 + candidates.length) % candidates.length);
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
            Section {index + 1}
          </div>
          <h3 className="text-sm font-bold text-slate-900 leading-snug">{section.title}</h3>
        </div>
        <button
          type="button"
          onClick={() => onSeek(section.timestampSec)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
          title="Jump video to this section"
        >
          <Clock className="h-3 w-3" />
          {section.timestamp}
        </button>
      </div>

      {activeFrame ? (
        <div className="space-y-1.5">
          <div className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
            <img
              src={activeFrame.dataUrl}
              alt={`${section.title} frame`}
              onClick={handleCycleNext}
              className="w-full cursor-pointer object-contain aspect-video"
              title="Click image to switch between captured angles"
            />
            <div className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
              Frame {activeIdx + 1}/{candidates.length} • {activeFrame.timestamp}
            </div>
            {candidates.length > 1 && (
              <div className="absolute right-2 top-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCyclePrev}
                  className="rounded bg-black/70 p-1 text-white hover:bg-black"
                  aria-label="Previous candidate frame"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCycleNext}
                  className="rounded bg-black/70 p-1 text-white hover:bg-black"
                  aria-label="Next candidate frame"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {candidates.map((candidate, candidateIdx) => (
                <button
                  key={`${section.id}-cand-${candidateIdx}`}
                  type="button"
                  onClick={() => onSelectFrame(section.id, candidateIdx)}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                    candidateIdx === activeIdx
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Angle {candidateIdx + 1} ({candidate.timestamp})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onCaptureCurrentFrame(section.id)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
              title="Capture current video frame for this section"
            >
              <Camera className="h-3 w-3" />
              Capture Frame
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-500">
          <span>No board frame captured</span>
          <button
            type="button"
            onClick={() => onCaptureCurrentFrame(section.id)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Camera className="h-3 w-3" />
            Capture Frame
          </button>
        </div>
      )}

      {section.importantNotes.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Key Notes
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-800">
            {section.importantNotes.map((note, noteIdx) => (
              <li key={`${section.id}-note-${noteIdx}`}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {section.formulas.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Formulas
          </div>
          <div className="space-y-2">
            {section.formulas.map((formula, formulaIdx) => (
              <div
                key={`${section.id}-formula-${formulaIdx}`}
                className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-2.5"
              >
                <div className="text-xs font-semibold text-indigo-950">{formula.name}</div>
                <MathBlock latex={formula.latex} className="my-1 text-slate-900" />
                {formula.explanation && (
                  <p className="text-[11px] leading-snug text-slate-600">{formula.explanation}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {section.definitions.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Definitions
          </div>
          <div className="space-y-1.5">
            {section.definitions.map((def, defIdx) => (
              <div
                key={`${section.id}-def-${defIdx}`}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs leading-relaxed text-slate-800"
              >
                <span className="font-bold text-slate-900">{def.term}: </span>
                <span>{def.definition}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
