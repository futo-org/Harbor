import { Button, Text } from '@/src/common/components';
import { Atoms, createThemedStyles } from '@/src/common/theme';
import type { ApprovalScope } from 'harbor-browser-extension/message-types';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { postToShell } from '../lib/messaging';

/**
 * Asks before the extension tells Harbor which page the tab is on, since
 * looking up its posts tells the server.
 */
export function ExtensionSiteConsent() {
  const styles = useStyles();
  const [remember, setRemember] = useState(true);

  const approve = (scope: ApprovalScope) =>
    postToShell({ type: 'approve', scope, remember });

  return (
    <View style={styles.container}>
      <View style={styles.intro}>
        <Text variant="title">
          Show Harbor posts about the pages you&apos;re on?
        </Text>
        <Text color="secondary">
          To find them, Harbor has to send each page&apos;s address to its
          server. Nothing is sent until you choose.
        </Text>
      </View>
      <View style={styles.rememberRow}>
        <View style={styles.rememberLabel}>
          <Text>Remember my choice</Text>
          <Text variant="small" fontWeight="regular" color="muted">
            Otherwise it lasts until Harbor Anywhere is closed
          </Text>
        </View>
        <Switch value={remember} onValueChange={setRemember} />
      </View>
      <View style={styles.choices}>
        <Button
          title="Everywhere"
          fullWidth
          onPress={() => approve('everywhere')}
        />
        <Button
          title="This website only"
          variant="secondary"
          fullWidth
          onPress={() => approve('site')}
        />
        <Button
          title="This page only"
          variant="secondary"
          fullWidth
          onPress={() => approve('page')}
        />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((_, define) =>
  define({
    container: [Atoms.flex_1, Atoms.justify_center, Atoms.p_xl, Atoms.gap_lg],
    intro: Atoms.gap_sm,
    choices: Atoms.gap_sm,
    rememberRow: [Atoms.flex_row, Atoms.items_center, Atoms.gap_md],
    rememberLabel: [Atoms.flex_1, Atoms.gap_2xs],
  }),
);
