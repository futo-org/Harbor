import { create } from 'zustand';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';

export const usePostScreenshotStore = create<{
  /** The post being captured. */
  post: PostData | null;
  /** Ignored while another capture is running. */
  requestPostScreenshot: (post: PostData) => void;
  finishPostScreenshot: () => void;
}>((set, get) => ({
  post: null,
  requestPostScreenshot: (post) => {
    if (!get().post) set({ post });
  },
  finishPostScreenshot: () => set({ post: null }),
}));
