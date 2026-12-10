import { type PolycentricActor, v2 } from '@polycentric/react-native-sdk';
import { TranscodeError, transcode } from '@polycentric/video-transcoding';
import { ANIMATED_IMAGE_LIMITS } from './animatedImageLimits';
import {
  type BlobBytes,
  createBlob,
  encodeImageVariants,
  readBytes,
  runStage,
  storeBlobs,
} from './processAndUploadImage';

export type AnimatedImageSource = {
  uri: string;
  width: number;
  height: number;
  mimeType: string;
};

/** Longest edge of the video's thumbnail. */
const THUMBNAIL_SIZES = [512];

/**
 * Upload an animated image together with its H.264 transcode and thumbnail.
 * The transcode is left out on devices without an H.264 encoder.
 */
export async function processAndUploadAnimatedImage(
  actor: PolycentricActor,
  source: AnimatedImageSource,
): Promise<v2.AnimatedImage> {
  const bytes = await runStage('decode', () => readBytes(source.uri));
  const original = createBlob(bytes, source.mimeType);
  const video = await transcodeToVideo(source.uri);

  await storeBlobs(actor, [original, ...(video?.blobs ?? [])]);

  return v2.AnimatedImage.create({
    image: {
      blob: original.blob,
      // Dropped and shared files may come without dimensions.
      width: source.width || video?.meta.width || 0,
      height: source.height || video?.meta.height || 0,
    },
    transcoded: video?.meta,
  });
}

async function transcodeToVideo(
  uri: string,
): Promise<{ meta: v2.Video; blobs: BlobBytes[] } | undefined> {
  const result = await runStage('encode', () =>
    transcode(uri, { limits: ANIMATED_IMAGE_LIMITS }).catch((error) => {
      if (error instanceof TranscodeError && error.code === 'unsupported') {
        return undefined;
      }
      throw error;
    }),
  );
  if (!result) return undefined;

  const [videoBytes, thumbnails] = await Promise.all([
    runStage('encode', () => readBytes(result.uri)),
    encodeImageVariants(result.thumbnailUri, {
      mode: 'fit',
      sizes: THUMBNAIL_SIZES,
    }),
  ]);
  const video = createBlob(videoBytes, 'video/mp4');

  const meta = v2.Video.create({
    blob: video.blob,
    thumbnails: { images: thumbnails.map((thumbnail) => thumbnail.meta) },
    durationMs: Math.round(result.durationMs),
    width: result.width,
    height: result.height,
  });
  return { meta, blobs: [video, ...thumbnails] };
}
