import AsyncStorage from '@react-native-async-storage/async-storage';
import { darkTheme, theme } from '@storybook/react-native';
import { FullUI } from '@storybook/react-native-ui';
import type { ComponentProps } from 'react';
import { view } from './storybook.requires';
import { useStorySchemeStore } from './useStorySchemeStore';

// Outside the local and dev variants, withStorybook swaps this file for its own stub
const StorybookUIRoot = view.getStorybookUI({
  storage: {
    getItem: AsyncStorage.getItem,
    setItem: AsyncStorage.setItem,
  },
  CustomUIComponent: StorySchemeUI,
});

export default StorybookUIRoot;

// The stock UI follows `useColorScheme`, which on web is the browser's scheme
// and can't be overridden, so it gets the story scheme's theme instead
function StorySchemeUI(props: ComponentProps<typeof FullUI>) {
  const scheme = useStorySchemeStore((state) => state.scheme);
  return <FullUI {...props} theme={scheme === 'dark' ? darkTheme : theme} />;
}
