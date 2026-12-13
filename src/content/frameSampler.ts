import { filterAndRankFrames, scoreFrameBuffer } from '../core/frameScoring';
import { formatTimestamp } from '../core/transcript';
import type { CapturedFrame, SegmentFrames } from '../types/notes';

interface InternalFrameCandidate extends CapturedFrame {
  gray: Float32Array;
}

function getVideoElement(): HTMLVideoElement {
  const video =
    document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
    document.querySelector<HTMLVideoElement>('video');
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    throw new Error('YouTube video player is not ready for frame capture.');
  }
  return video;
}

function seekVideo(video: HTMLVideoElement, targetSec: number): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(video.duration || targetSec, targetSec));
    if (Math.abs(video.currentTime - clamped) < 0.08) {
      requestAnimationFrame(() => resolve());
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      video.removeEventListener('seeked', onSeeked);
      clearTimeout(timer);
      requestAnimationFrame(() => resolve());
    };

    const onSeeked = () => finish();
    const timer = window.setTimeout(finish, 1800);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = clamped;
  });
}

function captureCurrentCanvasFrame(
  video: HTMLVideoElement,
  analysisCanvas: HTMLCanvasElement,
  analysisCtx: CanvasRenderingContext2D,
  outputCanvas: HTMLCanvasElement,
  outputCtx: CanvasRenderingContext2D
): InternalFrameCandidate {
  const analysisWidth = 320;
  const analysisHeight = Math.max(
    180,
    Math.round((analysisWidth * video.videoHeight) / video.videoWidth)
  );
  analysisCanvas.width = analysisWidth;
  analysisCanvas.height = analysisHeight;
  analysisCtx.drawImage(video, 0, 0, analysisWidth, analysisHeight);

  const imageData = analysisCtx.getImageData(0, 0, analysisWidth, analysisHeight);
  const metrics = scoreFrameBuffer(imageData.data, analysisWidth, analysisHeight);

  const maxOutputWidth = 1280;
  const outputWidth = Math.min(maxOutputWidth, video.videoWidth);
  const outputHeight = Math.round((outputWidth * video.videoHeight) / video.videoWidth);
  outputCanvas.width = outputWidth;
  outputCanvas.height = outputHeight;
  outputCtx.drawImage(video, 0, 0, outputWidth, outputHeight);

  const dataUrl = outputCanvas.toDataURL('image/jpeg', 0.86);
  const timestampSec = video.currentTime;

  return {
    dataUrl,
    timestampSec,
    timestamp: formatTimestamp(timestampSec),
    sharpness: metrics.sharpness,
    edgeDensity: metrics.edgeDensity,
    infoScore: metrics.infoScore,
    dHash: metrics.dHash,
    gray: metrics.gray,
  };
}

function buildSampleTimestamps(startSec: number, endSec: number, duration: number): number[] {
  const span = Math.max(2, endSec - startSec);
  const ratios = [0.12, 0.3, 0.5, 0.7, 0.85, 0.95];
  const maxSafe = Math.max(0.5, duration - 0.4);
  const points = ratios.map((ratio) =>
    Math.max(0.2, Math.min(maxSafe, startSec + span * ratio))
  );
  return Array.from(new Set(points.map((p) => Number(p.toFixed(1)))));
}

export async function sampleFramesForSegments(
  segments: Array<{ index: number; startSec: number; endSec: number }>
): Promise<SegmentFrames[]> {
  const video = getVideoElement();
  const analysisCanvas = document.createElement('canvas');
  const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  const outputCanvas = document.createElement('canvas');
  const outputCtx = outputCanvas.getContext('2d');

  if (!analysisCtx || !outputCtx) {
    throw new Error('Could not initialize offscreen canvas context.');
  }

  const originalTime = video.currentTime;
  const wasPaused = video.paused;
  video.pause();

  const results: SegmentFrames[] = [];

  try {
    for (const segment of segments) {
      const timestamps = buildSampleTimestamps(
        segment.startSec,
        segment.endSec,
        video.duration || segment.endSec
      );
      const rawCandidates: InternalFrameCandidate[] = [];

      for (const ts of timestamps) {
        await seekVideo(video, ts);
        const captured = captureCurrentCanvasFrame(
          video,
          analysisCanvas,
          analysisCtx,
          outputCanvas,
          outputCtx
        );
        rawCandidates.push(captured);
      }

      const topCandidates = filterAndRankFrames(rawCandidates, {
        maxFrames: 3,
        maxHammingDistance: 6,
        maxPixelDiff: 0.03,
      }).map(({ gray: _gray, ...serializable }) => serializable);

      results.push({
        segmentIndex: segment.index,
        candidates: topCandidates,
      });
    }
  } finally {
    await seekVideo(video, originalTime);
    if (!wasPaused) {
      video.play().catch(() => {});
    }
  }

  return results;
}

export function captureLiveVideoFrame(): CapturedFrame {
  const video = getVideoElement();
  const analysisCanvas = document.createElement('canvas');
  const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  const outputCanvas = document.createElement('canvas');
  const outputCtx = outputCanvas.getContext('2d');

  if (!analysisCtx || !outputCtx) {
    throw new Error('Could not initialize canvas context.');
  }

  const { gray: _gray, ...frame } = captureCurrentCanvasFrame(
    video,
    analysisCanvas,
    analysisCtx,
    outputCanvas,
    outputCtx
  );
  return frame;
}

export function seekPlayerTo(seconds: number): void {
  const video = getVideoElement();
  video.currentTime = Math.max(0, Math.min(video.duration || seconds, seconds));
}
