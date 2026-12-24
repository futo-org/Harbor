// Shown on docs/content/protocol/server-auth.md under "Client side".

import type { PolycentricClient } from '@polycentric/js-sdk';
// #region create-jwt
import { createServerJwt } from '@polycentric/js-sdk';

// #endregion create-jwt

export async function mintServerJwt(client: PolycentricClient) {
  // #region create-jwt
  const actor = client.currentActor;
  if (!actor) throw new Error('Log in before minting a token');

  const jwt = await createServerJwt({
    keyPair: actor.keyPair,
    iss: actor.identity,
    aud: 'https://serv1.posts.futo.org',
  });
  // #endregion create-jwt
  return jwt;
}
