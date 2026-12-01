import { describe, expect, it } from 'vitest';

import { FIXTURES } from '../__fixtures__/manifest';
import { fixtureBytes } from '../__tests__/fixtures';
import { parseGifHeader } from './gifHeader';

async function fixtureBlob(name: keyof typeof FIXTURES): Promise<Blob> {
  return new Blob([await fixtureBytes(name)], { type: 'image/gif' });
}

describe('parseGifHeader', () => {
  it('reads the four-colors fixture', async () => {
    const header = await parseGifHeader(await fixtureBlob('four-colors'), 500);
    expect(header.byteSize).toBe(FIXTURES['four-colors'].byteSize);
    expect(header.canvasWidth).toBe(64);
    expect(header.canvasHeight).toBe(48);
    expect(header.frames.map((frame) => frame.delayMs)).toEqual([
      100, 100, 200, 100,
    ]);
    expect(header.frames).toHaveLength(4);
  });

  it('reads the transparent fixture', async () => {
    const header = await parseGifHeader(await fixtureBlob('transparent'), 500);
    expect(header.canvasWidth).toBe(64);
    expect(header.canvasHeight).toBe(48);
    expect(header.frames.map((frame) => frame.delayMs)).toEqual([150, 150]);
    expect(header.frames).toHaveLength(2);
  });

  it('reads the real-world fixture', async () => {
    const header = await parseGifHeader(
      await fixtureBlob('muybridge-race-horse'),
      500,
    );
    expect(header.canvasWidth).toBe(300);
    expect(header.canvasHeight).toBe(200);
    expect(header.frames).toHaveLength(15);
    expect(header.frames.every((frame) => frame.delayMs === 100)).toBe(true);
  });

  it('rejects a non-GIF signature', async () => {
    const blob = new Blob([new Uint8Array([0, 1, 2, 3, 4, 5])]);
    await expect(parseGifHeader(blob, 500)).rejects.toMatchObject({
      code: 'decode-failed',
    });
  });

  it('rejects a GIF truncated before its first frame', async () => {
    const bytes = await fixtureBytes('four-colors');
    const blob = new Blob([bytes.slice(0, 12)]);
    await expect(parseGifHeader(blob, 500)).rejects.toMatchObject({
      code: 'decode-failed',
    });
  });

  it('rejects a GIF over the frame limit', async () => {
    await expect(
      parseGifHeader(await fixtureBlob('four-colors'), 1),
    ).rejects.toMatchObject({
      code: 'source-too-many-frames',
    });
  });
});
