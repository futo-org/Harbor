export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/** Mean absolute RGB difference allowed between source and lossy H.264 output. */
export const MAX_MEAN_ABS_DIFF = 8;
/**
 * Fraction of pixels allowed to differ by more than 32 in any RGB channel. Real-world H.264 output
 * measured 0.0111 on the Muybridge fixture; 0.02 leaves headroom for encoder variation while still
 * catching gross regressions.
 */
export const MAX_PIXEL_FRACTION_OVER_32 = 0.02;
/** Per-channel tolerance for solid-color regions after H.264/yuv420 conversion. */
export const SOLID_COLOR_TOLERANCE = 24;

/** Mean absolute difference across RGB channels. Alpha is ignored. */
export function meanAbsDiff(a: RgbaImage, b: RgbaImage): number {
  assertSameSize(a, b);
  let total = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    total += Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    total += Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0));
    total += Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0));
  }
  return total / (a.width * a.height * 3);
}

/** Fraction of pixels whose maximum RGB channel difference exceeds `threshold`. */
export function pixelFractionOver(
  a: RgbaImage,
  b: RgbaImage,
  threshold: number,
): number {
  assertSameSize(a, b);
  let over = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const diff = Math.max(
      Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0)),
      Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0)),
      Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0)),
    );
    if (diff > threshold) over++;
  }
  return over / (a.width * a.height);
}

/** Reads one RGBA pixel. */
export function pixelAt(
  image: RgbaImage,
  x: number,
  y: number,
): [number, number, number, number] {
  const offset = (y * image.width + x) * 4;
  return [
    image.data[offset] ?? 0,
    image.data[offset + 1] ?? 0,
    image.data[offset + 2] ?? 0,
    image.data[offset + 3] ?? 0,
  ];
}

/** Maps a wall-clock time to the GIF frame shown at that time. */
export function frameIndexAt(delaysMs: number[], seconds: number): number {
  let endMs = 0;
  for (let i = 0; i < delaysMs.length; i++) {
    endMs += delaysMs[i] ?? 0;
    if (seconds * 1000 < endMs) return i;
  }
  return Math.max(0, delaysMs.length - 1);
}

/** Fails if any pixel is not fully opaque. */
export function expectOpaque(image: RgbaImage): void {
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] !== 255) {
      throw new Error(
        `Pixel ${(i - 3) / 4} has alpha ${image.data[i]}, expected 255.`,
      );
    }
  }
}

function assertSameSize(a: RgbaImage, b: RgbaImage): void {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(
      `Image dimensions differ: ${a.width}x${a.height} vs ${b.width}x${b.height}.`,
    );
  }
}
