import {
  BlobSource,
  EncodedPacketSink,
  Input,
  MP4,
  VideoSampleSink,
} from 'mediabunny';
import { afterEach, describe, expect, it } from 'vitest';

import { transcode } from '../../index.web';
import { FIXTURES, type FixtureName } from '../__fixtures__/manifest';
import {
  defineTranscodeConformance,
  type ConformanceAdapter,
  type OutputInfo,
  type ThumbnailInfo,
} from '../__tests__/conformance';
import { fixtureUrl } from '../__tests__/fixtures';
import { frameIndexAt } from '../__tests__/harness';

const objectUrls = new Set<string>();

afterEach(() => {
  for (const url of objectUrls) {
    URL.revokeObjectURL(url);
  }
  objectUrls.clear();
});

const fixtureUris = new Map<string, FixtureName>();

const adapter: ConformanceAdapter = {
  name: 'web',
  async transcode(uri, options) {
    const result = await transcode(uri, options);
    objectUrls.add(result.uri);
    objectUrls.add(result.thumbnailUri);
    return result;
  },
  async fixtureUri(name) {
    const uri = fixtureUrl(name).href;
    fixtureUris.set(uri, name);
    return uri;
  },
  async sourceFrameAt(uri, seconds) {
    const name = fixtureUris.get(uri);
    if (!name) {
      throw new Error(`Unknown fixture URI ${uri}.`);
    }
    const blob = await (await fetch(uri)).blob();
    const decoder = new ImageDecoder({
      data: blob.stream(),
      type: 'image/gif',
      preferAnimation: true,
    });
    try {
      const { image } = await decoder.decode({
        frameIndex: frameIndexAt(FIXTURES[name].delaysMs, seconds),
        completeFramesOnly: true,
      });
      try {
        const width = image.displayWidth;
        const height = image.displayHeight;
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('2d');
        if (!context) {
          throw new Error('No 2D context.');
        }
        context.clearRect(0, 0, width, height);
        context.drawImage(image, 0, 0);
        return {
          width,
          height,
          data: context.getImageData(0, 0, width, height).data,
        };
      } finally {
        image.close();
      }
    } finally {
      decoder.close();
    }
  },
  async outputFrameAt(uri, seconds) {
    const blob = await (await fetch(uri)).blob();
    const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error('The MP4 has no video track.');
    }
    const sample = await new VideoSampleSink(track).getSample(seconds);
    if (!sample) {
      throw new Error(`No sample at ${seconds}s.`);
    }
    try {
      const width = sample.displayWidth;
      const height = sample.displayHeight;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No 2D context.');
      }
      sample.draw(context, 0, 0);
      return {
        width,
        height,
        data: context.getImageData(0, 0, width, height).data,
      };
    } finally {
      sample.close();
    }
  },
  async outputInfo(uri): Promise<OutputInfo> {
    const blob = await (await fetch(uri)).blob();
    const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
    const format = await input.getFormat();
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error('The MP4 has no video track.');
    }
    const packets = [];
    for await (const packet of new EncodedPacketSink(track).packets()) {
      packets.push(packet);
    }
    return {
      format: format === MP4 ? 'mp4' : 'unknown',
      codec: track.codec,
      codecParameterString: await track.getCodecParameterString(),
      displayWidth: track.displayWidth,
      displayHeight: track.displayHeight,
      durationSeconds: await track.computeDuration(),
      packetTimestamps: packets.map((packet) => packet.timestamp),
      firstPacketIsKeyframe: packets[0]?.type === 'key',
      decodable: await track.canDecode(),
      byteSize: blob.size,
    };
  },
  async thumbnailInfo(uri): Promise<ThumbnailInfo> {
    const blob = await (await fetch(uri)).blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No 2D context.');
      }
      context.drawImage(bitmap, 0, 0);
      const [r = 0, g = 0, b = 0] = context.getImageData(
        Math.floor(bitmap.width / 2),
        Math.floor(bitmap.height / 2),
        1,
        1,
      ).data;
      return {
        type: blob.type,
        width: bitmap.width,
        height: bitmap.height,
        center: [r, g, b],
      };
    } finally {
      bitmap.close();
    }
  },
  disposeResult(result) {
    objectUrls.delete(result.uri);
    objectUrls.delete(result.thumbnailUri);
    URL.revokeObjectURL(result.uri);
    URL.revokeObjectURL(result.thumbnailUri);
  },
};

defineTranscodeConformance(adapter, { describe, expect, it });
