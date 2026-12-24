import { describe, expect, it } from 'vitest';

import { constrainedBaselineCodecString } from './mp4-encoder';

describe('constrainedBaselineCodecString', () => {
  it('selects a low level for small frames', () => {
    expect(constrainedBaselineCodecString(64, 48, 10)).toBe('avc1.42E01E');
  });

  it('selects a higher level for larger frames', () => {
    expect(constrainedBaselineCodecString(1280, 720, 30)).toBe('avc1.42E01F');
  });

  it('falls back to the highest level for 4K frames', () => {
    expect(constrainedBaselineCodecString(3840, 2160, 60)).toBe('avc1.42E033');
  });
});
