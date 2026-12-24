// Shown on docs/content/developer/examples.md under "Publishing content".
// biome-ignore-all assist/source/organizeImports: the #region markers split the imports between snippets

import type { PolycentricActor } from '@polycentric/js-sdk';
// #region post
import { COLLECTION, v2 } from '@polycentric/js-sdk';

// #endregion post
// #region image
import { readFile } from 'node:fs/promises';

// #endregion image

export async function post(actor: PolycentricActor) {
  // #region post
  const content = actor.client.contentManager.build({
    oneofKind: 'post',
    post: v2.Post.create({ text: 'Hello, Polycentric!' }),
  });
  const { eventKey } = await actor.createEvent({
    collection: COLLECTION.FEED,
    content,
  });
  await actor.sync();
  // #endregion post
  return eventKey;
}

export async function setProfile(actor: PolycentricActor) {
  // #region profile
  const content = actor.client.contentManager.build({
    oneofKind: 'profileUpdate',
    profileUpdate: { name: 'Ada', description: 'Writing about engines.' },
  });
  await actor.createEvent({ collection: COLLECTION.PROFILE, content });
  await actor.sync();
  // #endregion profile
}

export async function followAndReact(
  actor: PolycentricActor,
  otherIdentityKey: string,
  postKey: v2.EventKey,
) {
  // #region follow-react
  await actor.createEvent({
    collection: COLLECTION.GRAPH,
    content: actor.client.contentManager.build({
      oneofKind: 'follow',
      follow: { identity: otherIdentityKey },
    }),
  });

  await actor.createEvent({
    collection: COLLECTION.INTERACTIONS,
    content: actor.client.contentManager.build({
      oneofKind: 'reaction',
      reaction: { eventKey: postKey, emoji: '👍', positive: true },
    }),
  });

  await actor.sync();
  // #endregion follow-react
}

export async function reply(actor: PolycentricActor, postKey: v2.EventKey) {
  // #region reply
  const content = actor.client.contentManager.build({
    oneofKind: 'post',
    post: v2.Post.create({
      text: 'Agreed.',
      reply: { parent: postKey, root: postKey },
    }),
  });
  await actor.createEvent({ collection: COLLECTION.FEED, content });
  await actor.sync();
  // #endregion reply
}

export async function postImage(actor: PolycentricActor) {
  // #region image
  const bytes = new Uint8Array(await readFile('./photo.jpg'));
  const blob = await actor.commitBlob(bytes, 'image/jpeg');
  await actor.uploadBlob(blob, bytes);

  const content = actor.client.contentManager.build({
    oneofKind: 'post',
    post: v2.Post.create({
      text: 'Look at this',
      images: [{ images: [{ blob, width: 1024, height: 768 }] }],
    }),
  });
  await actor.createEvent({ collection: COLLECTION.FEED, content });
  await actor.sync();
  // #endregion image
}
