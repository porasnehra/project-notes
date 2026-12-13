import type { ChapterMarker, TranscriptCue, TranscriptSegment } from '../types/notes';

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function parseTimestamp(value: string): number {
  const parts = value
    .trim()
    .split(':')
    .map((part) => Number.parseInt(part, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) {
    return 0;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
  };
  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi, (match) => named[match.toLowerCase()] ?? match)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseJson3Captions(payload: unknown): TranscriptCue[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const events = (payload as { events?: unknown }).events;
  if (!Array.isArray(events)) {
    return [];
  }
  const cues: TranscriptCue[] = [];
  for (const event of events) {
    if (!event || typeof event !== 'object') {
      continue;
    }
    const record = event as {
      tStartMs?: unknown;
      dDurationMs?: unknown;
      segs?: unknown;
    };
    if (typeof record.tStartMs !== 'number' || !Array.isArray(record.segs)) {
      continue;
    }
    const rawText = record.segs
      .map((seg) => (seg && typeof seg === 'object' && typeof (seg as { utf8?: unknown }).utf8 === 'string'
        ? (seg as { utf8: string }).utf8
        : ''))
      .join('');
    const text = decodeHtmlEntities(rawText);
    if (!text) {
      continue;
    }
    const startSec = Math.max(0, record.tStartMs / 1000);
    const durationSec = typeof record.dDurationMs === 'number' && record.dDurationMs > 0
      ? record.dDurationMs / 1000
      : 2;
    cues.push({ startSec, durationSec, text });
  }
  return cues;
}

export function parseXmlCaptions(xml: string): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  const tagRegex = /<(?:text|p)\b([^>]*)>([\s\S]*?)<\/(?:text|p)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const body = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '));
    if (!body) {
      continue;
    }
    const startAttr = /(?:start|t)="([\d.]+)"/i.exec(attrs);
    if (!startAttr) {
      continue;
    }
    const isMs = /\bt="/i.test(attrs) && !/\bstart="/i.test(attrs);
    const rawStart = Number.parseFloat(startAttr[1]);
    const durAttr = /(?:dur|d)="([\d.]+)"/i.exec(attrs);
    const rawDur = durAttr ? Number.parseFloat(durAttr[1]) : isMs ? 2000 : 2;
    const startSec = isMs ? rawStart / 1000 : rawStart;
    const durationSec = isMs ? rawDur / 1000 : rawDur;
    if (Number.isFinite(startSec) && Number.isFinite(durationSec)) {
      cues.push({ startSec: Math.max(0, startSec), durationSec: Math.max(0.2, durationSec), text: body });
    }
  }
  return cues;
}

export function extractChaptersFromDescription(description: string, durationSec: number): ChapterMarker[] {
  const lines = description.split(/\r?\n/);
  const markers: ChapterMarker[] = [];
  const timestampPattern = /^\s*(?:\[|\()?\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:\]|\))?\s*[-–—|:]?\s*(.+?)\s*$/;
  for (const line of lines) {
    const match = timestampPattern.exec(line);
    if (!match) {
      continue;
    }
    const startSec = parseTimestamp(match[1]);
    const title = match[2].trim();
    if (title && (durationSec <= 0 || startSec < durationSec)) {
      markers.push({ title, startSec });
    }
  }
  markers.sort((a, b) => a.startSec - b.startSec);
  const deduped: ChapterMarker[] = [];
  for (const marker of markers) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.abs(marker.startSec - prev.startSec) >= 5) {
      deduped.push(marker);
    }
  }
  return deduped.length >= 2 ? deduped : [];
}

export interface SegmentationOptions {
  minIntervalSec?: number;
  targetIntervalSec?: number;
  maxIntervalSec?: number;
}

function splitCuesByTimeWindows(
  cues: TranscriptCue[],
  windowStart: number,
  windowEnd: number,
  options: Required<SegmentationOptions>,
  titleHint?: string
): Array<Omit<TranscriptSegment, 'index'>> {
  const windowCues = cues.filter(
    (cue) => cue.startSec >= windowStart - 0.5 && cue.startSec < windowEnd
  );
  if (windowCues.length === 0) {
    return [];
  }

  const results: Array<Omit<TranscriptSegment, 'index'>> = [];
  let chunkCues: TranscriptCue[] = [];
  let chunkStart = Math.max(windowStart, windowCues[0].startSec);

  const flushChunk = (endSec: number, suffixIndex: number) => {
    const text = chunkCues.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) {
      return;
    }
    const resolvedTitle = titleHint
      ? suffixIndex > 1
        ? `${titleHint} (Part ${suffixIndex})`
        : titleHint
      : undefined;
    results.push({
      startSec: chunkStart,
      endSec: Math.max(chunkStart + 1, endSec),
      timestamp: formatTimestamp(chunkStart),
      titleHint: resolvedTitle,
      text,
    });
  };

  let partCounter = 1;
  for (let i = 0; i < windowCues.length; i++) {
    const cue = windowCues[i];
    chunkCues.push(cue);
    const cueEnd = cue.startSec + cue.durationSec;
    const elapsed = cueEnd - chunkStart;
    const nextCue = windowCues[i + 1];
    const remainingTotal = windowEnd - cueEnd;

    if (!nextCue) {
      flushChunk(Math.min(windowEnd, cueEnd), partCounter);
      chunkCues = [];
      break;
    }

    const gapToNext = nextCue.startSec - cueEnd;
    const endsSentence = /[.!?]["')\]]?$/.test(cue.text);
    const reachedMin = elapsed >= options.minIntervalSec;
    const reachedTarget = elapsed >= options.targetIntervalSec;
    const reachedMax = elapsed >= options.maxIntervalSec;
    const enoughLeft = remainingTotal >= options.minIntervalSec * 0.5;

    const shouldSplit =
      reachedMax ||
      (reachedTarget && enoughLeft && (endsSentence || gapToNext >= 0.8)) ||
      (reachedMin && enoughLeft && gapToNext >= 1.5 && endsSentence);

    if (shouldSplit) {
      flushChunk(cueEnd, partCounter);
      partCounter += 1;
      chunkCues = [];
      chunkStart = nextCue.startSec;
    }
  }

  if (chunkCues.length > 0) {
    const last = chunkCues[chunkCues.length - 1];
    flushChunk(Math.min(windowEnd, last.startSec + last.durationSec), partCounter);
  }

  return results;
}

export function segmentTranscript(
  cues: TranscriptCue[],
  chapters: ChapterMarker[],
  durationSec: number,
  options?: SegmentationOptions
): TranscriptSegment[] {
  const sortedCues = [...cues]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  if (sortedCues.length === 0) {
    return [];
  }

  const lastCue = sortedCues[sortedCues.length - 1];
  const effectiveDuration = Math.max(durationSec, lastCue.startSec + lastCue.durationSec);
  const resolvedOptions: Required<SegmentationOptions> = {
    minIntervalSec: options?.minIntervalSec ?? 120,
    targetIntervalSec: options?.targetIntervalSec ?? 180,
    maxIntervalSec: options?.maxIntervalSec ?? 240,
  };

  const validChapters = [...chapters]
    .filter((ch) => ch.startSec >= 0 && ch.startSec < effectiveDuration)
    .sort((a, b) => a.startSec - b.startSec);

  const rawSegments: Array<Omit<TranscriptSegment, 'index'>> = [];

  if (validChapters.length >= 2) {
    for (let i = 0; i < validChapters.length; i++) {
      const current = validChapters[i];
      const nextStart = i + 1 < validChapters.length ? validChapters[i + 1].startSec : effectiveDuration;
      if (nextStart - current.startSec < 1) {
        continue;
      }
      const chunks = splitCuesByTimeWindows(
        sortedCues,
        current.startSec,
        nextStart,
        resolvedOptions,
        current.title
      );
      rawSegments.push(...chunks);
    }
  } else {
    const chunks = splitCuesByTimeWindows(
      sortedCues,
      sortedCues[0].startSec,
      effectiveDuration,
      resolvedOptions
    );
    rawSegments.push(...chunks);
  }

  return rawSegments.map((segment, index) => ({
    ...segment,
    index,
  }));
}

export function buildVisualOnlySegments(
  chapters: ChapterMarker[],
  durationSec: number,
  intervalSec = 180
): TranscriptSegment[] {
  const safeDuration = Math.max(30, durationSec || 300);
  const validChapters = [...chapters]
    .filter((ch) => ch.startSec >= 0 && ch.startSec < safeDuration)
    .sort((a, b) => a.startSec - b.startSec);

  if (validChapters.length >= 2) {
    return validChapters.map((chapter, index) => {
      const nextStart =
        index + 1 < validChapters.length ? validChapters[index + 1].startSec : safeDuration;
      return {
        index,
        startSec: chapter.startSec,
        endSec: Math.max(chapter.startSec + 5, nextStart),
        timestamp: formatTimestamp(chapter.startSec),
        titleHint: chapter.title,
        text: '',
      };
    });
  }

  const segments: TranscriptSegment[] = [];
  let start = 0;
  let index = 0;
  while (start < safeDuration) {
    const rawEnd = Math.min(safeDuration, start + intervalSec);
    const remainingAfter = safeDuration - rawEnd;
    const end = remainingAfter > 0 && remainingAfter < 45 ? safeDuration : rawEnd;
    segments.push({
      index,
      startSec: start,
      endSec: Math.max(start + 5, end),
      timestamp: formatTimestamp(start),
      text: '',
    });
    start = end;
    index += 1;
  }
  return segments;
}

export function parseInnertubeTranscript(payload: unknown): TranscriptCue[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const cues: TranscriptCue[] = [];
  const stack: unknown[] = [payload];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') {
      continue;
    }
    if (Array.isArray(current)) {
      for (const item of current) {
        stack.push(item);
      }
      continue;
    }

    const obj = current as Record<string, unknown>;
    const seg = obj.transcriptSegmentRenderer as Record<string, unknown> | undefined;
    if (seg && typeof seg === 'object') {
      const startMs = Number.parseFloat(String(seg.startMs ?? 'NaN'));
      const endMs = Number.parseFloat(String(seg.endMs ?? 'NaN'));
      const snippet = seg.snippet as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
      const rawText =
        snippet?.simpleText ??
        snippet?.runs?.map((r) => r.text ?? '').join('') ??
        '';
      const text = decodeHtmlEntities(rawText);
      if (text && Number.isFinite(startMs)) {
        const startSec = Math.max(0, startMs / 1000);
        const durationSec =
          Number.isFinite(endMs) && endMs > startMs ? (endMs - startMs) / 1000 : 3;
        cues.push({ startSec, durationSec, text });
      }
      continue;
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') {
        stack.push(value);
      }
    }
  }

  cues.sort((a, b) => a.startSec - b.startSec);
  return cues;
}
