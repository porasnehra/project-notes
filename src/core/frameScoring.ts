export interface FrameMetrics {
  sharpness: number;
  edgeDensity: number;
  contrast: number;
  infoScore: number;
  dHash: string;
  gray: Float32Array;
}

export interface RankableFrame {
  timestampSec: number;
  infoScore: number;
  dHash: string;
  gray?: Float32Array;
}

export function toGrayscale(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const length = width * height;
  const gray = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const offset = i * 4;
    gray[i] = 0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2];
  }
  return gray;
}

export function computeLaplacianVariance(gray: Float32Array, width: number, height: number): number {
  if (width < 3 || height < 3) {
    return 0;
  }
  let count = 0;
  let mean = 0;
  let m2 = 0;

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOffset + x;
      const lap =
        gray[idx - width] +
        gray[idx - 1] -
        4 * gray[idx] +
        gray[idx + 1] +
        gray[idx + width];
      count += 1;
      const delta = lap - mean;
      mean += delta / count;
      const delta2 = lap - mean;
      m2 += delta * delta2;
    }
  }

  return count > 1 ? m2 / count : 0;
}

export function computeEdgeDensity(
  gray: Float32Array,
  width: number,
  height: number,
  threshold = 28
): number {
  if (width < 3 || height < 3) {
    return 0;
  }
  let edgePixels = 0;
  let totalPixels = 0;

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const gx =
        -gray[idx - width - 1] +
        gray[idx - width + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + width - 1] +
        gray[idx + width + 1];
      const gy =
        -gray[idx - width - 1] -
        2 * gray[idx - width] -
        gray[idx - width + 1] +
        gray[idx + width - 1] +
        2 * gray[idx + width] +
        gray[idx + width + 1];
      const magnitude = Math.abs(gx) + Math.abs(gy);
      if (magnitude >= threshold * 4) {
        edgePixels += 1;
      }
      totalPixels += 1;
    }
  }

  return totalPixels > 0 ? edgePixels / totalPixels : 0;
}

export function computeRmsContrast(gray: Float32Array): { mean: number; contrast: number } {
  if (gray.length === 0) {
    return { mean: 0, contrast: 0 };
  }
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    sum += gray[i];
  }
  const mean = sum / gray.length;
  let sqDiff = 0;
  for (let i = 0; i < gray.length; i++) {
    const diff = gray[i] - mean;
    sqDiff += diff * diff;
  }
  return { mean, contrast: Math.sqrt(sqDiff / gray.length) };
}

export function computeDHash(gray: Float32Array, width: number, height: number): string {
  const hashWidth = 9;
  const hashHeight = 8;
  const sampled = new Float32Array(hashWidth * hashHeight);

  for (let y = 0; y < hashHeight; y++) {
    const srcY = Math.min(height - 1, Math.floor(((y + 0.5) * height) / hashHeight));
    for (let x = 0; x < hashWidth; x++) {
      const srcX = Math.min(width - 1, Math.floor(((x + 0.5) * width) / hashWidth));
      sampled[y * hashWidth + x] = gray[srcY * width + srcX];
    }
  }

  let hex = '';
  let nibble = 0;
  let bitCount = 0;

  for (let y = 0; y < hashHeight; y++) {
    for (let x = 0; x < hashHeight; x++) {
      const left = sampled[y * hashWidth + x];
      const right = sampled[y * hashWidth + x + 1];
      nibble = (nibble << 1) | (left > right ? 1 : 0);
      bitCount += 1;
      if (bitCount === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitCount = 0;
      }
    }
  }

  return hex;
}

export function hammingDistanceHex(hashA: string, hashB: string): number {
  const len = Math.min(hashA.length, hashB.length);
  let distance = Math.abs(hashA.length - hashB.length) * 4;
  for (let i = 0; i < len; i++) {
    const a = Number.parseInt(hashA[i], 16);
    const b = Number.parseInt(hashB[i], 16);
    if (Number.isNaN(a) || Number.isNaN(b)) {
      distance += 4;
      continue;
    }
    let xor = a ^ b;
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

export function computeMeanPixelDiff(grayA: Float32Array, grayB: Float32Array): number {
  if (grayA.length === 0 || grayA.length !== grayB.length) {
    return 1;
  }
  let totalDiff = 0;
  for (let i = 0; i < grayA.length; i++) {
    totalDiff += Math.abs(grayA[i] - grayB[i]);
  }
  return totalDiff / (grayA.length * 255);
}

export function scoreFrameBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): FrameMetrics {
  const gray = toGrayscale(rgba, width, height);
  const sharpness = computeLaplacianVariance(gray, width, height);
  const edgeDensity = computeEdgeDensity(gray, width, height);
  const { mean, contrast } = computeRmsContrast(gray);
  const dHash = computeDHash(gray, width, height);

  const normalizedSharpness = Math.min(1, sharpness / 900);
  const normalizedEdge = Math.min(1, edgeDensity / 0.25);
  const normalizedContrast = Math.min(1, contrast / 70);
  const exposurePenalty = mean < 18 || mean > 246 ? 0.35 : 1;

  const infoScore =
    (normalizedSharpness * 0.55 + normalizedEdge * 0.3 + normalizedContrast * 0.15) *
    exposurePenalty;

  return {
    sharpness,
    edgeDensity,
    contrast,
    infoScore,
    dHash,
    gray,
  };
}

export interface DedupeOptions {
  maxFrames?: number;
  maxHammingDistance?: number;
  maxPixelDiff?: number;
}

export function isNearDuplicate(
  a: Pick<RankableFrame, 'dHash' | 'gray'>,
  b: Pick<RankableFrame, 'dHash' | 'gray'>,
  maxHammingDistance = 6,
  maxPixelDiff = 0.03
): boolean {
  const hamming = hammingDistanceHex(a.dHash, b.dHash);
  if (hamming <= maxHammingDistance) {
    if (a.gray && b.gray) {
      return computeMeanPixelDiff(a.gray, b.gray) <= maxPixelDiff * 2.5;
    }
    return true;
  }
  if (a.gray && b.gray) {
    return computeMeanPixelDiff(a.gray, b.gray) <= maxPixelDiff;
  }
  return false;
}

export function filterAndRankFrames<T extends RankableFrame>(
  frames: T[],
  options?: DedupeOptions
): T[] {
  const maxFrames = options?.maxFrames ?? 3;
  const maxHamming = options?.maxHammingDistance ?? 6;
  const maxPixelDiff = options?.maxPixelDiff ?? 0.03;

  const sorted = [...frames].sort((a, b) => b.infoScore - a.infoScore);
  const selected: T[] = [];

  for (const candidate of sorted) {
    if (selected.length >= maxFrames) {
      break;
    }
    const duplicate = selected.some((kept) =>
      isNearDuplicate(candidate, kept, maxHamming, maxPixelDiff)
    );
    if (!duplicate) {
      selected.push(candidate);
    }
  }

  return selected;
}
