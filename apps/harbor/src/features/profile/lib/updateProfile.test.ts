// Avoid the native barrel; updateProfile only needs COLLECTION and
// v2.ImageSet at runtime. The image helper is mocked so no encoding runs.
jest.mock('@polycentric/react-native-sdk', () => ({
  COLLECTION: { PROFILE: 3 },
  v2: { ImageSet: { create: (x: unknown) => x } },
}));
jest.mock('@/src/common/lib/images/processAndUploadImage', () => ({
  encodeImageVariants: jest.fn(),
}));

import { updateProfile } from './updateProfile';

type BuildArg = {
  oneofKind: 'profileUpdate';
  profileUpdate: {
    name: string;
    description: string;
    alias?: string;
    avatar?: unknown;
    banner?: unknown;
  };
};

function makeActor() {
  const build = jest.fn((content: BuildArg) => content);
  const actor = {
    client: { contentManager: { build } },
    createEvent: jest.fn(
      async (_args: {
        collection: number;
        content: BuildArg;
        blobs?: unknown[];
      }) => ({}),
    ),
    sync: jest.fn(async () => {}),
  };
  // The built ProfileUpdate passed to contentManager.build.
  const builtProfile = () => build.mock.calls[0][0].profileUpdate;
  return { actor, builtProfile };
}

describe('updateProfile', () => {
  it('writes a non-blank alias into the profile update', async () => {
    const { actor, builtProfile } = makeActor();
    await updateProfile(actor as never, {
      name: 'A',
      description: '',
      alias: 'user@domain.com',
    });
    expect(builtProfile().alias).toBe('user@domain.com');
  });

  it('trims surrounding whitespace from the alias', async () => {
    const { actor, builtProfile } = makeActor();
    await updateProfile(actor as never, {
      name: 'A',
      description: '',
      alias: '  user@domain.com  ',
    });
    expect(builtProfile().alias).toBe('user@domain.com');
  });

  it('omits a whitespace-only alias (stored as undefined, not "")', async () => {
    const { actor, builtProfile } = makeActor();
    await updateProfile(actor as never, {
      name: 'A',
      description: '',
      alias: '   ',
    });
    expect(builtProfile().alias).toBeUndefined();
  });

  it('omits the alias when none is provided', async () => {
    const { actor, builtProfile } = makeActor();
    await updateProfile(actor as never, { name: 'A', description: '' });
    expect(builtProfile().alias).toBeUndefined();
  });

  it('carries the existing avatar and banner forward when no new image is picked', async () => {
    const { actor, builtProfile } = makeActor();
    const avatar = { variants: [{ width: 1 }] };
    const banner = { variants: [{ width: 2 }] };
    await updateProfile(actor as never, {
      name: 'A',
      description: 'new bio',
      avatar: avatar as never,
      banner: banner as never,
    });
    expect(builtProfile().avatar).toBe(avatar);
    expect(builtProfile().banner).toBe(banner);
  });

  it('persists a newly picked avatar instead of the existing one', async () => {
    const { encodeImageVariants } = jest.requireMock(
      '@/src/common/lib/images/processAndUploadImage',
    );
    const variants = [
      { meta: { width: 3 }, digest: 'd1', bytes: new Uint8Array([1]) },
      { meta: { width: 4 }, digest: 'd2', bytes: new Uint8Array([2]) },
    ];
    encodeImageVariants.mockResolvedValueOnce(variants);
    const { actor, builtProfile } = makeActor();
    await updateProfile(actor as never, {
      name: 'A',
      description: '',
      avatarUri: 'file://new.png',
      avatar: { variants: [{ width: 1 }] } as never,
    });
    expect(builtProfile().avatar).toEqual({
      images: variants.map((v) => v.meta),
    });
    expect(actor.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        blobs: [
          expect.objectContaining({ digest: 'd1', bytes: variants[0].bytes }),
          expect.objectContaining({ digest: 'd2', bytes: variants[1].bytes }),
        ],
      }),
    );
  });

  it('creates a profile event without syncing', async () => {
    const { actor } = makeActor();
    await updateProfile(actor as never, {
      name: 'A',
      description: '',
      alias: 'user@domain.com',
    });
    expect(actor.createEvent).toHaveBeenCalledTimes(1);
    // We expect the content to be returned and blobs to be empty or omitted
    const { blobs, ...args } = actor.createEvent.mock.calls[0][0];
    expect(blobs ?? []).toEqual([]);
    expect(args).toEqual({
      collection: 3,
      content: actor.client.contentManager.build.mock.results[0].value,
    });
    expect(actor.sync).not.toHaveBeenCalled();
  });
});
