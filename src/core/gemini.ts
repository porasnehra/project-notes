import { GoogleGenAI } from '@google/genai';
import { parseTimestamp } from './transcript';
import type {
  CapturedFrame,
  DefinitionItem,
  FormulaItem,
  GeminiModelId,
  RawGeminiResponse,
  RawGeminiSection,
  StudyGuide,
  StudySection,
  TranscriptSegment,
  VideoMetadata,
} from '../types/notes';

export interface ParseFallbackContext {
  videoTitle: string;
  segment: TranscriptSegment;
  candidateCount: number;
}

const SECTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    videoTitle: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          timestamp: { type: 'string' },
          bestFrameIndex: { type: 'integer' },
          importantNotes: {
            type: 'array',
            items: { type: 'string' },
          },
          formulas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                latex: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['name', 'latex', 'explanation'],
            },
          },
          definitions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                definition: { type: 'string' },
              },
              required: ['term', 'definition'],
            },
          },
        },
        required: [
          'title',
          'timestamp',
          'bestFrameIndex',
          'importantNotes',
          'formulas',
          'definitions',
        ],
      },
    },
  },
  required: ['videoTitle', 'sections'],
};

function stripJsonFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function clampFrameIndex(value: unknown, candidateCount: number): number {
  if (candidateCount <= 0) {
    return 0;
  }
  const parsed = typeof value === 'number' ? Math.round(value) : Number.parseInt(String(value ?? 0), 10);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(0, Math.min(candidateCount - 1, parsed));
}

function normalizeFormulas(raw: unknown): FormulaItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: FormulaItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const latex = typeof obj.latex === 'string' ? obj.latex.trim() : '';
    const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
    if (latex || name) {
      items.push({
        name: name || 'Formula',
        latex: latex || name,
        explanation,
      });
    }
  }
  return items;
}

function normalizeDefinitions(raw: unknown): DefinitionItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: DefinitionItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const obj = entry as Record<string, unknown>;
    const term = typeof obj.term === 'string' ? obj.term.trim() : '';
    const definition = typeof obj.definition === 'string' ? obj.definition.trim() : '';
    if (term && definition) {
      items.push({ term, definition });
    }
  }
  return items;
}

function normalizeNotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
}

function buildFallbackSection(context: ParseFallbackContext): RawGeminiSection {
  const sentences = context.segment.text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10)
    .slice(0, 4);

  const fallbackNotes =
    sentences.length > 0
      ? sentences
      : context.segment.text.trim().length > 0
      ? [context.segment.text.slice(0, 280)]
      : ['Refer to the captured whiteboard/slide frame for this section.'];

  return {
    title: context.segment.titleHint || `Section ${context.segment.index + 1}`,
    timestamp: context.segment.timestamp,
    bestFrameIndex: 0,
    importantNotes: fallbackNotes,
    formulas: [],
    definitions: [],
  };
}

export function parseGeminiNotesResponse(
  rawText: string,
  context: ParseFallbackContext
): RawGeminiResponse {
  const candidateJson = stripJsonFences(rawText);
  try {
    const parsed = JSON.parse(candidateJson) as Record<string, unknown>;
    const videoTitle =
      typeof parsed.videoTitle === 'string' && parsed.videoTitle.trim().length > 0
        ? parsed.videoTitle.trim()
        : context.videoTitle;

    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const sections: RawGeminiSection[] = [];

    for (const item of rawSections) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const record = item as Record<string, unknown>;
      const title =
        typeof record.title === 'string' && record.title.trim().length > 0
          ? record.title.trim()
          : context.segment.titleHint || `Section ${context.segment.index + 1}`;
      const timestamp =
        typeof record.timestamp === 'string' && /^\d{1,3}:\d{2}(?::\d{2})?$/.test(record.timestamp.trim())
          ? record.timestamp.trim()
          : context.segment.timestamp;
      const bestFrameIndex = clampFrameIndex(record.bestFrameIndex, context.candidateCount);
      const importantNotes = normalizeNotes(record.importantNotes);
      const formulas = normalizeFormulas(record.formulas);
      const definitions = normalizeDefinitions(record.definitions);

      sections.push({
        title,
        timestamp,
        bestFrameIndex,
        importantNotes:
          importantNotes.length > 0
            ? importantNotes
            : buildFallbackSection(context).importantNotes,
        formulas,
        definitions,
      });
    }

    if (sections.length === 0) {
      return {
        videoTitle,
        sections: [buildFallbackSection(context)],
      };
    }

    return { videoTitle, sections };
  } catch {
    return {
      videoTitle: context.videoTitle,
      sections: [buildFallbackSection(context)],
    };
  }
}

function extractBase64Payload(dataUrl: string): { data: string; mimeType: 'image/jpeg' | 'image/png' } {
  const match = /^data:(image\/(?:jpeg|png));base64,(.+)$/i.exec(dataUrl);
  if (match) {
    return {
      mimeType: match[1].toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg',
      data: match[2],
    };
  }
  return { mimeType: 'image/jpeg', data: dataUrl };
}

function buildSegmentPrompt(
  metadata: VideoMetadata,
  segment: TranscriptSegment,
  candidates: CapturedFrame[]
): string {
  const frameDescriptions = candidates
    .map((frame, index) => `Candidate ${index}: captured at ${frame.timestamp}`)
    .join('\n');

  const transcriptBlock = segment.text.trim()
    ? ['Transcript for this lecture segment:', segment.text]
    : [
        'Transcript unavailable for this video. Rely closely on all visible whiteboard, smartboard, and slide text in the attached candidate frames.',
      ];

  return [
    `Video Title: ${metadata.title}`,
    `Channel: ${metadata.channelName}`,
    `Segment Timestamp: ${segment.timestamp}`,
    segment.titleHint ? `Chapter Hint: ${segment.titleHint}` : '',
    `Candidate Frames (${candidates.length} images attached in order):`,
    frameDescriptions || 'No frames attached; set bestFrameIndex to 0.',
    '',
    ...transcriptBlock,
    '',
    'Instructions:',
    '- Produce exactly 1 concise, exam-ready study section summarizing this segment.',
    '- Pick bestFrameIndex (0-based) for the attached image showing the clearest, most complete whiteboard, slide, or diagram with minimal lecturer obstruction.',
    '- Write importantNotes as crisp, high-yield exam bullet points.',
    '- Extract any equations/math mentioned in speech or visible on the board/slide into formulas with valid LaTeX (no surrounding $ delimiters).',
    '- Extract key technical terms into definitions.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateSectionFromSegment(params: {
  apiKey: string;
  model: GeminiModelId;
  metadata: VideoMetadata;
  segment: TranscriptSegment;
  candidates: CapturedFrame[];
}): Promise<StudySection> {
  const { apiKey, model, metadata, segment, candidates } = params;
  const client = new GoogleGenAI({ apiKey });

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: 'image/jpeg' | 'image/png' }
  > = [
    {
      type: 'text',
      text: buildSegmentPrompt(metadata, segment, candidates),
    },
  ];

  for (const frame of candidates) {
    const encoded = extractBase64Payload(frame.dataUrl);
    inputParts.push({
      type: 'image',
      data: encoded.data,
      mime_type: encoded.mimeType,
    });
  }

  const interaction = await client.interactions.create({
    model,
    store: false,
    system_instruction:
      'You are an expert academic study-notes assistant. Analyze lecture transcripts and whiteboard/slide screenshots to produce accurate JSON study notes with valid KaTeX-compatible LaTeX.',
    input: inputParts,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: SECTION_RESPONSE_SCHEMA,
    },
  });

  const parsed = parseGeminiNotesResponse(interaction.output_text ?? '', {
    videoTitle: metadata.title,
    segment,
    candidateCount: candidates.length,
  });

  const primary = parsed.sections[0];
  return {
    id: `section-${segment.index}`,
    title: primary.title,
    timestamp: primary.timestamp,
    timestampSec: parseTimestamp(primary.timestamp) || segment.startSec,
    bestFrameIndex: clampFrameIndex(primary.bestFrameIndex, candidates.length),
    importantNotes: primary.importantNotes,
    formulas: primary.formulas,
    definitions: primary.definitions,
    candidates,
  };
}

export async function generateStudyGuide(params: {
  apiKey: string;
  model: GeminiModelId;
  metadata: VideoMetadata;
  segments: TranscriptSegment[];
  framesBySegment: Map<number, CapturedFrame[]>;
  onProgress?: (completed: number, total: number) => void;
}): Promise<StudyGuide> {
  const { apiKey, model, metadata, segments, framesBySegment, onProgress } = params;
  const sections: StudySection[] = new Array(segments.length);
  let completed = 0;
  let nextIndex = 0;
  const concurrency = Math.min(2, Math.max(1, segments.length));

  async function worker(): Promise<void> {
    while (nextIndex < segments.length) {
      const current = nextIndex;
      nextIndex += 1;
      const segment = segments[current];
      const candidates = framesBySegment.get(segment.index) ?? [];
      sections[current] = await generateSectionFromSegment({
        apiKey,
        model,
        metadata,
        segment,
        candidates,
      });
      completed += 1;
      onProgress?.(completed, segments.length);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    videoId: metadata.videoId,
    videoTitle: metadata.title,
    channelName: metadata.channelName,
    url: metadata.url,
    generatedAt: new Date().toISOString(),
    sections,
  };
}
