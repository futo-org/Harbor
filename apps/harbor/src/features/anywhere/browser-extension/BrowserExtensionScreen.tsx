import { useMemo } from 'react';
import { View } from 'react-native';
import { ListEmpty } from '@/src/common/components/ListEmpty';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { ExtensionSignIn } from './ExtensionSignIn';
import { ExtensionSiteConsent } from './ExtensionSiteConsent';
import { ExtensionThread } from './ExtensionThread';
import { ExtensionTopbar } from './ExtensionTopbar';
import { ExtensionUrlFeed } from './ExtensionUrlFeed';
import { useExtensionTab } from './hooks/useExtensionTab';
import { extensionTarget } from './lib/extension-target';

/** What the browser extension frames: Harbor for the page in the tab. */
export default function BrowserExtensionScreen() {
  usePageTitle('Anywhere');
  const { theme } = useTheme();
  const { identity } = useCurrentIdentity();
  const { tab, isPending } = useExtensionTab();
  const target = useMemo(
    () => extensionTarget(tab?.url, tab?.title, tab?.sitePath),
    [tab],
  );

  return (
    <View style={[Atoms.flex_1, theme.atoms.box.primary.bg]}>
      <ExtensionTopbar />
      {isPending ? (
        <ExtensionSiteConsent canPost={!!identity} />
      ) : target?.kind === 'post' ? (
        // A thread has its own reply box.
        <ExtensionThread {...target} />
      ) : target ? (
        <ExtensionUrlFeed
          // A draft is for the page it was started on.
          key={target.url}
          url={target.url}
          known={target.title ? tab : undefined}
          canPost={!!identity}
        />
      ) : (
        <ListEmpty>No page in this tab</ListEmpty>
      )}
      {target && !identity ? <ExtensionSignIn tabUrl={tab?.url} /> : null}
    </View>
  );
}
