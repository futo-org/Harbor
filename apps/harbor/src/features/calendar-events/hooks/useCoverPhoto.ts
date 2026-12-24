import type { v2 } from '@polycentric/react-native-sdk';
import { useCallback, useState } from 'react';
import {
  type ImageAttachment,
  type ImageAttachmentStatus,
  useImageAttachments,
} from '@/src/common/lib/images/useImageAttachments';

/** Cover photo for the create form. Max one */
export function useCoverPhoto(
  disabled: boolean,
  setError: (error: string | null) => void,
  /** Already uploaded photo to start with */
  initial?: v2.ImageSet,
) {
  const [cover, setCover] = useState<ImageAttachment[]>([]);
  const [uploaded, setUploaded] = useState(initial);

  const getAttachments = useCallback(() => cover, [cover]);

  const addAttachments = useCallback((additions: ImageAttachment[]) => {
    setCover((prev) => [...prev, ...additions].slice(0, 1));
  }, []);

  const setAttachmentStatus = useCallback(
    (id: string, status: ImageAttachmentStatus) => {
      setCover((prev) =>
        prev.map((attachment) =>
          attachment.id === id ? { ...attachment, status } : attachment,
        ),
      );
    },
    [],
  );

  const removeAttachment = useCallback((id: string) => {
    setCover((prev) => prev.filter((attachment) => attachment.id !== id));
  }, []);

  const attachments = useImageAttachments({
    getAttachments,
    addAttachments,
    setAttachmentStatus,
    removeAttachment,
    disabled,
    setError,
  });

  return {
    ...attachments,
    cover,
    uploaded,
    removeUploaded: () => setUploaded(undefined),
    isUploading: cover.some((attachment) => attachment.status !== 'ready'),
    reset: () => {
      setCover([]);
      setUploaded(initial);
    },
  };
}

export type CoverPhoto = ReturnType<typeof useCoverPhoto>;
