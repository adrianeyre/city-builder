/**
 * Seasonal art. Summer is the base art; spring, autumn and winter each have their own frame of
 * the grass and of every tree, named with the season after the frame's base name, for example
 * `trees/tree-winter_l1_1x1_d` beside the summer `trees/tree_l1_1x1_d` (`docs/ASSETS.md`).
 */
import type { Season } from '../sim/tick';

/** Every tree frame (summer); a tile picks one by its position, so a forest is a mix. */
export const TREE_FRAMES = [
  'trees/tree_l1_1x1_a', // broadleaf
  'trees/tree_l1_1x1_b', // conifer
  'trees/tree_l1_1x1_c', // light broadleaf
  'trees/tree_l1_1x1_d', // silver birch
  'trees/tree_l1_1x1_e', // English oak
  'trees/tree_l1_1x1_f', // cherry
  'trees/tree_l1_1x1_g', // Lombardy poplar
  'trees/tree_l1_1x1_h', // Scots pine
] as const;

export const GRASS_FRAMES = ['terrain/grass_l1_1x1_a', 'terrain/grass_l1_1x1_b'] as const;

/** Families whose frames change with the season. */
const SEASONAL = /^(trees\/tree|terrain\/grass)_/;

/** The frame to draw for a base (summer) frame in a season; frames without seasons are kept. */
export function seasonalFrame(frame: string, season: Season): string {
  if (season === 'summer' || !SEASONAL.test(frame)) return frame;
  const cut = frame.indexOf('_');
  return `${frame.slice(0, cut)}-${season}${frame.slice(cut)}`;
}

/** The grass frame of a tile in a season (two variants, picked by position). */
export function grassFrame(variant: number, season: Season): string {
  return seasonalFrame(GRASS_FRAMES[variant % GRASS_FRAMES.length]!, season);
}
