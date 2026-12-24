import {
  COLLECTION,
  type CreateEventArgs,
  type PolycentricActor,
  type PolycentricClient,
  v2,
} from '@polycentric/react-native-sdk';
import {
  encodeImageVariants,
  type ImageVariant,
} from '@/src/common/lib/images/processAndUploadImage';

const BANNER_VARIANT_SIZES = [640, 1280, 2048];

type UpdateProfileInput = {
  name: string;
  description: string;
  /** New avatar to upload; when absent, `avatar` is republished as-is. */
  avatarUri?: string | null;
  /** New banner to upload; when absent, `banner` is republished as-is. */
  bannerUri?: string | null;
  /** Existing image sets to carry forward — a ProfileUpdate is a full
   *  snapshot and readers only use the newest one. */
  avatar?: v2.ImageSet | null;
  banner?: v2.ImageSet | null;
  alias?: string | null;
};

/** Assemble the full profile update in-memory but don't persist it. */
export async function draftProfileUpdate(
  client: PolycentricClient,
  {
    name,
    description,
    avatarUri,
    bannerUri,
    avatar,
    banner,
    alias,
  }: UpdateProfileInput,
): Promise<CreateEventArgs> {
  const [newAvatarVariants, newBannerVariants] = await Promise.all([
    avatarUri ? encodeImageVariants(avatarUri) : [],
    bannerUri
      ? encodeImageVariants(bannerUri, {
          mode: 'fit',
          sizes: BANNER_VARIANT_SIZES,
        })
      : [],
  ]);

  const trimmedAlias = alias?.trim();

  const content = client.contentManager.build({
    oneofKind: 'profileUpdate',
    profileUpdate: {
      name,
      description: description ? description : undefined,
      avatar: avatarUri ? toImageSet(newAvatarVariants) : (avatar ?? undefined),
      banner: bannerUri ? toImageSet(newBannerVariants) : (banner ?? undefined),
      alias: trimmedAlias ? trimmedAlias : undefined,
    },
  });

  // Types are already compatible
  const blobs = [...newAvatarVariants, ...newBannerVariants];

  return { collection: COLLECTION.PROFILE, content, blobs };
}

/** Update the active identity's profile locally. */
export async function updateProfile(
  actor: PolycentricActor,
  input: UpdateProfileInput,
): Promise<void> {
  const args = await draftProfileUpdate(actor.client, input);
  await actor.createEvent(args);
}

function toImageSet(variants: ImageVariant[]): v2.ImageSet {
  return v2.ImageSet.create({ images: variants.map(({ meta }) => meta) });
}
