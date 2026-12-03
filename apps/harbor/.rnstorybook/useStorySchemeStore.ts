import type { ThemeScheme } from '@/src/common/theme';
import { create } from 'zustand';

// The scheme of the stories and the Storybook UI, apart from the app's theme
export const useStorySchemeStore = create<{ scheme: ThemeScheme }>(() => ({
  scheme: 'light',
}));
