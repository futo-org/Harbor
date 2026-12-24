import { Image as ExpoImage, type ImageProps } from 'expo-image';
import { usePendingScreenshotImage } from '@/src/common/lib/usePendingScreenshotImage';
import { useFallbackUri } from './useFallbackUri';

type Props = Omit<ImageProps, 'source' | 'onError'> & {
  /** URLs tried in order; falls through to the next on load failure. */
  uris: string[];
  /** Called when the last URL fails too. */
  onAllUrisFailed?: () => void;
};

/** expo-image that retries the next URL when one fails to load. */
export function Image({ uris, recyclingKey, onAllUrisFailed, ...rest }: Props) {
  const { uri, isLastUri, onError } = useFallbackUri(uris);
  const { settleImage } = usePendingScreenshotImage(uri);

  return (
    <ExpoImage
      cachePolicy="memory-disk"
      {...rest}
      source={uri ? { uri } : undefined}
      recyclingKey={recyclingKey ?? uris[0]}
      onDisplay={settleImage}
      onError={
        uri
          ? () => {
              onError(uri);

              if (!isLastUri) return;

              settleImage();
              onAllUrisFailed?.();
            }
          : undefined
      }
    />
  );
}
