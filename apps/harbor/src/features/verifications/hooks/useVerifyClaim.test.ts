// `@polycentric/react-native-sdk`'s barrel pulls in native uniffi init at import
// time, which can't run under jest — expose just what the hooks need.
jest.mock('@polycentric/react-native-sdk', () => ({
  v2: jest.requireActual('../../../../../../packages/js/js-sdk/src/proto/v2'),
  COLLECTION: { VERIFICATIONS: 8 },
  SyncStrategy: { PARTIAL_PUSH: 'partial-push' },
}));

const mockClient = {};
const mockActor = {
  identity: 'me',
  client: mockClient,
  createEvent: jest.fn(
    async (_args: { collection: number; content: v2.Content }) => ({}),
  ),
  sync: jest.fn(async () => undefined),
};

jest.mock('@/src/common/lib/polycentric-hooks/context', () => ({
  usePolycentric: () => ({
    client: mockClient,
    actor: mockActor,
    requireActor: () => mockActor,
  }),
}));
jest.mock('@/src/common/lib/polycentric-hooks/helpers', () => ({
  hexToBytes: (hex: string) => Uint8Array.from(Buffer.from(hex, 'hex')),
}));

jest.mock('@/src/common/query/hooks/useQuery', () => ({
  invalidateQuery: jest.fn(),
}));

// The toast barrel pulls in Toaster, whose @rn-primitives/portal dependency
// ships untranspiled JSX that jest can't parse.
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('@/src/common/components/toast/useToast', () => ({
  useToast: () => mockToast,
}));

import { v2 } from '@polycentric/react-native-sdk';
import * as React from 'react';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import useVerifyClaim from './useVerifyClaim';

// A claim event key as it appears in `DecodedClaim.id`.
const CLAIM_KEY = v2.EventKey.create({
  identity: 'them',
  collection: 8,
  sequence: 3n,
});
const CLAIM_ID = Buffer.from(v2.EventKey.toBinary(CLAIM_KEY)).toString('hex');

type HookResult = ReturnType<typeof useVerifyClaim>;

function renderHook(): { current: HookResult } {
  const result: { current: HookResult } = { current: null as never };
  function Probe() {
    result.current = useVerifyClaim();
    return null;
  }
  act(() => {
    TestRenderer.create(React.createElement(Probe));
  });
  return result;
}

async function verify() {
  const hook = renderHook();
  await act(async () => {
    await hook.current.verify({ claimId: CLAIM_ID });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useVerifyClaim', () => {
  it('publishes a verify referencing the claim', async () => {
    await verify();

    expect(mockActor.createEvent).toHaveBeenCalledTimes(1);
    const { collection, content } = mockActor.createEvent.mock.calls[0][0];
    expect(collection).toBe(8);
    if (content.contentBody.oneofKind !== 'verificationVerify') {
      throw new Error('expected a verificationVerify');
    }
    const verifyBody = content.contentBody.verificationVerify;
    expect(verifyBody.claimEventKey?.sequence).toBe(3n);
    expect(verifyBody.claimEventKey?.identity).toBe('them');

    expect(mockActor.sync).toHaveBeenCalledWith('partial-push');
    expect(mockToast.success).toHaveBeenCalled();
  });

  it('refreshes the verifiers list and the verification inbox', async () => {
    await verify();

    expect(invalidateQuery).toHaveBeenCalledWith(mockClient, [
      'verification-verifies',
      CLAIM_ID,
    ]);
    expect(invalidateQuery).toHaveBeenCalledWith(mockClient, [
      'targeted-verification-claims',
      'me',
    ]);
  });

  it('still resolves when the push to servers fails', async () => {
    mockActor.sync.mockRejectedValueOnce(new Error('offline'));
    // Suppress the console warning that we expect from cluttering the output
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(verify()).resolves.toBeUndefined();
    expect(mockActor.createEvent).toHaveBeenCalledTimes(1);
    expect(invalidateQuery).toHaveBeenCalled();

    warn.mockRestore();
  });
});
