import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, type TextInputInstance, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { Routes } from '@/src/common/constants/routes';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { parseAnywhereUrl } from '@/src/common/util/anywhere-url';
import { isAndroid, isIOS, isWeb } from '@/src/common/util/platform';
import { SearchField } from '@/src/features/search/SearchField';
import { useAnywhereHomeRoute } from './hooks/useAnywhereHomeRoute';

/** Shows the open page's address, and opens the one entered. */
export function AnywhereUrlField({ url = '' }: { url?: string }) {
  const inputRef = useRef<TextInputInstance>(null);
  const [text, setText] = useState(url);
  const [focused, setFocused] = useState(false);
  useEffect(() => setText(url), [url]);

  const submit = () => {
    const next = parseAnywhereUrl(text);
    if (!next) return;
    inputRef.current?.blur();
    if (next !== url) router.navigate(Routes.tabs.anywhere.url(next) as Href);
  };

  return (
    <SearchField onPress={() => inputRef.current?.focus()}>
      <Icon name="globe" size={16} color="muted" />
      <TextInput
        ref={inputRef}
        variant="plain"
        accessibilityLabel="Web address"
        placeholder="Enter a web address"
        value={focused ? text : text.replace(/^https:\/\/(www\.)?/, '')}
        selection={isAndroid && !focused ? { start: 0, end: 0 } : undefined}
        onFocus={() => {
          setFocused(true);
          requestAnimationFrame(() => {
            const input = inputRef.current;
            if (isWeb) (input as unknown as HTMLInputElement | null)?.select();
            else input?.setSelection(0, text.length);
          });
        }}
        onBlur={() => setFocused(false)}
        onChangeText={setText}
        onSubmitEditing={submit}
        // The whole address is replaced more often than edited.
        selectTextOnFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        keyboardType="url"
        returnKeyType="go"
        style={[
          Atoms.py_0,
          Atoms.px_0,
          Atoms.flex_1,
          isIOS && { lineHeight: undefined },
        ]}
      />
    </SearchField>
  );
}

/** The top bar of a page's comments: a way back, and its address field. */
export function AnywhereUrlBar({ url }: { url?: string }) {
  const { theme } = useTheme();
  const homeRoute = useAnywhereHomeRoute();

  return (
    <View
      style={[
        Atoms.w_full,
        Atoms.align_center,
        Atoms.flex_row,
        Atoms.gap_md,
        // As the search bar on Explore.
        Atoms.px_lg,
        Atoms.py_md,
        theme.atoms.box.primary.bg,
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace(homeRoute)
        }
        hitSlop={Spacing.lg}
        style={({ pressed }) => [pressed && Atoms.faded]}
      >
        <Icon name="chevronBack" size={24} color="primary" />
      </Pressable>
      <View style={Atoms.flex_1}>
        <AnywhereUrlField url={url} />
      </View>
    </View>
  );
}
