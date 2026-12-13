import { describe, expect, it } from 'vitest';
import {
  computeDHash,
  filterAndRankFrames,
  hammingDistanceHex,
  scoreFrameBuffer,
  toGrayscale,
} from '../src/core/frameScoring';

function makeCheckerboardRgba(width: number, height: number, cellSize = 4): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isWhite = (Math.floor(x / cellSize) + Math.floor(y / cellSize)) % 2 === 0;
      const v = isWhite ? 245 : 20;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeDiagonalSplitRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const v = x > y ? 240 : 15;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeHorizontalBarsRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const v = Math.floor(y / 6) % 2 === 0 ? 235 : 30;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function boxBlurRgba(src: Uint8ClampedArray, width: number, height: number, radius = 2): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const ny = Math.max(0, Math.min(height - 1, y + dy));
          const nx = Math.max(0, Math.min(width - 1, x + dx));
          const idx = (ny * width + nx) * 4;
          r += src[idx];
          g += src[idx + 1];
          b += src[idx + 2];
          count += 1;
        }
      }
      const outIdx = (y * width + x) * 4;
      out[outIdx] = Math.round(r / count);
      out[outIdx + 1] = Math.round(g / count);
      out[outIdx + 2] = Math.round(b / count);
      out[outIdx + 3] = 255;
    }
  }
  return out;
}

describe('frameScoring', () => {
  it('assigns higher sharpness and infoScore to sharp frames than blurred frames', () => {
    const width = 64;
    const height = 48;
    const sharpBuf = makeCheckerboardRgba(width, height, 4);
    const blurredBuf = boxBlurRgba(sharpBuf, width, height, 3);

    const sharpMetrics = scoreFrameBuffer(sharpBuf, width, height);
    const blurredMetrics = scoreFrameBuffer(blurredBuf, width, height);

    expect(sharpMetrics.sharpness).toBeGreaterThan(blurredMetrics.sharpness * 4);
    expect(sharpMetrics.edgeDensity).toBeGreaterThan(blurredMetrics.edgeDensity);
    expect(sharpMetrics.infoScore).toBeGreaterThan(blurredMetrics.infoScore);
  });

  it('filters near-duplicate frames while preserving distinct top frames', () => {
    const width = 64;
    const height = 48;

    const sceneA = makeCheckerboardRgba(width, height, 5);
    const sceneADup = new Uint8ClampedArray(sceneA);
    for (let i = 0; i < sceneADup.length; i += 4) {
      sceneADup[i] = Math.min(255, sceneADup[i] + 3);
      sceneADup[i + 1] = Math.min(255, sceneADup[i + 1] + 3);
      sceneADup[i + 2] = Math.min(255, sceneADup[i + 2] + 3);
    }
    const sceneB = makeDiagonalSplitRgba(width, height);
    const sceneC = makeHorizontalBarsRgba(width, height);

    const mA = scoreFrameBuffer(sceneA, width, height);
    const mADup = scoreFrameBuffer(sceneADup, width, height);
    const mB = scoreFrameBuffer(sceneB, width, height);
    const mC = scoreFrameBuffer(sceneC, width, height);

    const ranked = filterAndRankFrames(
      [
        { timestampSec: 10, ...mA },
        { timestampSec: 12, ...mADup },
        { timestampSec: 30, ...mB },
        { timestampSec: 50, ...mC },
      ],
      { maxFrames: 3 }
    );

    expect(ranked).toHaveLength(3);
    const timestamps = ranked.map((f) => f.timestampSec);
    expect(timestamps).not.toContain(12);
    expect(timestamps).toContain(10);
    expect(timestamps).toContain(30);
    expect(timestamps).toContain(50);
  });

  it('computes identical dHash for identical grayscale buffers and zero hamming distance', () => {
    const width = 32;
    const height = 32;
    const gray = toGrayscale(makeDiagonalSplitRgba(width, height), width, height);
    const hash1 = computeDHash(gray, width, height);
    const hash2 = computeDHash(gray, width, height);

    expect(hash1).toHaveLength(16);
    expect(hammingDistanceHex(hash1, hash2)).toBe(0);
  });
});
