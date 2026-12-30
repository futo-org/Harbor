import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import { Button } from '@/src/common/components/primitives/Button';
import { useToast } from '@/src/common/components/toast/useToast';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import type { DecodedClaim } from '../hooks/useClaimById';
import useRequestPlatformVerification from '../hooks/useRequestPlatformVerification';
import useVerifyClaim from '../hooks/useVerifyClaim';
import { RequestVerificationSheet } from '../RequestVerificationSheet';
import type { ClaimVerifier } from '../utils/claim-status';
import { getPlatformFromClaim } from '../utils/platforms';
import { useClaimShareItems } from './ClaimMenu';

/**
 * The claim page action buttons either allow the author to request verification
 * or share the claim; while non-authors can only verify. Renders as a bar meant
 * to sit pinned under the page's scroll view.
 */
export function ClaimVerifyActions({
  claim,
  verifiers,
  requestOnOpen = false,
}: {
  claim: DecodedClaim;
  verifiers: ClaimVerifier[];
  // Open the request-verification sheet immediately (create-flow handoff).
  requestOnOpen?: boolean;
}) {
  const { theme } = useTheme();
  const toast = useToast();
  const { identityKey } = useCurrentIdentity();
  const [sheetOpen, setSheetOpen] = useState(requestOnOpen);

  const { verify, isPending: isVerifyPending } = useVerifyClaim();
  const platformVerification = useRequestPlatformVerification();

  // Only the claim author can request verifications; a viewer asked to
  // verify gets a verify button instead, disabled once they have verified.
  const isAuthor = claim.identity === identityKey;
  const verifyRequest = isAuthor
    ? undefined
    : verifiers.find((v) => v.identity === identityKey);

  // Platform claims can (re-)request verification from the verifier servers.
  const platform = getPlatformFromClaim(claim.schemaName, claim.fields);

  const onPlatformVerify = () => {
    if (!platform) return;
    void platformVerification
      .submit({ platform, claimId: claim.id })
      .then(() => toast.success('Claim verified'))
      .catch((e: unknown) =>
        toast.error(e instanceof Error ? e.message : String(e)),
      );
  };

  // Platform claims only have a preset verifier bot
  const canRequest = isAuthor && !platform;

  let verifyButton: ReactNode = null;
  if (isAuthor && platform) {
    verifyButton = (
      <Button
        title={
          platformVerification.isPending
            ? 'Verifying…'
            : `Verify with ${platform.name}`
        }
        variant="primary"
        disabled={platformVerification.isPending}
        onPress={onPlatformVerify}
        style={Atoms.w_full}
      />
    );
  } else if (canRequest) {
    verifyButton = (
      <Button
        title="Request verification"
        variant="primary"
        onPress={() => setSheetOpen(true)}
        style={Atoms.w_full}
      />
    );
  } else if (verifyRequest) {
    verifyButton = (
      <Button
        title={verifyRequest.verified ? 'Verified' : 'Verify this claim'}
        variant="primary"
        disabled={verifyRequest.verified || isVerifyPending}
        onPress={() => verify({ claimId: claim.id })}
        style={Atoms.w_full}
      />
    );
  }

  const actions = isAuthor ? (
    <>
      <View style={[Atoms.flex_row, Atoms.gap_sm]}>
        <View style={Atoms.flex_1}>{verifyButton}</View>
        <ClaimShareButton claim={claim} />
      </View>

      {canRequest ? (
        <RequestVerificationSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          claimId={claim.id}
        />
      ) : null}
    </>
  ) : (
    verifyButton
  );

  if (!actions) return null;

  return (
    <View
      style={[
        Atoms.px_lg,
        Atoms.py_md,
        Atoms.border_t,
        theme.atoms.box.primary.border,
        theme.atoms.box.primary.bg,
      ]}
    >
      {actions}
    </View>
  );
}

/** Icon button opening the claim's share options. */
function ClaimShareButton({ claim }: { claim: DecodedClaim }) {
  const items = useClaimShareItems(claim);

  return (
    <ActionMenu asChild align="end" side="top" items={items}>
      <Button
        title=""
        icon="share"
        variant="tertiary"
        accessibilityLabel="Share"
      />
    </ActionMenu>
  );
}
