import type { v2 } from '@polycentric/react-native-sdk';
import { router } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Switch,
  View,
  type ViewStyle,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CopyButton } from '@/src/common/components/composites/CopyButton';
import type { IconProps } from '@/src/common/components/Icon';
import Icon from '@/src/common/components/Icon';
import { Screen } from '@/src/common/components/layout/Layout';
import { ScreenHeader } from '@/src/common/components/layout/ScreenHeader';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { Routes } from '@/src/common/constants/routes';
import type { TextColor } from '@/src/common/theme/colors';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { EmojiFingerprint } from '@/src/features/identity-pairing/components/EmojiFingerprint';
import { usePairIdentityIssuer } from '@/src/features/identity-pairing/hooks/usePairIdentityIssuer';
import { useCountdown } from '../hooks/useCountdown';
import { pairingLinkFrom } from '../pairingCode';

/** Width of the UI elements in the pairing info card. */
const PAIRING_BLOCK_WIDTH = 300;

// TODO: structured error reporting from rs-core
const RS_CORE_EXPIRATION_ERROR_MSG =
  'CoreError.InvalidInput: Invalid input: pairing session has expired';

export default function PairIdentityIssuerScreen() {
  const { theme } = useTheme();

  const { info, expiresAt, claimers, error, stage, approveClaimer } =
    usePairIdentityIssuer();

  const { remainingSeconds, ...countdown } = useCountdown(expiresAt);

  /**
   * The index into the claimers array to display to the user.
   * May be out of bounds if we have no pending claimers.
   */
  const [claimerCursor, setClaimerCursor] = useState<number>(0);

  /** Reject the currently-displayed claimer. */
  const rejectClaimer = () => {
    setClaimerCursor((count) => (count === claimerCursor ? count + 1 : count));
  };

  let pendingClaimer: string | null = null;

  const errorIsExpired = error === RS_CORE_EXPIRATION_ERROR_MSG;

  // Expiration can be surfaced by rs-core as a validation error or from our
  // countdown reaching 0.
  const expired = countdown.expired || errorIsExpired;

  if ((stage === 'polling' || stage === 'approving') && !expired) {
    pendingClaimer = claimers.at(claimerCursor) ?? null;
  }

  let mainContent: ReactNode;

  if (stage === 'done') {
    // Successful pairing takes precedence over any other status.
    mainContent = (
      <StatusDisplay
        icon="success"
        summary="Pairing successful."
        details="Your other device should see the approval soon."
      />
    );
  } else if (error && !errorIsExpired) {
    // Keep any fatal error showing even after the session expires
    mainContent = (
      <StatusDisplay icon="error" summary={'Pairing failed.'} details={error} />
    );
  } else if (expired) {
    mainContent = (
      <StatusDisplay icon="error" summary="The pairing link expired." />
    );
  } else {
    // If we still believe the session to be valid, display its pairing info.
    mainContent = (
      <>
        <Text style={[Atoms.mx_lg]}>
          On your other device, press "I already have an identity" and then
          "Pair with existing device." From there, you can scan the QR code
          displayed here or paste the pairing link after copying it.
        </Text>
        <PairingInfoCard info={info} remainingSeconds={remainingSeconds} />
      </>
    );
  }

  return (
    <>
      <Screen>
        <Screen.PrimaryColumn>
          <View style={[Atoms.px_lg, Atoms.flex_1, theme.atoms.box.primary.bg]}>
            <ScreenHeader title="Pair Identity" onBack={exit} />
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                Atoms.items_center,
                Atoms.w_full,
                Atoms.py_3xl,
              ]}
            >
              {mainContent}
            </ScrollView>
          </View>
        </Screen.PrimaryColumn>
      </Screen>

      <ApprovalSheet
        claimer={pendingClaimer}
        currentlyApproving={stage === 'approving'}
        onAccept={approveClaimer}
        onDeny={rejectClaimer}
      />
    </>
  );
}

function PairingInfoCard({
  info,
  remainingSeconds,
}: {
  info: v2.PairingInfo | null;
  remainingSeconds: number | null;
}) {
  const { theme } = useTheme();
  const link = info ? pairingLinkFrom(info) : null;

  return (
    <View
      style={[
        Atoms.gap_md,
        Atoms.p_lg,
        Atoms.rounded_lg,
        Atoms.my_3xl,
        theme.atoms.box.secondary.bg,
      ]}
    >
      <PairingQRCode link={link} />
      <CopyButton title="Copy pairing link" value={link} />
      <View style={Atoms.items_center}>
        <CountdownTimer remainingSeconds={remainingSeconds} />
      </View>
    </View>
  );
}

function PairingQRCode({ link }: { link: string | null }) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        Atoms.items_center,
        Atoms.justify_center,
        Atoms.rounded_lg,
        Atoms.overflow_hidden,
        { backgroundColor: theme.colors.light },
      ]}
    >
      {link ? (
        <QRCode
          value={link}
          size={PAIRING_BLOCK_WIDTH}
          color={theme.colors.dark}
          backgroundColor={theme.colors.light}
          quietZone={32}
        />
      ) : (
        <View
          style={{
            width: PAIRING_BLOCK_WIDTH,
            height: PAIRING_BLOCK_WIDTH,
          }}
        />
      )}
    </View>
  );
}

function CountdownTimer({
  remainingSeconds,
}: {
  remainingSeconds: number | null;
}) {
  let timeStr = '--:--';

  if (remainingSeconds !== null) {
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    timeStr = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return (
    <View style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_sm]}>
      <Icon name="time" size={16} color="muted" />
      <Text variant="small" color="muted">
        Valid for{'  '}
        <Text variant="small" monospace color="accent">
          {timeStr}
        </Text>
      </Text>
    </View>
  );
}

/** Display the outcome of the pairing process to the user. */
function StatusDisplay({
  icon,
  summary,
  details,
}: {
  icon: 'success' | 'error';
  summary: string;
  details?: string;
}) {
  const { theme } = useTheme();

  let iconName: IconProps['name'];
  let iconColor: IconProps['color'];
  let detailsColor: TextColor;
  let detailsBox: ViewStyle[];

  if (icon === 'success') {
    iconName = 'checkmarkCircle';
    iconColor = 'accent';
    detailsColor = 'primary';
    detailsBox = [
      theme.atoms.box.secondary.bg,
      theme.atoms.box.secondary.border,
    ];
  } else {
    iconName = 'closeCircle';
    iconColor = 'danger';
    detailsColor = 'danger';
    detailsBox = [
      theme.atoms.box.danger.bg_subtle,
      theme.atoms.box.danger.border_subtle,
    ];
  }

  return (
    <View
      style={[
        Atoms.py_2xl,
        Atoms.gap_md,
        Atoms.items_center,
        { width: '100%', maxWidth: 450 },
      ]}
    >
      <Icon name={iconName} size={72} color={iconColor} />

      <Text variant="subtitle">{summary}</Text>

      {details ? (
        <View
          style={[
            Atoms.p_sm,
            Atoms.rounded_lg,
            Atoms.w_full,
            detailsBox,
            Atoms.border,
          ]}
        >
          <Text color={detailsColor}>{details}</Text>
        </View>
      ) : null}

      <View style={{ width: '100%' }}>
        <Button title="Done" variant="primary" fullWidth onPress={exit} />
      </View>
    </View>
  );
}

/** Render the approval sheet and show it if `claimer` is non-null. */
function ApprovalSheet({
  claimer,
  currentlyApproving,
  onAccept,
  onDeny,
}: {
  claimer: string | null;
  currentlyApproving: boolean;
  onAccept: (claimer: string, asRotation: boolean) => void;
  onDeny: () => void;
}) {
  const { theme } = useTheme();
  const [asRotation, setAsRotation] = useState<boolean>(true);

  const approveClaimer = useCallback(() => {
    if (!claimer) return;
    onAccept(claimer, asRotation);
  }, [onAccept, claimer, asRotation]);

  // We want to keep displaying the last shown claimer while the sheet is dismissing.
  // To do this, we keep `displayClaimer` up to date unless `claimer` switches to null.
  const [displayClaimer, setDisplayClaimer] = useState<string | null>(null);
  if (claimer && claimer !== displayClaimer) {
    setDisplayClaimer(claimer);
  }

  const showSheet = !!claimer;
  const renderContent = !!displayClaimer;

  return (
    <Sheet
      open={showSheet}
      detents={[0.6, 1]}
      dismissible={false}
      onClose={onDeny}
    >
      <Sheet.Header
        title="Pair Requested"
        onClose={onDeny}
        disabled={currentlyApproving}
      />
      <Sheet.Content
        style={[Atoms.px_lg, Atoms.pt_2xl, Atoms.pb_lg, Atoms.gap_lg]}
      >
        {renderContent ? (
          <>
            <View style={[Atoms.items_center, Atoms.gap_md]}>
              <View
                style={[
                  Atoms.w_full,
                  Atoms.items_center,
                  Atoms.gap_md,
                  Atoms.p_lg,
                  Atoms.rounded_lg,
                  theme.atoms.box.secondary.bg,
                ]}
              >
                <Text variant="subtitle" style={{ textAlign: 'center' }}>
                  Do these emojis match your other device?
                </Text>
                <EmojiFingerprint publicKey={displayClaimer} />
                <Text
                  variant="small"
                  color="muted"
                  monospace
                  style={{ textAlign: 'center' }}
                  selectable
                >
                  {displayClaimer}
                </Text>
              </View>
            </View>

            <View
              style={[
                Atoms.flex_row,
                Atoms.gap_sm,
                Atoms.justify_center,
                Atoms.items_center,
              ]}
            >
              {currentlyApproving ? (
                <View
                  style={[
                    Atoms.items_center,
                    Atoms.justify_center,
                    Atoms.py_md,
                  ]}
                >
                  <ActivityIndicator size="small" />
                </View>
              ) : (
                <Button
                  title="Yes, pair this device"
                  variant="primary"
                  size="md"
                  onPress={approveClaimer}
                />
              )}
              <Button
                title="Cancel"
                variant="secondary"
                size="md"
                onPress={onDeny}
                disabled={currentlyApproving}
              />
            </View>

            <View
              style={[
                Atoms.flex_row,
                Atoms.items_center,
                Atoms.gap_md,
                Atoms.p_md,
                Atoms.rounded_md,
                theme.atoms.box.secondary.bg,
                theme.atoms.box.secondary.border,
                Atoms.border,
              ]}
            >
              <View style={[Atoms.flex_1, Atoms.gap_xs]}>
                <Text variant="small" fontWeight="semibold">
                  Add as rotation key
                </Text>
                <Text variant="small" color="muted">
                  Gives this device management access.
                </Text>
              </View>
              <Switch
                value={asRotation}
                onValueChange={setAsRotation}
                disabled={currentlyApproving}
                accessibilityLabel="Add as rotation key"
              />
            </View>
          </>
        ) : null}
      </Sheet.Content>
    </Sheet>
  );
}

function exit() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(Routes.tabs.settings.index);
  }
}
