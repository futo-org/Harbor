import { FIXTURES, type FixtureName } from '../__fixtures__/manifest';

/** Resolves a fixture to a URL the running adapter can fetch. */
export function fixtureUrl(name: FixtureName): URL {
  return new URL(`../__fixtures__/${FIXTURES[name].file}`, import.meta.url);
}

/** Reads a fixture's raw bytes. */
export async function fixtureBytes(
  name: FixtureName,
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(fixtureUrl(name));
  if (!response.ok) {
    throw new Error(`Couldn't fetch ${name} (HTTP ${response.status}).`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
