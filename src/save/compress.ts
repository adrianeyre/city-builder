/**
 * Gzip compression for saves (PRD §6.1: "export/import as a compressed file"; §6.4: under 2 MB
 * for a large city). Uses the platform's `CompressionStream`, available in browsers, workers and
 * Node, so the same code runs in the game and in the tests.
 */
import { SAVE_FORMAT, validateSave, type SaveFile } from './snapshot';

/** Largest save file accepted on import or load, compressed or not. */
export const MAX_SAVE_BYTES = 32 * 1024 * 1024;

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const body = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

export async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new CompressionStream('gzip'));
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new DecompressionStream('gzip'));
}

/** True when the bytes start with the gzip magic number. */
export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/** A save as compressed bytes, ready for IndexedDB or a file. */
export async function compressSave(save: SaveFile): Promise<Uint8Array> {
  return gzip(new TextEncoder().encode(JSON.stringify(save)));
}

/**
 * Reads a save from bytes: gzip-compressed (what the game writes) or plain JSON. Throws a
 * plain-language error for anything that is not a save this game can load.
 */
export async function decompressSave(bytes: Uint8Array): Promise<SaveFile> {
  if (bytes.length === 0) throw new Error('The file is empty');
  if (bytes.length > MAX_SAVE_BYTES) throw new Error('The file is too large to be a city');
  let raw: Uint8Array;
  if (isGzip(bytes)) {
    try {
      raw = await gunzip(bytes);
    } catch {
      throw new Error('The file is damaged: it could not be decompressed');
    }
    if (raw.length > MAX_SAVE_BYTES * 8) throw new Error('The file is too large to be a city');
  } else raw = bytes;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new Error(`Not a City Builder save (expected a ${SAVE_FORMAT} file)`);
  }
  return validateSave(parsed);
}
