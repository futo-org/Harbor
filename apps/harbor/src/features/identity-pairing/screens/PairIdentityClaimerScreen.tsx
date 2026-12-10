import { FetchMode, type v2 } from '@polycentric/react-native-sdk';
import { router, useLocalSearchParams } from 'expo-router';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AVATAR_SIZE_MAP } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Block } from '@/src/common/components/skeletons/Block';
import { useShimmerOpacity } from '@/src/common/components/skeletons/useShimmerOpacity';
import { PAIRING_CODE_PARAM, Routes } from '@/src/common/constants/routes';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { publicKeyToString } from '@/src/common/lib/polycentric-hooks/helpers';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { EmojiFingerprint } from '@/src/features/identity-pairing/components/EmojiFingerprint';
import { PairIdentityCamera } from '@/src/features/identity-pairing/components/PairIdentityCamera';
import { usePairIdentityClaimer } from '@/src/features/identity-pairing/hooks/usePairIdentityClaimer';
import { extractPairingInfo } from '@/src/features/identity-pairing/pairingCode';
import { useOnboardingLinks } from '@/src/features/onboarding/hooks/useOnboardingLinks';
import { useRedirectWhenLoggedInAs } from '@/src/features/onboarding/hooks/useRedirectWhenLoggedInAs';
import { TermsAgreement } from '@/src/features/onboarding/TermsAgreement';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { Username } from '@/src/features/profile/Username';

export default function PairIdentityClaimerScreen() {
  const { theme } = useTheme();
  const { client } = usePolycentric();
  const { to } = useOnboardingLinks();
  const code = useLocalSearchParams()[PAIRING_CODE_PARAM];

  // Error state is managed by `usePairIdentityClaimer()`, so we use `null`
  // to mean that the pairing link was invalid and couldn't be parsed and
  // `undefined` to mean that we just don't have one.
  const pairingInfo = useMemo(() => {
    if (code === undefined) return undefined;
    if (typeof code !== 'string') return null; // repeated `code` param
    return extractPairingInfo(code) ?? null;
  }, [code]);

  const onCodeScanned = useCallback((scanned: string) => {
    router.setParams({ [PAIRING_CODE_PARAM]: scanned });
  }, []);

  const { error, approved, stage, issuerIdentity, pendingLogin, join } =
    usePairIdentityClaimer(pairingInfo);

  // Bail before joining if this device already has a login for the identity
  useRedirectWhenLoggedInAs(issuerIdentity);

  // Handle pairing completion
  useEffect(() => {
    if (!approved || !pendingLogin) return;
    void (async () => {
      try {
        await client.loginAs(pendingLogin.actor);
        router.replace(to('/login/pair/success'));
      } catch (e) {
        console.error('Login failed:', e);
      }
    })();
  }, [approved, pendingLogin, client, to]);

  const myPublicKey = pendingLogin?.publicKey;

  let body: ReactNode;
  if (stage === 'unstarted' && pairingInfo !== undefined) {
    // This case only happens when we've parsed the pairing link but the hook
    // is behind.
    // We'll just render a blank page and it'll heal next render.
    body = null;
  } else if (stage === 'unstarted') {
    body = (
      <>
        <View style={Atoms.gap_xs}>
          <Text variant="subtitle">Pair Identity</Text>
        </View>
        <PairIdentityCamera onCodeScanned={onCodeScanned} />
      </>
    );
  } else if (stage === 'error') {
    body = (
      <>
        <Text variant="title">Error</Text>
        <Text variant="body" color="danger">
          {error}
        </Text>
        <Button
          title="Go Back"
          variant="secondary"
          fullWidth
          onPress={() => {
            router.replace(to(Routes.onboarding.pair));
          }}
        />
      </>
    );
  } else if (stage === 'confirming') {
    body = <ConfirmationBody issuer={issuerIdentity} onConfirm={join} />;
  } else {
    body = (
      <View
        style={[
          Atoms.flex_1,
          Atoms.items_center,
          Atoms.justify_center,
          Atoms.gap_xl,
        ]}
      >
        {approved ? (
          <ApprovalLoadingBody />
        ) : (
          <>
            <PairingEmojiCard publicKey={myPublicKey} />
            <Text style={{ textAlign: 'center' }}>Check your other device</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View
      style={[
        Atoms.flex_1,
        theme.atoms.box.primary.bg,
        ...(stage === 'unstarted' || stage === 'error'
          ? [Atoms.flex_col, Atoms.gap_lg]
          : []),
      ]}
    >
      {body}
    </View>
  );
}

function PairingEmojiCard({
  publicKey,
}: {
  publicKey: v2.PublicKey | undefined;
}) {
  const { theme } = useTheme();

  const pubKeyStr = publicKey ? publicKeyToString(publicKey) : undefined;

  return (
    <View
      style={[
        Atoms.w_full,
        Atoms.items_center,
        Atoms.gap_md,
        Atoms.p_lg,
        Atoms.rounded_lg,
        { maxWidth: 350 },
        theme.atoms.box.secondary.bg,
      ]}
    >
      <Text variant="subtitle" style={{ textAlign: 'center' }}>
        Your matching code emojis
      </Text>

      <EmojiFingerprint publicKey={pubKeyStr} />

      <Text
        variant="small"
        color="muted"
        selectable
        monospace
        style={[
          { textAlign: 'center' },
          // The pubkey string is a long string with no whitespace
          isWeb && { wordBreak: 'break-all' },
        ]}
      >
        {pubKeyStr}
      </Text>

      <View style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_sm]}>
        <ActivityIndicator size="small" />
        <Text variant="small" color="muted" style={Atoms.flex_shrink_1}>
          Waiting for approval from other device
        </Text>
      </View>
    </View>
  );
}

function ConfirmationBody({
  issuer,
  onConfirm,
}: {
  issuer: string | undefined;
  onConfirm: () => void;
}) {
  const { landing } = useOnboardingLinks();
  // Child components also use the profile information we fetch.
  const profile = useProfile(issuer, { fetchMode: FetchMode.Default });
  const showSkeleton = !issuer || profile.isLoading;

  // Disable the pair button at first
  const [blockPair, setBlockPair] = useState(true);
  useEffect(() => {
    const timeout = setTimeout(() => setBlockPair(false), 1000);
    return () => clearTimeout(timeout);
  }, []);

  const allowPair = !blockPair && !!issuer;

  const onCancel = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(landing);
    }
  };

  return (
    <View style={[Atoms.flex_1, Atoms.items_center, Atoms.justify_center]}>
      <View
        style={[
          Atoms.w_full,
          Atoms.items_center,
          Atoms.gap_xl,
          { maxWidth: 350 },
        ]}
      >
        <Text variant="title">Is this you?</Text>
        {showSkeleton ? (
          <IssuerProfileSkeleton />
        ) : (
          <IssuerProfile identityKey={issuer} />
        )}
        <View style={[Atoms.w_full, Atoms.flex_row, Atoms.gap_md]}>
          <View style={Atoms.flex_1}>
            <Button
              title="Cancel"
              variant="tertiary"
              fullWidth
              onPress={onCancel}
            />
          </View>
          <View style={Atoms.flex_1}>
            <Button
              title="Continue"
              variant="primary"
              fullWidth
              disabled={!allowPair}
              onPress={onConfirm}
            />
          </View>
        </View>
        {/* A pairing link lands here without passing the login screen. */}
        <TermsAgreement action="Continue" />
      </View>
    </View>
  );
}

function IssuerProfile({ identityKey }: { identityKey: string }) {
  return (
    <View style={[Atoms.w_full, Atoms.items_center, Atoms.gap_sm]}>
      <ProfileAvatar identityKey={identityKey} size="xl" />
      <Username
        identity={identityKey}
        variant="subtitle"
        fontWeight="semibold"
        style={{ textAlign: 'center' }}
      />
      <Text
        color="muted"
        selectable
        monospace
        style={[
          { textAlign: 'center' },
          // The identity key is a long string with no whitespace
          isWeb && { wordBreak: 'break-all' },
        ]}
      >
        {identityKey}
      </Text>
    </View>
  );
}

/** Keep in sync with `IssuerProfile`. */
function IssuerProfileSkeleton() {
  const shimmer = useShimmerOpacity();
  return (
    <Animated.View
      style={[Atoms.w_full, Atoms.items_center, Atoms.gap_sm, shimmer]}
    >
      <Block width={AVATAR_SIZE_MAP.xl} height={AVATAR_SIZE_MAP.xl} />
      <Block width={140} />
      <Block width="100%" height={10} />
      <Block width="40%" height={10} />
    </Animated.View>
  );
}

function ApprovalLoadingBody() {
  return (
    <>
      <Text variant="title" style={{ fontSize: 64, lineHeight: 72 }}>
        ✓
      </Text>
      <View style={[Atoms.items_center, Atoms.gap_xs]}>
        <Text variant="title">Approved!</Text>
        <Text variant="body" color="muted" style={{ textAlign: 'center' }}>
          Completing setup...
        </Text>
      </View>
    </>
  );
}
