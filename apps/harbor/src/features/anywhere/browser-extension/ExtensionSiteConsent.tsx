import type { ApprovalScope } from 'harbor-browser-extension/message-types';
import { StyleSheet, View } from 'react-native';
import { LAYOUT_SIZES, TOPBAR_HEIGHT } from '@/src/common/components/metrics';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { AVATAR_SIZE, Block } from '@/src/common/components/skeletons/Block';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { PostSkeletonList } from '@/src/features/post/PostSkeleton';
import { AnywhereCard } from '../AnywhereCard';
import { postToShell } from '../lib/messaging';

/**
 * Asks before the extension tells Harbor which page the tab is on, since
 * looking up its posts tells the server.
 */
export function ExtensionSiteConsent({ canPost }: { canPost: boolean }) {
  const styles = useStyles();

  const approve = (scope: ApprovalScope) =>
    postToShell({ type: 'approve', scope });

  return (
    <View style={styles.container}>
      <View style={styles.column}>
        <AnywhereCard compact skeleton />
        <PostSkeletonList />
        {canPost ? (
          <View style={styles.composer}>
            <Block width={AVATAR_SIZE} height={AVATAR_SIZE} />
            <Block width={140} />
          </View>
        ) : null}
      </View>
      <View style={styles.backdrop}>
        <View style={styles.intro}>
          <View style={styles.question}>
            <Text variant="title">
              Show Harbor posts about the pages you&apos;re on?
            </Text>
            <Text color="secondary">
              To find them, Harbor has to send each page&apos;s address to the
              servers you&apos;ve chosen. Nothing is sent until you choose. You
              can review or change your choice anytime in the{' '}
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
              title="Always"
              fullWidth
              onPress={() => approve('everywhere')}
            />
            <Button
              title="Only this website"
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
    </View>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    // Fixed under the top bar: the document would otherwise scroll the
    // skeleton, and the prompt with it.
    container: [
      Atoms.fixed,
      Atoms.overflow_hidden,
      { top: TOPBAR_HEIGHT, left: 0, right: 0, bottom: 0 },
    ],
    // As `BrowserExtensionScreen`'s content.
    column: [
      Atoms.flex_1,
      Atoms.w_full,
      Atoms.self_center,
      { maxWidth: LAYOUT_SIZES.primaryColumnMaxWidth },
    ],
    // As `ExtensionUrlFeed`'s composer bar.
    composer: [
      Atoms.absolute,
      Atoms.flex_row,
      Atoms.items_center,
      Atoms.gap_md,
      Atoms.p_md,
      Atoms.border_t,
      theme.atoms.box.primary.border,
      theme.atoms.box.primary.bg,
      { bottom: 0, left: 0, right: 0 },
    ],
    backdrop: [
      StyleSheet.absoluteFill,
      Atoms.justify_center,
      Atoms.p_xl,
      theme.atoms.backdrop.modal,
    ],
    intro: [
      Atoms.w_full,
      // As `ExtensionLoginSheet`.
      { maxWidth: 500 },
      Atoms.self_center,
      Atoms.gap_lg,
      Atoms.p_xl,
      Atoms.rounded_xl,
      theme.atoms.box.primary.bg,
    ],
    question: Atoms.gap_sm,
    choices: Atoms.gap_sm,
  }),
);
