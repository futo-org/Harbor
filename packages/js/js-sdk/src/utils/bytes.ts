/**
 * Create a copy of `bytes` in a new `ArrayBuffer`.
 * Some data sources may return views into a larger buffer that get reused for
 * other data later.
 * This function should be used to prevent buffer reuse bugs.
 */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
