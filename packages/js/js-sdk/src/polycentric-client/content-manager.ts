import { sha256 } from '@noble/hashes/sha2.js';
import * as Proto from '../proto/v2';
import type { PolycentricActor } from './polycentric-actor';
import type { PolycentricClient } from './polycentric-client';

export class ContentManager {
  constructor(private readonly client: PolycentricClient) {}

  /**
   * Helper function to build content
   */
  build(contentBody: Proto.Content['contentBody']): Proto.Content {
    return Proto.Content.create({ contentBody });
  }

  /**
   * Builds ContentDigest from serialized content
   */
  buildDigest(contentBytes: Uint8Array) {
    return Proto.ContentDigest.create({
      type: Proto.ContentDigestType.SHA256,
      value: sha256(contentBytes),
    });
  }

  /**
   * Download any blobs in the array that we don't have locally from the
   * actor's servers.
   * This is used so that blobs of an identity will eventually
   * persist on other devices in that identity.
   */
  async pullBlobs(actor: PolycentricActor, blobs: Proto.Blob[]): Promise<void> {
    const { identity, servers } = actor;
    const digests = blobs.map((b) => b.digest).filter((d) => !!d);

    if (digests.length === 0) return;

    await Promise.allSettled(
      digests.map(async (digest) => {
        try {
          if (await this.client.fileStore.has(identity, digest)) return;
          const bytes = await this.client.fetchBlobBytes(servers, digest);
          if (!bytes) return;
          await this.client.fileStore.put(identity, digest, bytes);
        } catch (err) {
          console.warn('pullBlobs failed:', err);
        }
      }),
    );
  }

  /**
   * Collect all blobs referenced in a post or profile update
   */
  static collectBlobs(content: Proto.Content): Proto.Blob[] {
    const out: Proto.Blob[] = [];
    const body = content.contentBody;
    if (body.oneofKind === 'post') {
      for (const media of body.post.media) {
        for (const image of media.images) {
          if (image.blob) out.push(image.blob);
        }
        for (const video of media.videos) {
          if (video.blob) out.push(video.blob);
        }
        for (const image of media.animatedImages) {
          if (image.blob) out.push(image.blob);
        }
      }
    } else if (body.oneofKind === 'profileUpdate') {
      const pushSet = (set?: Proto.ImageSet) => {
        if (!set) return;
        for (const img of set.images) {
          if (img.blob) out.push(img.blob);
        }
      };
      pushSet(body.profileUpdate.avatar);
      pushSet(body.profileUpdate.banner);
    }
    return out;
  }
}
