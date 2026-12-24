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
    const pushBlob = (blob?: Proto.Blob) => {
      if (blob) out.push(blob);
    };
    const pushImageSet = (set?: Proto.ImageSet) => {
      for (const image of set?.images ?? []) pushBlob(image.blob);
    };
    const pushVideo = (video?: Proto.Video) => {
      if (!video) return;
      pushBlob(video.blob);
      pushImageSet(video.thumbnails);
    };

    const body = content.contentBody;
    if (body.oneofKind === 'post') {
      // We still want to collect blobs from the deprecated images field
      for (const set of body.post.images) pushImageSet(set);
      for (const link of body.post.links) pushImageSet(link.thumbnails);
      for (const { media } of body.post.media) {
        switch (media.oneofKind) {
          case 'imageSet':
            pushImageSet(media.imageSet);
            break;
          case 'videoSet':
            for (const video of media.videoSet.videos) pushVideo(video);
            break;
          case 'animatedImageSet':
            for (const animated of media.animatedImageSet.images) {
              pushBlob(animated.image?.blob);
              pushVideo(animated.transcoded);
            }
            break;
        }
      }
    } else if (body.oneofKind === 'profileUpdate') {
      pushImageSet(body.profileUpdate.avatar);
      pushImageSet(body.profileUpdate.banner);
    }
    return out;
  }
}
