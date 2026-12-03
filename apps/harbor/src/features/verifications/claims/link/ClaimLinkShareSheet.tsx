import { Button } from '@/src/common/components/primitives/Button';
import { CopyButton } from '@/src/common/components/composites/CopyButton';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { create } from 'zustand';

const QR_CARD_WIDTH = 300;
const QR_CODE_PADDING = 25;

type ClaimLinkShare = {
  link: string;
  title: string;
  /** What the claim is about. Shown under the code */
  caption: string;
  hint?: string;
  /** Button that starts the claim here. The sheet closes before `onPress` */
  start?: { title: string; onPress: () => void };
};

export const useClaimLinkShareSheetStore = create<{
  /** Kept after closing so the native dismiss animation has content. */
  share: ClaimLinkShare | null;
  open: boolean;
  openWith: (share: ClaimLinkShare) => void;
  close: () => void;
}>((set) => ({
  share: null,
  open: false,
  openWith: (share) => set({ share, open: true }),
  close: () => set({ open: false }),
}));

/** QR code and link that open a prefilled claim form */
export function ClaimLinkShareSheet() {
  const share = useClaimLinkShareSheetStore((s) => s.share);
  const open = useClaimLinkShareSheetStore((s) => s.open);
  const onClose = useClaimLinkShareSheetStore((s) => s.close);
  const { theme } = useTheme();

  if (!share) return null;

  const { link, title, caption, hint, start } = share;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      detents={['auto']}
      scrollable={false}
      header={<Sheet.Header title={title} onClose={onClose} />}
    >
      <Sheet.Content
        scrollable={false}
        style={[Atoms.items_center, Atoms.gap_lg]}
      >
        <View
          style={[
            Atoms.rounded_lg,
            Atoms.items_center,
            // White in both themes: the QR code needs a light background
            { backgroundColor: theme.colors.light },
            theme.atoms.shadow.neutral,
            {
              width: QR_CARD_WIDTH,
              padding: QR_CODE_PADDING,
              gap: QR_CODE_PADDING,
            },
          ]}
        >
          <QRCode
            testID="claim-link-qr"
            value={link}
            size={QR_CARD_WIDTH - QR_CODE_PADDING * 2}
            backgroundColor="transparent"
          />
          <Text
            variant="title"
            fontWeight="bold"
            color="dark"
            numberOfLines={2}
            style={Atoms.text_center}
          >
            {caption}
          </Text>
        </View>

        {hint ? (
          <Text color="muted" style={Atoms.text_center}>
            {hint}
          </Text>
        ) : null}

        <View
          style={[
            Atoms.flex_row,
            Atoms.gap_sm,
            // A lone Copy button would be too wide at full width.
            canShareUrl ? Atoms.w_full : { width: QR_CARD_WIDTH },
          ]}
        >
          <View style={Atoms.flex_1}>
            <CopyButton title="Copy Link" value={link} />
          </View>
          {canShareUrl ? (
            <View style={Atoms.flex_1}>
              <Button
                title="Share Link"
                icon="share"
                variant="secondary"
                size="md"
                fullWidth
                onPress={() => nativeShareUrl(link)}
              />
            </View>
          ) : null}
        </View>

        {start ? (
          <View style={canShareUrl ? Atoms.w_full : { width: QR_CARD_WIDTH }}>
            <Button
              title={start.title}
              icon="verify"
              variant="primary"
              size="md"
              fullWidth
              testID="claim-link-start"
              onPress={() => {
                onClose();
                start.onPress();
              }}
            />
          </View>
        ) : null}
      </Sheet.Content>
    </Sheet>
  );
}
