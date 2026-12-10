import { TranscodeError } from '@polycentric/video-transcoding';
import { processAndUploadAnimatedImage } from './process-and-upload-animated-image';

const mockTranscode = jest.fn();
jest.mock('@polycentric/video-transcoding', () => {
  class TranscodeError extends Error {
    code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  }
  return {
    TranscodeError,
    transcode: (...args: unknown[]) => mockTranscode(...args),
  };
});

jest.mock('@polycentric/react-native-sdk', () => ({
  v2: {
    AnimatedImage: { create: (x: unknown) => x },
    Video: { create: (x: unknown) => x },
  },
}));

const blobOf = (name: string) => ({
  blob: { mimeType: name },
  digest: { value: name },
  bytes: new Uint8Array(),
});
const mockStoreBlobs = jest.fn();
jest.mock('./processAndUploadImage', () => ({
  readBytes: async (uri: string) => uri,
  createBlob: (_bytes: unknown, mimeType: string) => blobOf(mimeType),
  encodeImageVariants: async () => [{ ...blobOf('thumbnail'), meta: 'thumb' }],
  runStage: (_stage: string, work: () => unknown) => work(),
  storeBlobs: (...args: unknown[]) => mockStoreBlobs(...args),
}));

const actor = {} as never;
const source = { uri: 'a.gif', width: 0, height: 0, mimeType: 'image/gif' };

const storedMimeTypes = () =>
  mockStoreBlobs.mock.calls[0][1].map(
    (b: { blob: { mimeType: string } }) => b.blob.mimeType,
  );

beforeEach(() => jest.clearAllMocks());

it('uploads the original, the transcoded video and its thumbnail', async () => {
  mockTranscode.mockResolvedValue({
    uri: 'a.mp4',
    thumbnailUri: 'a.jpg',
    width: 320,
    height: 240,
    durationMs: 1499.6,
  });

  const animated = await processAndUploadAnimatedImage(actor, source);

  expect(storedMimeTypes()).toEqual(['image/gif', 'video/mp4', 'thumbnail']);
  // Falls back to the video's dimensions.
  expect(animated.image).toMatchObject({ width: 320, height: 240 });
  expect(animated.transcoded).toMatchObject({
    thumbnails: { images: ['thumb'] },
    durationMs: 1500,
    width: 320,
    height: 240,
  });
});

it('uploads only the original without an H.264 encoder', async () => {
  mockTranscode.mockRejectedValue(
    new TranscodeError('unsupported', 'no encoder'),
  );

  const animated = await processAndUploadAnimatedImage(actor, source);

  expect(storedMimeTypes()).toEqual(['image/gif']);
  expect(animated.transcoded).toBeUndefined();
});

it('rejects when transcoding fails', async () => {
  mockTranscode.mockRejectedValue(
    new TranscodeError('source-too-large', 'too large'),
  );

  await expect(processAndUploadAnimatedImage(actor, source)).rejects.toThrow();
  expect(mockStoreBlobs).not.toHaveBeenCalled();
});
