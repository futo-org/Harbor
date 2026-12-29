import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ImageGrid } from '@/src/common/components/composites/ImageGrid';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { TOPBAR_HEIGHT } from '@/src/common/components/metrics';
import { PullRefreshControl } from '@/src/common/components/PullRefreshControl';
import { Text } from '@/src/common/components/primitives/Text';
import { ScrollView } from '@/src/common/components/ScrollView';
import { useHead } from '@/src/common/lib/head/useHead';
import { Atoms } from '@/src/common/theme/tokens';
import { isIOS, isWeb } from '@/src/common/util/platform';
import { useLabelModeration } from '@/src/features/moderation/hooks/useLabelModeration';
import { LabelPill } from '@/src/features/moderation/LabelPill';
import { LabelWarnOverlay } from '@/src/features/moderation/LabelWarnOverlay';
import { useVerificationHead } from '@/src/features/verifications/head/useVerificationHead';
import { type ClaimField, useClaimById } from '../hooks/useClaimById';
import { useClaimVerifiers } from '../hooks/useClaimVerifiers';
import { ATTENDANCE_SCHEMA_NAME } from '../utils/attendance';
import { CLAIM_TYPES } from '../utils/forms';
import { getPlatformFromClaim } from '../utils/platforms';
import { resolveClaimTitle } from '../utils/render';
import { ClaimAttendanceEvent } from './ClaimAttendanceEvent';
import { ClaimAuthorLine } from './ClaimAuthorLine';
import { openClaimImage } from './ClaimImageViewerScreen';
import { ClaimMenu } from './ClaimMenu';
import { ClaimVerifiersList } from './ClaimVerifiersList';
import { ClaimVerifyActions } from './ClaimVerifyActions';
import { ClaimTypeChip } from './toolbar/ClaimTypeChip';
import { StatusChip } from './toolbar/StatusChip';

export default function ViewClaimScreen() {
  const insets = useSafeAreaInsets();
  const {
    identityId,
    keyFingerprint,
    sequence = '',
    requestVerification,
  } = useLocalSearchParams<{
    identityId: string;
    keyFingerprint: string;
    sequence: string;
    // Set when arriving from the create flow to open the sheet immediately.
    requestVerification?: string;
  }>();

  const {
    claim,
    isLoading,
    isRefreshing: claimRefreshing,
    refresh: refreshClaim,
  } = useClaimById(
    identityId,
    keyFingerprint,
    sequence ? BigInt(sequence) : undefined,
  );

  const {
    verifiers,
    verifiedCount,
    totalCount,
    isRefreshing: verifiersRefreshing,
    refresh: refreshVerifiers,
  } = useClaimVerifiers(claim?.id, claim?.schemaName);

  useHead(useVerificationHead(claim, verifiedCount, isLoading));

  const { hasWarnContent, warnLabels } = useLabelModeration(claim?.labels);
  const [warnDismissed, setWarnDismissed] = useState(false);
  const handleWarnDismiss = useCallback(() => setWarnDismissed(true), []);
  const handleWarnRestore = useCallback(() => setWarnDismissed(false), []);
  const isHidden = hasWarnContent && !warnDismissed;

  const claimType = CLAIM_TYPES.find((t) => t.name === claim?.schemaName);
  // Platform claims chip as their platform (brand logo + name).
  const platform = claim
    ? getPlatformFromClaim(claim.schemaName, claim.fields)
    : undefined;

  const { title, bodyFields } = useMemo<{
    title: string;
    bodyFields: ClaimField[];
  }>(
    () =>
      claim
        ? resolveClaimTitle(claim.schemaName, claim.fields)
        : { title: '', bodyFields: [] },
    [claim],
  );

  const openImage = useCallback(
    (index: number) => claim && openClaimImage(claim, index),
    [claim],
  );

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <ScrollView
          HeaderComponent={
            <Topbar
              title="Claim"
              right={claim ? <ClaimMenu claim={claim} /> : undefined}
            />
          }
          style={Atoms.flex_1}
          showsVerticalScrollIndicator={false}
          refreshControl={
            isWeb ? undefined : (
              <PullRefreshControl
                refreshing={claimRefreshing || verifiersRefreshing}
                onRefresh={() => {
                  refreshClaim();
                  refreshVerifiers();
                }}
              />
            )
          }
          contentContainerStyle={[
            Atoms.flex_grow_1,
            // iOS's sliding header overhangs the scroll view by the topbar
            // height; pad it back so the last rows clear the pinned actions.
            { paddingBottom: isIOS ? TOPBAR_HEIGHT : 0 },
          ]}
        >
          <View style={[Atoms.p_lg, Atoms.gap_lg, Atoms.flex_grow_1]}>
            {isLoading && !claim && (
              <View style={[Atoms.items_center, Atoms.mt_lg]}>
                <ActivityIndicator />
              </View>
            )}

            {!isLoading && !claim && (
              <Text variant="body">Invalid claim reference</Text>
            )}

            {claim && (
              <>
                <ClaimAuthorLine
                  identity={claim.identity}
                  createdAt={claim.createdAt}
                  avatarSize="md"
                />

                {isHidden ? (
                  <LabelWarnOverlay
                    labels={warnLabels}
                    authorIdentity={claim.identity}
                    onDismiss={handleWarnDismiss}
                  />
                ) : (
                  <>
                    <View
                      style={[
                        Atoms.flex_row,
                        Atoms.align_center,
                        Atoms.gap_md,
                        Atoms.justify_between,
                        Atoms.flex_wrap,
                      ]}
                    >
                      <Text variant="body" style={Atoms.flex_shrink_1}>
                        {title}
                      </Text>
                    </View>
                    {claim.labels && claim.labels.length > 0 ? (
                      <LabelPill
                        labels={claim.labels}
                        action={hasWarnContent ? 'Hide' : undefined}
                        onPress={handleWarnRestore}
                      />
                    ) : null}
                  </>
                )}
                <View
                  style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_sm]}
                >
                  {/* A custom schema's name is claim text, hidden with the rest. */}
                  {isHidden ? null : (
                    <ClaimTypeChip
                      name={platform?.name ?? claim.schemaName}
                      icon={claimType?.icon ?? 'verify'}
                      logo={platform?.logo}
                      tint={platform?.tint ?? claimType?.tint}
                    />
                  )}
                  {/* Verified status */}
                  <StatusChip
                    verifiedCount={verifiedCount}
                    totalCount={totalCount}
                  />
                </View>

                {isHidden ? null : (
                  <View style={Atoms.gap_lg}>
                    {claim.schemaName === ATTENDANCE_SCHEMA_NAME ? (
                      <ClaimAttendanceEvent fields={claim.fields} />
                    ) : null}

                    {bodyFields.map((field) => {
                      const value = field.value.trim();
                      // URL values (e.g. a Platform claim's profile URL) open
                      // the linked account.
                      const isLink = /^https?:\/\//i.test(value);
                      return (
                        <View key={field.key} style={Atoms.gap_xs}>
                          <Text
                            variant="small"
                            color="secondary"
                            fontWeight="semibold"
                          >
                            {field.label}
                          </Text>
                          {isLink ? (
                            <Text
                              variant="body"
                              color="accent"
                              onPress={() =>
                                void Linking.openURL(value).catch(() => {})
                              }
                            >
                              {value}
                            </Text>
                          ) : (
                            <Text
                              variant="body"
                              color={value ? 'primary' : 'secondary'}
                            >
                              {value || 'N/A'}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}

                {!isHidden && claim.images.length > 0 && (
                  <ImageGrid images={claim.images} onOpenImage={openImage} />
                )}

                <ClaimVerifiersList claim={claim} verifiers={verifiers} />
              </>
            )}
          </View>
        </ScrollView>

        {/* Pinned under the scroll view, so the actions are always in reach. */}
        <View
          style={[
            { paddingBottom: insets.bottom },
            // Web scrolls the document, so stick to the window
            isWeb && [Atoms.sticky, { bottom: 0 }],
          ]}
        >
          {claim ? (
            <ClaimVerifyActions
              claim={claim}
              verifiers={verifiers}
              requestOnOpen={requestVerification === '1'}
            />
          ) : null}
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}
