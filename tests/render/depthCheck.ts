/** Ground-truth checks for depth sorting, shared by the render and growth tests. */
import { DepthSortedList, type DepthKey, type Footprint } from '../../src/render/depth';

export interface Piece {
  readonly building: number;
  readonly column: number;
  readonly key: DepthKey;
}

/** Ground truth: x + y of every footprint tile that lies in a screen half-column. */
export function sumsInColumn(fp: Footprint, column: number): number[] {
  const sums: number[] = [];
  for (let y = fp.y; y < fp.y + fp.h; y++) {
    for (let x = fp.x; x < fp.x + fp.w; x++) {
      const d = x - y;
      if (d === column || d === column + 1) sums.push(x + y);
    }
  }
  return sums;
}

/**
 * Counts incorrect overlaps: pairs of pieces from different buildings sharing a half-column where
 * the one geometrically in front is drawn first.
 */
export function incorrectOverlaps(
  pieces: readonly Piece[],
  footprints: readonly Footprint[],
): string[] {
  const list = new DepthSortedList<Piece>();
  for (const piece of pieces) list.insert(piece.key, piece);
  const order = new Map(list.values().map((p, i) => [p, i]));
  const errors: string[] = [];
  for (const a of pieces) {
    for (const b of pieces) {
      if (a === b || a.building === b.building || a.column !== b.column) continue;
      const sa = sumsInColumn(footprints[a.building]!, a.column);
      const sb = sumsInColumn(footprints[b.building]!, b.column);
      if (sa.length === 0 || sb.length === 0) continue;
      if (Math.max(...sa) < Math.min(...sb) && order.get(a)! > order.get(b)!) {
        errors.push(`building ${b.building} drawn behind ${a.building} in column ${a.column}`);
      }
    }
  }
  return errors;
}
