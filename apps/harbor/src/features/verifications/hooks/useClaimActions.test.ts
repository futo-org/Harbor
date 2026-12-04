// The barrel pulls in native uniffi init at import time — expose just what
// the hook needs.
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
    async (_args: { collection: number; content: V2.Content }) => ({}),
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
  hexToBytes: (hex: string) => Buffer.from(hex, 'hex'),
}));

jest.mock('@/src/common/query/hooks/useQuery', () => ({
  invalidateQuery: jest.fn(),
}));

const mockRouter = { canGoBack: jest.fn(() => true), back: jest.fn() };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));

import type { v2 as V2 } from '@polycentric/react-native-sdk';
import * as React from 'react';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import useClaimActions, { deleteClaim } from './useClaimActions';
import type { DecodedClaim } from './useClaimById';

const { v2 } = jest.requireMock('@polycentric/react-native-sdk') as {
  v2: typeof V2;
};

// A real claim id: the hex-encoded EventKey the hook decodes.
const CLAIM_KEY = v2.EventKey.create({
  collection: 8,
  identity: 'me',
  signedBy: v2.PublicKey.create({ key: new Uint8Array([1, 2, 3]) }),
  sequence: 7n,
});
const CLAIM_ID = Buffer.from(v2.EventKey.toBinary(CLAIM_KEY)).toString('hex');

const CLAIM: DecodedClaim = {
  id: CLAIM_ID,
  schemaName: 'Freeform',
  fields: [],
  images: [],
  identity: 'me',
  keyFingerprint: 'fp',
  sequence: 7n,
  createdAt: 0n,
};

function renderHook(): { current: ReturnType<typeof useClaimActions> } {
  const result = { current: null as never };
  function Probe() {
    result.current = useClaimActions(CLAIM) as never;
    return null;
  }
  act(() => {
    TestRenderer.create(React.createElement(Probe));
  });
  return result;
}

/** The Content created by the first createEvent call, which must be a verification. */
function createdContent(): V2.Content {
  const { collection, content } = mockActor.createEvent.mock.calls[0][0];
  expect(collection).toBe(8);
  return content;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('deleteClaim', () => {
  it('creates a Delete event referencing the claim and pushes it', async () => {
    await deleteClaim(mockActor as never, CLAIM_ID);

    const content = createdContent();
    if (content.contentBody.oneofKind !== 'delete') {
      throw new Error('expected a delete');
    }
    expect(content.contentBody.delete.eventKey).toMatchObject({
      identity: 'me',
      sequence: 7n,
    });
    expect(mockActor.sync).toHaveBeenCalledWith('partial-push');
  });

  it('does not throw when the push fails', async () => {
    mockActor.sync.mockRejectedValueOnce(new Error('offline'));
    // Suppress the console warning that we expect from cluttering the output
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      deleteClaim(mockActor as never, CLAIM_ID),
    ).resolves.toBeUndefined();
    expect(mockActor.createEvent).toHaveBeenCalled();

    warn.mockRestore();
  });
});

describe('useClaimActions', () => {
  it('deletes, refreshes the list, and leaves the screen', async () => {
    const hook = renderHook();
    await act(() => hook.current.deleteAsync());

    expect(createdContent().contentBody.oneofKind).toBe('delete');
    expect(invalidateQuery).toHaveBeenCalledWith(mockClient, [
      'claims-list',
      'me',
    ]);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('stays put when there is nowhere to go back to', async () => {
    mockRouter.canGoBack.mockReturnValue(false);

    const hook = renderHook();
    await act(() => hook.current.deleteAsync());

    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
