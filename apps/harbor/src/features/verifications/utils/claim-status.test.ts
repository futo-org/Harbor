// Only the pure helpers are under test; skip the SDK's native init.
jest.mock('@polycentric/react-native-sdk', () => ({ v2: {} }));
jest.mock('../hooks/useClaimById', () => ({}));
jest.mock('./platforms', () => ({ PLATFORM_SCHEMA_NAME: 'Platform' }));

import {
  type ClaimWithStatus,
  isVerifiedBy,
  sortUnverifiedFirst,
} from './claim-status';

function claim(id: string, verifiedBy: string[]): ClaimWithStatus {
  const verifiers = ['me', 'carol'].map((identity) => ({
    identity,
    verified: verifiedBy.includes(identity),
  }));

  return {
    id,
    status: {
      verifiers,
      verifiedCount: verifiedBy.length,
      totalCount: verifiers.length,
    },
  } as ClaimWithStatus;
}

describe('isVerifiedBy', () => {
  it('ignores verifies by other identities', () => {
    expect(isVerifiedBy(claim('a', ['carol']).status, 'me')).toBe(false);
    expect(isVerifiedBy(claim('a', ['me']).status, 'me')).toBe(true);
  });

  it('is false without a status', () => {
    expect(isVerifiedBy(undefined, 'me')).toBe(false);
  });
});

describe('sortUnverifiedFirst', () => {
  it('leads with the claims the identity has yet to verify', () => {
    const claims = [
      claim('newest', ['me']),
      claim('newer', ['carol']),
      claim('older', ['me', 'carol']),
      claim('oldest', []),
    ];

    expect(sortUnverifiedFirst(claims, 'me').map((c) => c.id)).toEqual([
      'newer',
      'oldest',
      'newest',
      'older',
    ]);
  });
});
