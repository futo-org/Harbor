import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';

import { TranscodeError, transcode } from '../../index.web';
import {
  FIXTURES,
  type FixtureName,
  fixtureUrl,
} from '../tests/fixtures/index';

declare module 'vitest/browser' {
  interface BrowserCommands {
    writeConformanceOutput(
      platform: string,
      file: string,
      base64: string,
    ): Promise<void>;
  }
}

const objectUrls: string[] = [];

afterEach(() => {
  for (const url of objectUrls.splice(0)) {
    URL.revokeObjectURL(url);
  }
});

async function fetchBlob(uri: string): Promise<Blob> {
  return (await fetch(uri)).blob();
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

describe('transcode (web)', () => {
  for (const name of Object.keys(FIXTURES) as FixtureName[]) {
    it(`transcodes ${name} and saves it for the conformance tests`, async () => {
      const fixture = FIXTURES[name];
      const result = await transcode(fixtureUrl(name).href);
      objectUrls.push(result.uri, result.thumbnailUri);

      expect(result.width).toBe(fixture.width);
      expect(result.height).toBe(fixture.height);
      expect(result.frameCount).toBe(fixture.frameCount);
      expect(result.durationMs).toBe(
        fixture.frametimesMs.reduce((sum, ms) => sum + ms, 0),
      );

      const video = await fetchBlob(result.uri);
      const thumbnail = await fetchBlob(result.thumbnailUri);
      expect(video.type).toBe('video/mp4');
      expect(video.size).toBe(result.byteSize);
      expect(thumbnail.type).toBe('image/png');

      await commands.writeConformanceOutput(
        'web',
        `${name}.mp4`,
        await toBase64(video),
      );
      await commands.writeConformanceOutput(
        'web',
        `${name}.png`,
        await toBase64(thumbnail),
      );
    });
  }

  it('scales the output down to the pixel limit', async () => {
    const result = await transcode(fixtureUrl('muybridge-race-horse').href, {
      limits: { maxOutputPixels: 15_000 },
    });
    objectUrls.push(result.uri, result.thumbnailUri);
    expect(result.width * result.height).toBeLessThanOrEqual(15_000);
    expect(result.width % 2).toBe(0);
    expect(result.height % 2).toBe(0);
    expect(result.width / result.height).toBeCloseTo(300 / 200, 1);
  });

  it('merges frames to stay under the frame rate cap', async () => {
    const result = await transcode(fixtureUrl('muybridge-race-horse').href, {
      limits: { maxFps: 5 },
    });
    objectUrls.push(result.uri, result.thumbnailUri);
    expect(result.frameCount).toBe(7);
    expect(result.durationMs).toBe(1500);
  });

  it('rejects a source over the byte limit', async () => {
    await expect(
      transcode(fixtureUrl('four-colors').href, {
        limits: { maxSourceBytes: 100 },
      }),
    ).rejects.toMatchObject({ code: 'source-too-large' });
  });

  it('rejects a source over the frame limit', async () => {
    await expect(
      transcode(fixtureUrl('four-colors').href, {
        limits: { maxSourceFrames: 2 },
      }),
    ).rejects.toMatchObject({ code: 'source-too-many-frames' });
  });

  it('rejects an output over the frame limit', async () => {
    await expect(
      transcode(fixtureUrl('four-colors').href, {
        limits: { maxOutputFrames: 2 },
      }),
    ).rejects.toMatchObject({ code: 'too-many-frames' });
  });

  it('rejects an output that stays over the byte limit', async () => {
    const error = await transcode(fixtureUrl('muybridge-race-horse').href, {
      limits: { maxOutputBytes: 1000 },
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TranscodeError);
    expect(error).toMatchObject({ code: 'output-too-large' });
  });

  it('rejects a file that is not a GIF', async () => {
    const uri = URL.createObjectURL(new Blob(['not a gif']));
    objectUrls.push(uri);
    await expect(transcode(uri)).rejects.toMatchObject({
      code: 'decode-failed',
    });
  });
});
