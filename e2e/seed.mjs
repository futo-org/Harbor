#!/usr/bin/env node
// Seeds the named identities the e2e flows search for ("Request verification"
// finds users by profile name on the server). Idempotent: each private key is
// derived from a fixed string, and the identity key is a hash of the identity
// document, so every machine and CI job lands on the same identities;
// nothing is written when the server already has them.
// These are throwaway test users, so the keys being public is fine.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { COLLECTION, KEY_TYPE, v2 } from '@polycentric/js-sdk';
import { createPolycentricNodeClient } from '@polycentric/node-sdk';

// Passed to the flows as -e variables. Avoid English stop words in names: the
// server's full-text search would drop "A" and match both users.
export const SEEDED_USERS = {
  MAESTRO_VERIFIER_A: 'Maestro Verifier Alpha',
  MAESTRO_VERIFIER_B: 'Maestro Verifier Bravo',
  MAESTRO_COUNTERPART: 'Maestro Counterpart',
};

const POSTS_PER_SEEDED_USER = 15;

// The server the app under test talks to.
const SERVER_URL = process.env.E2E_SERVER_URL ?? 'http://localhost:3000';
const STATE_DIR = new URL('.seed/', import.meta.url).pathname;

const sha256 = (data) =>
  new Uint8Array(createHash('sha256').update(data).digest());

// The signup info (login, key pair, genesis event) of a seeded user. The
// identity key only depends on the key pair and the client's servers, so it
// is the same whether or not the identity exists yet.
export async function signupInfoFor(client, name) {
  const keyType = KEY_TYPE.ED25519;
  const privateKey = v2.PrivateKey.create({
    keyType,
    key: sha256(`harbor-e2e:${name}`),
  });
  const publicKey = v2.PublicKey.create({
    keyType,
    key: await client.crypto.derivePublicKey(privateKey.key, keyType),
  });
  return client.loginManager.draftSignup({
    keyType,
    privateKey,
    publicKey,
  });
}

async function ensureUser(client, name) {
  const info = await signupInfoFor(client, name);
  const { identity: identityKey, publicKey } = info.login;
  const { actor } = info;

  // Ask the server rather than local state: a fresh checkout has none, and
  // adopting the identity via loginManager.claim would publish a login
  // event on every run.
  const profiles = await client.listEvents({
    identity: identityKey,
    collection: COLLECTION.PROFILE,
    queryOpts: { servers: client.resolveServersFor(null) },
  });
  if (profiles.length > 0) {
    console.log(`${name}: ${identityKey} (exists)`);
    return;
  }

  // The login is stored before anything else is persisted. A run that failed
  // partway through will already have it.
  const stored = await client.storage.logins.getLoginDetails(
    identityKey,
    publicKey,
  );
  if (!stored) {
    await client.storage.logins.putLogin(
      identityKey,
      info.keyPair,
      'pendingSignup',
    );
  }
  await actor.commitEvent({
    signedEvent: info.genesisEvent,
    content: info.identityContent,
    contentBytes: info.serializedContent.contentBytes,
  });
  await client.loginManager.finishSignup(info.login);
  // Avoid persisting the login since we currently disallow changing the
  // persisted login once it has been set.
  await client.loginAs(actor, false);
  const content = client.contentManager.build({
    oneofKind: 'profileUpdate',
    profileUpdate: { name, description: 'Seeded for e2e tests' },
  });
  await actor.createEvent({ collection: COLLECTION.PROFILE, content });
  // A fresh server (CI's) has no posts, and the Explore flows scroll past a
  // screen of them.
  for (let i = 1; i <= POSTS_PER_SEEDED_USER; i++) {
    const postContent = client.contentManager.build({
      oneofKind: 'post',
      post: v2.Post.create({ text: `Seeded post ${i} by ${name}` }),
    });
    await actor.createEvent({
      collection: COLLECTION.FEED,
      content: postContent,
    });
  }
  await actor.sync();
  console.log(`${name}: ${actor.identity}`);
}

// Returns the client, which act-as.mjs reuses to act as the seeded users.
export async function seed() {
  mkdirSync(`${STATE_DIR}blobs`, { recursive: true });
  const client = await createPolycentricNodeClient({
    databasePath: `${STATE_DIR}seed.db`,
    blobDirectory: `${STATE_DIR}blobs`,
    seedServers: [SERVER_URL],
  });
  for (const name of Object.values(SEEDED_USERS))
    await ensureUser(client, name);
  return client;
}

if (import.meta.main) {
  await seed();
  process.exit(0);
}
