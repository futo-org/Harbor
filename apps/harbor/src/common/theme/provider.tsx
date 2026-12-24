import {
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
} from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { useSettings } from '@/src/common/settings/useSettings';
import { isWeb } from '@/src/common/util/platform';
import {
  type Theme,
  type ThemePreference,
  type ThemeScheme,
  themes,
} from './themes';

export type ThemeContextValue = {
  theme: Theme;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
};

export const Context = createContext<ThemeContextValue | undefined>(undefined);
Context.displayName = 'PolycentricThemeContext';

export function ThemeProvider({ children }: PropsWithChildren) {
  const colorScheme = useColorScheme();
  const themePreference = useSettings((s) => s.theme);

  // Server snapshot is `false` so the first client render matches the
  // SSR shell; React re-renders with the real value right after hydration.
  const hydrated = useSyncExternalStore(
    useSettings.persist.onFinishHydration,
    useSettings.persist.hasHydrated,
    () => false,
  );

  const activeThemeName =
    hydrated && themePreference !== 'system'
      ? themePreference
      : colorScheme === 'dark'
        ? 'dark'
        : 'light';

  const setThemePreference = useCallback((preference: ThemePreference) => {
    useSettings.getState().setTheme(preference);
  }, []);

  const theme = useMemo(() => themes[activeThemeName], [activeThemeName]);

  // The interface style drives system chrome (liquid glass tab bars, sheets,
  // keyboard). Overriding it also overrides what `useColorScheme` reports, so
  // 'unspecified' hands both back to the OS. Waits for hydration so the
  // default preference doesn't briefly override a stored 'system'.
  useEffect(() => {
    if (isWeb || !hydrated) return;

    Appearance.setColorScheme(
      themePreference === 'system' ? 'unspecified' : themePreference,
    );
  }, [hydrated, themePreference]);

  // Keep the native window background in sync with the theme so the
  // moments where no surface has painted (splash dismissal, stack
  // transitions) don't flash the default white window.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.colors.box.primary.bg);
  }, [theme]);

  const value = useMemo(
    () => ({ theme, themePreference, setThemePreference }),
    [theme, themePreference, setThemePreference],
  );

  if (!hydrated) {
    return null;
  }

  const navTheme: typeof DefaultTheme = {
    dark: theme.scheme === 'dark',
    colors: {
      primary: theme.colors.accent,
      background: theme.colors.box.primary.bg,
      card: theme.colors.box.secondary.bg,
      text: theme.colors.primary,
      border: theme.colors.box.primary.border,
      notification: theme.colors.box.danger.bg,
    },
    fonts: DefaultTheme.fonts,
  };

  return (
    <Context.Provider value={value}>
      <NavigationThemeProvider value={navTheme}>
        {children}
      </NavigationThemeProvider>
    </Context.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(Context);

  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }

  return ctx;
}

export function ThemeOverride({
  scheme,
  children,
}: PropsWithChildren<{ scheme: ThemeScheme }>) {
  const parent = useTheme();

  const value = useMemo(
    () => ({ ...parent, theme: themes[scheme] }),
    [parent, scheme],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
