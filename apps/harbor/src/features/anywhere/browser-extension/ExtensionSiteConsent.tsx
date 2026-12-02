import { Button, Text } from '@/src/common/components';
import { Atoms, createThemedStyles } from '@/src/common/theme';
import type { ApprovalScope } from 'harbor-browser-extension/message-types';
import { View } from 'react-native';
import { postToShell } from '../lib/messaging';

/**
 * Asks before the extension tells Harbor which page the tab is on, since
 * looking up its posts tells the server.
 */
export function ExtensionSiteConsent() {
  const styles = useStyles();

  const approve = (scope: ApprovalScope) =>
    postToShell({ type: 'approve', scope });

  return (
    <View style={styles.container}>
      <View style={styles.intro}>
        <View style={styles.question}>
          <Text variant="title">
            Show Harbor posts about the pages you&apos;re on?
          </Text>
          <Text color="secondary">
            To find them, Harbor has to send each page&apos;s address to its
            server. Nothing is sent until you choose. You can review or change
            your choice anytime in the{' '}
            <Text
              color="accent"
              role="link"
              onPress={() => postToShell({ type: 'open-options' })}
            >
              extension options
            </Text>
            .
          </Text>
        </View>
        <View style={styles.choices}>
          <Button
            title="Everywhere"
            fullWidth
            onPress={() => approve('everywhere')}
          />
          <Button
            title="Only this website "
            variant="tertiary"
            fullWidth
            size="sm"
            onPress={() => approve('site')}
          />
          <Button
            title="Only this page"
            variant="tertiary"
            fullWidth
            size="sm"
            onPress={() => approve('page')}
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((_, define) =>
  define({
    container: [Atoms.flex_1, Atoms.justify_center, Atoms.p_xl],
    intro: [Atoms.flex_row, Atoms.align_center, Atoms.gap_lg],
    question: [Atoms.flex_1, Atoms.gap_sm],
    choices: Atoms.gap_sm,
  }),
);
