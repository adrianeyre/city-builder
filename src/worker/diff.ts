/**
 * Compact tile diffs sent from the worker to the main thread as a single transferable
 * `ArrayBuffer` (PRD §6.3, ADR-0003). Pure functions, so they are unit-tested headless.
 *
 * Layout (native endianness; producer and consumer always share a machine):
 *
 *   u32 count
 *   u32 indices[count]
 *   then one block per Layer, widest element type first so every block stays aligned
 */
import {
  LAYER_NAMES,
  LAYER_TYPES,
  type LayerName,
  type World,
  type WorldLayers,
} from '../sim/world';

type LayerArray = Uint8Array | Int16Array | Int32Array;

export interface TileDiff {
  readonly count: number;
  readonly indices: Uint32Array;
  readonly layers: { readonly [K in LayerName]: LayerArray };
}

/** Layers ordered by descending element size so each block starts aligned. */
const LAYOUT_ORDER: readonly LayerName[] = [...LAYER_NAMES].sort(
  (a, b) => LAYER_TYPES[b].BYTES_PER_ELEMENT - LAYER_TYPES[a].BYTES_PER_ELEMENT,
);

const HEADER_BYTES = 4;

function byteLength(count: number): number {
  let bytes = HEADER_BYTES + count * 4;
  for (const name of LAYOUT_ORDER) bytes += count * LAYER_TYPES[name].BYTES_PER_ELEMENT;
  // Round up so the buffer length is a multiple of 4.
  return (bytes + 3) & ~3;
}

/** Encodes the current values of the given tiles. Duplicate indices are sent once. */
export function encodeTileDiff(
  world: Pick<World, keyof WorldLayers>,
  tileIndices: Iterable<number>,
): ArrayBuffer {
  const unique = [...new Set(tileIndices)];
  const count = unique.length;
  const buffer = new ArrayBuffer(byteLength(count));
  new Uint32Array(buffer, 0, 1)[0] = count;
  const indices = new Uint32Array(buffer, HEADER_BYTES, count);
  indices.set(unique);
  let offset = HEADER_BYTES + count * 4;
  for (const name of LAYOUT_ORDER) {
    const Type = LAYER_TYPES[name];
    const block = new Type(buffer, offset, count);
    const source = world[name];
    for (let i = 0; i < count; i++) block[i] = source[unique[i]!]!;
    offset += count * Type.BYTES_PER_ELEMENT;
  }
  return buffer;
}

/** Encodes every tile of the world (sent once, when the worker is ready). */
export function encodeFullWorld(world: World): ArrayBuffer {
  const all = new Array<number>(world.width * world.height);
  for (let i = 0; i < all.length; i++) all[i] = i;
  return encodeTileDiff(world, all);
}

export function decodeTileDiff(buffer: ArrayBuffer): TileDiff {
  const count = new Uint32Array(buffer, 0, 1)[0]!;
  const indices = new Uint32Array(buffer, HEADER_BYTES, count);
  let offset = HEADER_BYTES + count * 4;
  const layers = {} as Record<LayerName, LayerArray>;
  for (const name of LAYOUT_ORDER) {
    const Type = LAYER_TYPES[name];
    layers[name] = new Type(buffer, offset, count);
    offset += count * Type.BYTES_PER_ELEMENT;
  }
  return { count, indices, layers };
}
