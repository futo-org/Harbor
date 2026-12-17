import { create } from 'zustand';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import type { PostScreenshot } from './capturePostScreenshot';

export type PostScreenshotRequest = {
  post: PostData;
  resolve: (screenshot: PostScreenshot) => void;
  reject: (err: unknown) => void;
};

export const usePostScreenshotStore = create<{
  /** The capture being run. */
  request: PostScreenshotRequest | null;
  /** Null while another capture is running. */
  requestPostScreenshot: (post: PostData) => Promise<PostScreenshot> | null;
  finishPostScreenshot: () => void;
}>((set, get) => ({
  request: null,
  requestPostScreenshot: (post) => {
    if (get().request) return null;

    return new Promise((resolve, reject) => {
      set({ request: { post, resolve, reject } });
    });
  },
  finishPostScreenshot: () => set({ request: null }),
}));
