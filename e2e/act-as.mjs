// Lets a flow act as a seeded user. Maestro's runScript sandbox has no SDK,
// only an http client, so run.mjs serves this in its own process (and it dies
// with it). Each route takes the seeded user's `name` in its JSON body.
import { createServer } from 'node:http';
import { COLLECTION, SyncStrategy, v2 } from '@polycentric/js-sdk';
import { Query, QueryStatus } from '@polycentric/js-wasm/generated';
import { SEEDED_USERS, signupInfoFor } from './seed.mjs';

// The composer returns before its post reaches the server.
const SEARCH_TIMEOUT_MS = 30000;

const ROUTES = {
  '/verify-newest-claim': verifyNewestClaim,
  '/create-post': createPost,
  '/quote-and-repost': quoteAndRepost,
};

// loginManager.claim without its identity republish, which would add an
// identity event every run.
async function actAs(client, name) {
  const { login, keyPair, actor } = await signupInfoFor(client, name);
  const { identity: identityKey, publicKey } = login;
  const stored = await client.storage.logins.getLoginDetails(
    identityKey,
    publicKey,
  );

  if (!stored)
    await client.storage.logins.putLogin(
      identityKey,
      keyPair,
      'liveRotationKey',
    );

  // Hydrates any remote identity events into rs-core.
  await client.listEvents({
    identity: identityKey,
    collection: COLLECTION.IDENTITY,
    queryOpts: { servers: client.resolveServersFor(null) },
  });
  await client.loginAs(actor, false);
  await actor.sync(SyncStrategy.PARTIAL_PULL);

  return actor;
}

// The same observable dance as client.listEvents, for any query.
function fetchQuery(actor, query) {
  return new Promise((resolve, reject) => {
    let data;
    const { client } = actor;
    // A unique key so rs-core asks the server instead of its cache.
    const observable = client.core.fetchQuery(
      ['e2e', String(Date.now())],
      query,
      { servers: client.resolveServersFor(null), authAs: actor.login },
    );
    const subscription = observable.subscribe({
      next: (result) => {
        if (result.data) data = result.data;

        if (result.status === QueryStatus.Success) {
          subscription.unsubscribe();
          resolve(data);
        }
      },
      error: reject,
    });
  });
}

const eventOf = (bundle) =>
  bundle.signedEvent && v2.Event.fromBinary(bundle.signedEvent.eventBytes);

async function verifyNewestClaim(actor, { name }) {
  const { identity } = actor;
  const bytes = await fetchQuery(
    actor,
    new Query.ListTargetedVerificationClaims({
      targetIdentity: identity,
      omitLabels: [],
    }),
  );
  const { claimBundles } = v2.ListTargetedVerificationClaimsResponse.fromBinary(
    new Uint8Array(bytes ?? []),
  );
  // newest pending claim
  const claim = claimBundles
    .filter(
      (bundle) =>
        !bundle.verifies.some((v) => eventOf(v)?.key?.identity === identity),
    )
    .map((bundle) => bundle.claim && eventOf(bundle.claim))
    .filter((event) => event?.key)
    .sort((a, b) => Number(b.createdAt - a.createdAt))[0];
  if (!claim) throw new Error(`No pending claim targets ${name}`);

  // What the app's useVerifyClaim publishes.
  const content = v2.Content.create({
    contentBody: {
      oneofKind: 'verificationVerify',
      verificationVerify: { claimEventKey: claim.key },
    },
  });

  await actor.createEvent({ collection: COLLECTION.VERIFICATIONS, content });

  return `${name} verified ${claim.key.identity}/${claim.key.sequence}`;
}

async function createPost(actor, { text }) {
  const { eventKey } = await publishPost(actor, v2.Post.create({ text }));

  const keyFingerprint = Buffer.from(eventKey.signedBy.key)
    .toString('hex')
    .slice(0, 16);

  return `${eventKey.identity}/post/${keyFingerprint}/${eventKey.sequence}`;
}

async function quoteAndRepost(actor, { name, postText, quoteText }) {
  const target = await findPostByText(actor, postText);
  const repost = v2.Content.create({
    contentBody: { oneofKind: 'repost', repost: { post: target } },
  });

  await actor.createEvent({ collection: COLLECTION.FEED, content: repost });
  await publishPost(actor, v2.Post.create({ text: quoteText, quote: target }));

  return `${name} quoted and reposted ${target.identity}/${target.sequence}`;
}

function publishPost(actor, post) {
  const content = actor.client.contentManager.build({
    oneofKind: 'post',
    post,
  });
  return actor.createEvent({ collection: COLLECTION.FEED, content });
}

async function pushEvents({ client, login, servers }) {
  // actor.sync resolves even when the server rejects the push.
  const result = await client.core.pushLocalEvents(servers[0], login, true);
  const errors = result?.eventIssues.flatMap((issue) => issue.errors);
  if (errors?.length) throw new Error(errors.join('; '));
}

async function findPostByText(actor, text) {
  const deadline = Date.now() + SEARCH_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const bytes = await fetchQuery(
      actor,
      new Query.SearchPosts({ query: text, omitLabels: [] }),
    );
    const { results } = v2.SearchPostsResponse.fromBinary(
      new Uint8Array(bytes ?? []),
    );
    const match = results.find(({ eventBundle }) => {
      const contentBytes = eventBundle?.serializedContent?.contentBytes;
      const body =
        contentBytes && v2.Content.fromBinary(contentBytes).contentBody;

      return body?.oneofKind === 'post' && body.post.text === text;
    });
    if (match) return eventOf(match.eventBundle).key;

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`No post reads "${text}"`);
}

async function handle(client, req) {
  const route = Object.hasOwn(ROUTES, req.url) && ROUTES[req.url];

  if (req.method !== 'POST' || !route) {
    return [404, `Only POST ${Object.keys(ROUTES).join(', ')}`];
  }

  let body = '';

  for await (const chunk of req) body += chunk;

  const args = JSON.parse(body);

  if (!Object.values(SEEDED_USERS).includes(args.name)) {
    return [400, `Not a seeded user: ${args.name}`];
  }

  const actor = await actAs(client, args.name);
  const message = await route(actor, args);

  await pushEvents(actor);

  return [200, message];
}

// Resolves to the base URL, passed to the flows as MAESTRO_ACT_AS_URL.
export function startActAsServer(client) {
  const server = createServer(async (req, res) => {
    const [status, message] = await handle(client, req).catch((error) => [
      500,
      String(error?.stack ?? error),
    ]);

    console.log(`act-as ${req.url}: ${status} ${message}`);
    res.writeHead(status).end(message);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve(`http://127.0.0.1:${server.address().port}`),
    ),
  );
}
