export type GeminiModelId =
  | 'gemini-3.8-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen'
  | 'gemini-4-argon';

export interface ExtensionSettings {
  apiKey: string;
  model: GeminiModelId;
}

export interface TranscriptCue {
  startSec: number;
  durationSec: number;
  text: string;
}

export interface ChapterMarker {
  title: string;
  startSec: number;
}

export interface VideoMetadata {
  videoId: string;
  title: string;
  channelName: string;
  url: string;
  durationSec: number;
}

export interface TranscriptSegment {
  index: number;
  startSec: number;
  endSec: number;
  timestamp: string;
  titleHint?: string;
  text: string;
}

export interface CapturedFrame {
  dataUrl: string;
  timestampSec: number;
  timestamp: string;
  sharpness: number;
  edgeDensity: number;
  infoScore: number;
  dHash: string;
}

export interface SegmentFrames {
  segmentIndex: number;
  candidates: CapturedFrame[];
}

export interface FormulaItem {
  name: string;
  latex: string;
  explanation: string;
}

export interface DefinitionItem {
  term: string;
  definition: string;
}

export interface RawGeminiSection {
  title: string;
  timestamp: string;
  bestFrameIndex: number;
  importantNotes: string[];
  formulas: FormulaItem[];
  definitions: DefinitionItem[];
}

export interface RawGeminiResponse {
  videoTitle: string;
  sections: RawGeminiSection[];
}

export interface StudySection {
  id: string;
  title: string;
  timestamp: string;
  timestampSec: number;
  bestFrameIndex: number;
  importantNotes: string[];
  formulas: FormulaItem[];
  definitions: DefinitionItem[];
  candidates: CapturedFrame[];
}

export interface StudyGuide {
  videoId: string;
  videoTitle: string;
  channelName: string;
  url: string;
  generatedAt: string;
  sections: StudySection[];
}

export type PipelineStage =
  | 'idle'
  | 'fetching_transcript'
  | 'sampling_frames'
  | 'generating_notes'
  | 'ready'
  | 'error';

export interface PrintPreferences {
  density: 'compact' | 'spacious';
  monochrome: boolean;
}

export interface ExtractedLecturePayload {
  metadata: VideoMetadata;
  cues: TranscriptCue[];
  chapters: ChapterMarker[];
}

export type ExtensionMessage =
  | { type: 'OPEN_SIDE_PANEL' }
  | { type: 'EXTRACT_TRANSCRIPT' }
  | {
      type: 'SAMPLE_SEGMENT_FRAMES';
      segments: Array<{ index: number; startSec: number; endSec: number }>;
    }
  | { type: 'SEEK_VIDEO'; seconds: number }
  | { type: 'CAPTURE_CURRENT_FRAME' };
