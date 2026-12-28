/** Drops every chunk of `replacedTypes` and puts `chunks` right after IHDR. */
export function replacePngChunks(
  png: Uint8Array,
  chunks: Uint8Array[],
  replacedTypes: string[],
) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  // The 8-byte signature + the 25-byte IHDR
  const keptParts = [png.subarray(0, 33), ...chunks];

  for (let offset = 33; offset < png.length; ) {
    // Length, type, data, CRC
    const end = offset + 12 + view.getUint32(offset);
    const chunk = png.subarray(offset, end);

    if (!replacedTypes.includes(readChunkType(chunk))) keptParts.push(chunk);

    offset = end;
  }

  const result = new Uint8Array(
    keptParts.reduce((length, part) => length + part.length, 0),
  );
  let resultOffset = 0;

  for (const part of keptParts) {
    result.set(part, resultOffset);
    resultOffset += part.length;
  }

  return result;
}

/** Tags the PNG with `scale` times 72 DPI, which image viewers open at 1x. */
export function buildPhysChunk(scale: number) {
  const pixelsPerMetre = Math.round((72 * scale) / 0.0254);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);

  view.setUint32(0, pixelsPerMetre);
  view.setUint32(4, pixelsPerMetre);
  // Unit: metre
  data[8] = 1;

  return buildPngChunk('pHYs', data);
}

export function buildPngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);

  view.setUint32(0, data.length);

  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);

  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));

  return chunk;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;

  for (const byte of bytes) {
    crc ^= byte;

    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function readChunkType(chunk: Uint8Array) {
  return String.fromCharCode(...chunk.subarray(4, 8));
}
