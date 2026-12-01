import { describe, expect, it } from 'vitest';

import { calcBitrate, calcOutputResolution, TranscodeError } from './limits';

describe('calcOutputResolution', () => {
  it('keeps sources that fit the pixel budget, rounding down to even dimensions', () => {
    expect(calcOutputResolution(300, 200, 1_000_000)).toEqual({
      width: 300,
      height: 200,
    });
    expect(calcOutputResolution(301, 199, 1_000_000)).toEqual({
      width: 300,
      height: 198,
    });
  });

  it('fits larger sources inside the pixel budget without upscaling', () => {
    const { width, height } = calcOutputResolution(3000, 2000, 1_000_000);
    expect(width).toBe(1224);
    expect(height).toBe(816);
    expect(width * height).toBeLessThanOrEqual(1_000_000);
    expect(width % 2).toBe(0);
    expect(height % 2).toBe(0);
  });

  it('rounds down to even dimensions for a smaller budget', () => {
    expect(calcOutputResolution(300, 200, 10_000)).toEqual({
      width: 122,
      height: 80,
    });
  });

  it('clamps tiny sources to the smallest valid 4:2:0 frame', () => {
    expect(calcOutputResolution(1, 1, 1_000_000)).toEqual({
      width: 2,
      height: 2,
    });
  });

  it('rejects sources without pixels', () => {
    expect(() => calcOutputResolution(0, 100, 1_000_000)).toThrow(
      TranscodeError,
    );
    expect(() => calcOutputResolution(100, -1, 1_000_000)).toThrow(
      TranscodeError,
    );
  });
});

describe('calcBitrate', () => {
  const limits = { maxOutputBytes: 5_000_000 };

  it('uses the bits-per-pixel estimate when it fits the byte budget', () => {
    expect(calcBitrate(64, 48, 30, 500_000, limits)).toBe(9_216);
    expect(calcBitrate(1280, 720, 30, 1_000_000, limits)).toBe(2_764_800);
  });

  it('caps the bitrate at the byte budget for the output duration', () => {
    // 5 MB over 8 s is 5 Mbps, below the 12.4 Mbps estimate for 1920x1080 at 60 fps.
    expect(calcBitrate(1920, 1080, 60, 8_000_000, limits)).toBe(5_000_000);
  });

  it('uses the estimate when the output has no duration', () => {
    expect(calcBitrate(64, 48, 30, 0, limits)).toBe(9_216);
  });
});
