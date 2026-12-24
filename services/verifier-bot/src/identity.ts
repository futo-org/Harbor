import type { PolycentricActor, PolycentricClient } from '@polycentric/js-sdk';

/**
 * Create a new identity locally and activate it.
 * Caller is responsible for pushing it to remote servers.
 */
export async function createIdentity(
  client: PolycentricClient,
): Promise<PolycentricActor> {
  const { login, genesisEvent, identityContent, serializedContent, actor } =
    await client.loginManager.beginSignup();

  await actor.commitEvent({
    signedEvent: genesisEvent,
    content: identityContent,
    contentBytes: serializedContent.contentBytes,
  });

  await client.loginManager.finishSignup(login);
  await client.loginAs(actor);
  return actor;
}
