import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { ListItemGroup } from '@/src/common/components/composites/ListItemGroup';
import { Screen } from '@/src/common/components/layout/Layout';
import { ScreenHeader } from '@/src/common/components/layout/ScreenHeader';
import { Button } from '@/src/common/components/primitives/Button';
import { ListItem } from '@/src/common/components/primitives/ListItem';
import { Text } from '@/src/common/components/primitives/Text';
import { useHead } from '@/src/common/lib/head/useHead';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { anywhereBrowserExtensionHead } from '@/src/features/anywhere/head';
import { useAnywhereHomeRoute } from './hooks/useAnywhereHomeRoute';

/** Each browser's store, with the extension's listing once it has one. */
const STORES: { browser: string; store: string; url?: string }[] = [
  {
    browser: 'Chrome and Brave',
    store: 'Chrome Web Store',
    url: 'https://chromewebstore.google.com/detail/harbor-anywhere/cpjdenlifojmmddcigneiahgbkkbojlm',
  },
  {
    browser: 'Firefox',
    store: 'Firefox Add-ons',
    url: 'https://addons.mozilla.org/firefox/addon/harbor-anywhere/',
  },
  { browser: 'Edge', store: 'Edge Add-ons' },
  { browser: 'Safari', store: 'App Store' },
];

/** Where to get the browser extension for each browser. */
export default function GetExtensionScreen() {
  useHead(anywhereBrowserExtensionHead);
  const { theme } = useTheme();
  const homeRoute = useAnywhereHomeRoute();

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <View style={[Atoms.px_lg, Atoms.flex_1, theme.atoms.box.primary.bg]}>
          <ScreenHeader
            title="Browser extension"
            onBack={() =>
              router.canGoBack() ? router.back() : router.replace(homeRoute)
            }
          />
          <ScrollView
            style={Atoms.flex_1}
            contentContainerStyle={[Atoms.gap_xl, Atoms.pb_2xl]}
          >
            <Text color="muted">
              Harbor Anywhere opens Harbor beside the page you are on, to
              comment on it and read what others have said.
            </Text>
            {STORES.map(({ browser, store, url }) => (
              <ListItemGroup key={browser} label={browser}>
                <ListItem pressable={false}>
                  <View
                    style={[
                      Atoms.flex_row,
                      Atoms.align_center,
                      Atoms.justify_between,
                      Atoms.gap_md,
                      Atoms.pl_xs,
                    ]}
                  >
                    <Text>{store}</Text>
                    <Button
                      title={url ? 'Get the extension' : 'Not available yet'}
                      variant={url ? 'primary' : 'tertiary'}
                      size="sm"
                      disabled={!url}
                      onPress={() => window.open(url, '_blank', 'noopener')}
                    />
                  </View>
                </ListItem>
              </ListItemGroup>
            ))}
          </ScrollView>
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}
