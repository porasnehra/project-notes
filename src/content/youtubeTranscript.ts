import {
  extractChaptersFromDescription,
  parseInnertubeTranscript,
  parseJson3Captions,
  parseTimestamp,
  parseXmlCaptions,
} from '../core/transcript';
import type {
  ChapterMarker,
  ExtractedLecturePayload,
  TranscriptCue,
  VideoMetadata,
} from '../types/notes';

interface CaptionTrack {
  baseUrl: string;
  languageCode?: string;
  kind?: string;
}

interface PlayerResponseShape {
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: string;
    shortDescription?: string;
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrack[];
    };
  };
}

function getCurrentVideoId(): string {
  const url = new URL(window.location.href);
  const queryId = url.searchParams.get('v');
  if (queryId) {
    return queryId;
  }
  const pathMatch = /\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/.exec(url.pathname);
  return pathMatch ? pathMatch[1] : '';
}

function extractBalancedJsonFromIndex(source: string, startIndex: number): unknown | null {
  if (startIndex < 0 || startIndex >= source.length || source[startIndex] !== '{') {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIndex; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(startIndex, i + 1));
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

function extractAssignedJsonObject(source: string, variableName: string): unknown | null {
  const markers = [`var ${variableName} = `, `window["${variableName}"] = `, `${variableName} = `];

  for (const marker of markers) {
    const idx = source.indexOf(marker);
    if (idx !== -1) {
      const startIndex = source.indexOf('{', idx + marker.length);
      if (startIndex !== -1) {
        const parsed = extractBalancedJsonFromIndex(source, startIndex);
        if (parsed) {
          return parsed;
        }
      }
    }
  }

  return null;
}

function extractYtCfgFromSource(source: string): { apiKey?: string; context?: unknown } | null {
  const marker = 'ytcfg.set(';
  let searchFrom = 0;
  while (true) {
    const idx = source.indexOf(marker, searchFrom);
    if (idx === -1) {
      return null;
    }
    const startIndex = source.indexOf('{', idx + marker.length);
    if (startIndex !== -1) {
      const parsed = extractBalancedJsonFromIndex(source, startIndex) as Record<string, unknown> | null;
      if (parsed && parsed.INNERTUBE_CONTEXT) {
        return {
          apiKey: typeof parsed.INNERTUBE_API_KEY === 'string' ? parsed.INNERTUBE_API_KEY : undefined,
          context: parsed.INNERTUBE_CONTEXT,
        };
      }
    }
    searchFrom = idx + marker.length;
  }
}

function findVarInDocumentScripts(variableName: string): unknown | null {
  for (const script of Array.from(document.scripts)) {
    const text = script.textContent;
    if (!text || !text.includes(variableName)) {
      continue;
    }
    const parsed = extractAssignedJsonObject(text, variableName);
    if (parsed) {
      return parsed;
    }
  }
  return null;
}

function findYtCfgInDocumentScripts(): { apiKey?: string; context?: unknown } | null {
  for (const script of Array.from(document.scripts)) {
    const text = script.textContent;
    if (!text || !text.includes('INNERTUBE_CONTEXT')) {
      continue;
    }
    const cfg = extractYtCfgFromSource(text);
    if (cfg) {
      return cfg;
    }
  }
  return null;
}

function findTranscriptParams(initialData: unknown): string | null {
  if (!initialData || typeof initialData !== 'object') {
    return null;
  }
  const stack: unknown[] = [initialData];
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
    const endpoint = obj.getTranscriptEndpoint as { params?: unknown } | undefined;
    if (endpoint && typeof endpoint.params === 'string' && endpoint.params.length > 0) {
      return endpoint.params;
    }
    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') {
        stack.push(value);
      }
    }
  }
  return null;
}

function extractChaptersFromInitialData(initialData: unknown): ChapterMarker[] {
  if (!initialData || typeof initialData !== 'object') {
    return [];
  }
  const chapters: ChapterMarker[] = [];
  const stack: unknown[] = [initialData];
  const seenStart = new Set<number>();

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
    const macro = obj.macroMarkersListItemRenderer as Record<string, unknown> | undefined;
    const chapter = obj.chapterRenderer as Record<string, unknown> | undefined;
    const candidate = macro || chapter;

    if (candidate && typeof candidate === 'object') {
      const titleObj = candidate.title as { simpleText?: string; runs?: Array<{ text?: string }> } | undefined;
      const title =
        titleObj?.simpleText ??
        titleObj?.runs?.map((r) => r.text ?? '').join('').trim() ??
        '';

      let startMs: number | undefined;
      if (typeof candidate.timeRangeStartMillis === 'number') {
        startMs = candidate.timeRangeStartMillis;
      } else {
        const onTap = candidate.onTap as Record<string, unknown> | undefined;
        const command = onTap?.watchEndpoint as { startTimeSeconds?: number } | undefined;
        if (typeof command?.startTimeSeconds === 'number') {
          startMs = command.startTimeSeconds * 1000;
        }
      }

      if (title && typeof startMs === 'number' && Number.isFinite(startMs)) {
        const startSec = Math.max(0, Math.floor(startMs / 1000));
        if (!seenStart.has(startSec)) {
          seenStart.add(startSec);
          chapters.push({ title: title.trim(), startSec });
        }
      }
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') {
        stack.push(value);
      }
    }
  }

  chapters.sort((a, b) => a.startSec - b.startSec);
  return chapters.length >= 2 ? chapters : [];
}

function orderCaptionTracks(tracks: CaptionTrack[]): CaptionTrack[] {
  const scoreTrack = (track: CaptionTrack): number => {
    const isEn = Boolean(track.languageCode?.toLowerCase().startsWith('en'));
    const isManual = track.kind !== 'asr';
    if (isEn && isManual) return 0;
    if (isEn) return 1;
    if (isManual) return 2;
    return 3;
  };
  return [...tracks].sort((a, b) => scoreTrack(a) - scoreTrack(b));
}

async function fetchCuesFromTrack(track: CaptionTrack): Promise<TranscriptCue[]> {
  const formats = ['json3', 'srv3', ''];
  for (const fmt of formats) {
    try {
      const url = new URL(track.baseUrl);
      if (fmt) {
        url.searchParams.set('fmt', fmt);
      }
      const response = await fetch(url.toString(), { credentials: 'include' });
      if (!response.ok) {
        continue;
      }
      const body = await response.text();
      if (!body.trim()) {
        continue;
      }
      if (fmt === 'json3' && body.trim().startsWith('{')) {
        const parsed = parseJson3Captions(JSON.parse(body));
        if (parsed.length > 0) {
          return parsed;
        }
      } else {
        const parsed = parseXmlCaptions(body);
        if (parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
    }
  }
  return [];
}

async function fetchInnertubeTranscript(
  initialData: unknown,
  ytCfg: { apiKey?: string; context?: unknown } | null
): Promise<TranscriptCue[]> {
  const params = findTranscriptParams(initialData);
  if (!params || !ytCfg?.context) {
    return [];
  }
  try {
    const endpoint = ytCfg.apiKey
      ? `https://www.youtube.com/youtubei/v1/get_transcript?key=${encodeURIComponent(ytCfg.apiKey)}&prettyPrint=false`
      : 'https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false';
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: ytCfg.context,
        params,
      }),
    });
    if (!response.ok) {
      return [];
    }
    const data = await response.json();
    return parseInnertubeTranscript(data);
  } catch {
    return [];
  }
}

function readTranscriptFromDom(): TranscriptCue[] {
  const rows = Array.from(document.querySelectorAll('ytd-transcript-segment-renderer'));
  const cues: TranscriptCue[] = [];
  for (const row of rows) {
    const timeText = row.querySelector('.segment-timestamp')?.textContent?.trim() ?? '';
    const bodyText = row.querySelector('.segment-text')?.textContent?.trim() ?? '';
    if (!timeText || !bodyText) {
      continue;
    }
    const startSec = parseTimestamp(timeText);
    cues.push({ startSec, durationSec: 3, text: bodyText });
  }
  return cues;
}

export async function extractYoutubeLecture(): Promise<ExtractedLecturePayload> {
  const currentVideoId = getCurrentVideoId();
  if (!currentVideoId) {
    throw new Error('Open a YouTube watch page (?v=...) to generate lecture notes.');
  }

  let playerResponse = findVarInDocumentScripts('ytInitialPlayerResponse') as PlayerResponseShape | null;
  let initialData = findVarInDocumentScripts('ytInitialData');
  let ytCfg = findYtCfgInDocumentScripts();

  if (!playerResponse || playerResponse.videoDetails?.videoId !== currentVideoId) {
    const watchHtmlResponse = await fetch(window.location.href, { credentials: 'include' });
    if (watchHtmlResponse.ok) {
      const html = await watchHtmlResponse.text();
      playerResponse = extractAssignedJsonObject(html, 'ytInitialPlayerResponse') as PlayerResponseShape | null;
      initialData = extractAssignedJsonObject(html, 'ytInitialData');
      ytCfg = extractYtCfgFromSource(html) ?? ytCfg;
    }
  }

  const videoEl = document.querySelector('video');
  const domTitle =
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.textContent?.trim() ||
    document.title.replace(/\s*-\s*YouTube$/, '').trim();
  const domChannel =
    document.querySelector('#channel-name a')?.textContent?.trim() || 'YouTube Channel';

  const details = playerResponse?.videoDetails;
  const durationSec = Number.parseFloat(details?.lengthSeconds ?? '0') || videoEl?.duration || 0;

  const metadata: VideoMetadata = {
    videoId: currentVideoId,
    title: details?.title?.trim() || domTitle || 'Untitled Lecture',
    channelName: details?.author?.trim() || domChannel,
    url: `https://www.youtube.com/watch?v=${currentVideoId}`,
    durationSec: Number.isFinite(durationSec) ? durationSec : 0,
  };

  let cues: TranscriptCue[] = [];
  const tracks = orderCaptionTracks(
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
  );

  for (const track of tracks) {
    cues = await fetchCuesFromTrack(track);
    if (cues.length > 0) {
      break;
    }
  }

  if (cues.length === 0) {
    cues = await fetchInnertubeTranscript(initialData, ytCfg);
  }

  if (cues.length === 0) {
    cues = readTranscriptFromDom();
  }

  const dataChapters = extractChaptersFromInitialData(initialData);
  const chapters =
    dataChapters.length >= 2
      ? dataChapters
      : extractChaptersFromDescription(details?.shortDescription ?? '', metadata.durationSec);

  return { metadata, cues, chapters };
}
