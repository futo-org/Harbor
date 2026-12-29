import type { ClaimVerificationStatus, ClaimWithStatus } from './claim-status';

/** True when `identity` has verified the claim. */
export function isVerifiedBy(
  status: ClaimVerificationStatus | undefined,
  identity: string,
): boolean {
  return (
    status?.verifiers.some(
      (verifier) => verifier.identity === identity && verifier.verified,
    ) ?? false
  );
}

/** Claims `identity` has yet to verify first; each group keeps its order. */
export function unverifiedFirst(
  claims: ClaimWithStatus[],
  identity: string,
): ClaimWithStatus[] {
  const isVerified = (claim: ClaimWithStatus) =>
    isVerifiedBy(claim.status, identity);

  return [
    ...claims.filter((claim) => !isVerified(claim)),
    ...claims.filter(isVerified),
  ];
}
