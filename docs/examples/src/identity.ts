// Shown on docs/content/developer/examples.md under "Creating an identity".

import type { PolycentricClient } from '@polycentric/js-sdk';
// #region create-identity
import { SyncStrategy } from '@polycentric/js-sdk';

// #endregion create-identity

export async function ensureIdentity(client: PolycentricClient) {
  // #region create-identity
  if (!client.currentActor) {
    const { actor, login, genesisEvent, identityContent, serializedContent } =
      await client.loginManager.beginSignup();

    await actor.commitEvent({
      signedEvent: genesisEvent,
      content: identityContent,
      contentBytes: serializedContent.contentBytes,
    });

    await client.loginManager.finishSignup(login);
    await client.loginAs(actor);
    await actor.sync(SyncStrategy.PARTIAL_PUSH);
  }

  console.log('identity:', client.currentActor?.identity);
  // #endregion create-identity
}
