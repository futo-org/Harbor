import { ImageDropOverlay } from '@/src/common/components/composites/ImageDropOverlay';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { MAX_ATTACHMENTS } from '@/src/common/lib/images/useImageAttachments';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { isWeb } from '@/src/common/util/platform';
import type { types, v2 } from '@polycentric/react-native-sdk';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { ComposeSheetFooterBar } from './ComposeSheetFooterBar';
import { ComposerFields } from './ComposerFields';
import { useComposer } from './hooks/useComposer';
import { MentionSearchOverlay } from './components/MentionSearchOverlay';
import { MentionProvider } from './hooks/useMentionStore';

type ComposeSheetProps = {
  /** TODO: should be v2 `SignedEvent` */
  onPostCreated: (signedEvent: types.SignedEvent) => void | Promise<void>;
  replyTo?: PostData | null;
  /** Event to quote. A post, or eg a calendar event */
  quote?: v2.EventKey;
  /** The page the post is about, if any. */
  attributedTo?: v2.Link;
  /** Open the image picker as soon as the composer mounts. */
  attachOnMount?: boolean;
  /** Closes a composer shown within a screen, rather than as a route modal. */
  onClose?: () => void;
};

export function ComposeSheet({
  onPostCreated,
  replyTo,
  quote,
  attributedTo,
  attachOnMount = false,
  onClose: closeInline,
}: ComposeSheetProps) {
  const { theme } = useTheme();

  // The composer is presented as a route modal; closing pops it.
  const popRoute = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);

  const composer = useComposer({
    onPostCreated,
    replyTo,
    quote,
    attributedTo,
    attachOnMount,
    onClose: closeInline ?? popRoute,
  });

  // Focus the field only after the sheet has presented (iOS fix)
  const [autoFocus, setAutoFocus] = useState(false);

  const postAction = composer.submitting ? (
    <ActivityIndicator
      size="small"
      color={theme.colors.accent}
      accessibilityLabel="Posting"
    />
  ) : (
    <Button
      title={'Post'}
      testID="composeSubmit"
      onPress={composer.handlePost}
      variant="primary"
      disabled={!composer.canPost}
      size="sm"
    />
  );

  const fields = (
    <ComposerFields
      isReply={composer.isReply}
      replyTo={composer.replyTo}
      quote={quote}
      error={composer.error}
      currentIdentityKey={composer.currentIdentityKey}
      placeholder={composer.placeholder}
      setText={composer.setText}
      attachments={composer.attachments}
      submitting={composer.submitting}
      canPost={composer.canPost}
      onPost={composer.handlePost}
      onRemoveAttachment={composer.handleRemoveAttachment}
      linkPreview={composer.linkPreview}
      linkPreviewLoading={composer.linkPreviewLoading}
      onRemoveLinkPreview={composer.handleRemoveLinkPreview}
      autoFocus={isWeb ? autoFocus : true}
    />
  );

  const footer = (
    <ComposeSheetFooterBar
      variant={isWeb ? 'web' : 'native'}
      charCount={composer.text.length}
      submitting={composer.submitting}
      canPost={composer.canPost}
      onPost={composer.handlePost}
      onAttachImage={() => void composer.handleAttachImage()}
      onCaptureImage={
        isWeb ? undefined : () => void composer.handleCaptureImage()
      }
      attachDisabled={composer.attachDisabled}
    />
  );

  if (!isWeb) {
    return (
      <Screen keyboardAvoiding>
        <Screen.PrimaryColumn>
          <Topbar
            title={composer.title}
            left={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                onPress={composer.handleClose}
                hitSlop={Spacing.lg}
                style={({ pressed }) => [pressed && Atoms.faded]}
              >
                <Text color="muted">Cancel</Text>
              </Pressable>
            }
            right={postAction}
          />

          <MentionProvider>
            <ScrollView
              style={Atoms.flex_1}
              contentContainerStyle={Atoms.p_lg}
              keyboardShouldPersistTaps="handled"
            >
              {fields}
            </ScrollView>
            <MentionSearchOverlay />
          </MentionProvider>

          {footer}
        </Screen.PrimaryColumn>
      </Screen>
    );
  }

  return (
    <Sheet
      {...(closeInline
        ? { open: true, onClose: composer.handleClose }
        : { open: undefined })}
      detents={[1]}
      onPresented={() => setAutoFocus(true)}
      footer={footer}
      header={
        <Sheet.Header
          title={composer.title}
          onClose={composer.handleClose}
          right={postAction}
        />
      }
      overlay={
        <ImageDropOverlay
          onDrop={composer.ingestAssets}
          remainingSlots={MAX_ATTACHMENTS - composer.attachments.length}
          disabled={composer.attachDisabled}
        />
      }
    >
      <Sheet.Content
        scrollable={false}
        style={[
          Atoms.py_lg,
          Atoms.px_lg,
          {
            minHeight: 200,
          },
        ]}
      >
        {/* The web Sheet teleports its content through a portal, which
            re-mounts children under the app's PortalHost — a provider outside
            the Sheet is not an ancestor there, so it must live inside. */}
        <MentionProvider>
          {fields}
          <MentionSearchOverlay />
        </MentionProvider>
      </Sheet.Content>
    </Sheet>
  );
}
