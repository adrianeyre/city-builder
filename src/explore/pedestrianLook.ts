/**
 * How a passer-by is dressed: a fresh random look for every Pedestrian, built from the same art as
 * the Explorer (any Figure, any hair style the art has for it, any skin, hair and eye colour, face
 * choices, and Outfit styles in palette colours). Unlike the Explorer panel's "surprise me"
 * (`randomLook`), it keeps to what people wear about town and to pieces cheap enough to draw many
 * of: no bags or chunky neckwear (each made again for every kind of top), no hard hats, cycle
 * helmets or fancy dress, rarely a top hat, cowboy hat or gloves, and something in hand about a
 * quarter of the time, from things people carry in the street. Pure.
 */
import { hairStylesFor, type ExplorerLook, type SlotLook } from './look';
import {
  ALL_SLOTS,
  FACE_FEATURES,
  type ExplorerManifest,
  type FaceFeature,
  type OutfitSlot,
} from './manifest';

/** Styles never worn by a passer-by: too heavy to draw by the dozen, or not street wear. */
export const STREET_EXCLUDED: ReadonlySet<string> = new Set([
  // Bags: thousands of triangles each, and a version for every kind of top.
  'bag-backpack',
  'bag-bumbag',
  'bag-satchel',
  'bag-crossbody',
  'bag-tote',
  'bag-messenger',
  'bag-duffel',
  'bag-sling',
  'bag-gymsack',
  'bag-rolltop',
  'bag-hiking',
  'bag-handbag',
  'bag-laptop',
  // Chunky neckwear, and what is worn at work or with music on.
  'neckwear-beads',
  'neckwear-scarf',
  'neckwear-neckerchief',
  'neckwear-snood',
  'neckwear-lanyard',
  'neckwear-headphones',
  // Work, sports and fancy-dress headwear.
  'headwear-hardhat',
  'headwear-helmet',
  'headwear-chefhat',
  'headwear-party',
  'headwear-tiara',
  // Work wear.
  'top-labcoat',
]);

/** Styles worn only now and then (the chance a pick is kept). */
const RARE: Readonly<Record<string, number>> = {
  'headwear-tophat': 0.1,
  'headwear-bandana': 0.4,
  'headwear-cowboy': 0.15,
  'headwear-sailor': 0.15,
  'headwear-boater': 0.2,
  'headwear-bowler': 0.2,
  'headwear-trapper': 0.3,
  'shoes-wellies': 0.3,
  'shoes-cowboy': 0.2,
  'shoes-clogs': 0.3,
  'bottom-kilt': 0.3,
  'bottom-dungarees': 0.5,
  'gloves-ski': 0.2,
};

/** How often a slot is filled at all (garments always are). */
const WORN: Readonly<Partial<Record<OutfitSlot, number>>> = {
  headwear: 0.3,
  neckwear: 0.15,
  bag: 0.2,
  wrist: 0.3,
  gloves: 0.05,
};

/** Things people carry about town. */
export const STREET_HELD: readonly string[] = [
  'coffee',
  'phone',
  'umbrella',
  'briefcase',
  'shopping',
  'bouquet',
  'icecream',
  'book',
  'bottle',
  'newspaper',
  'camera',
  'guitar',
  'skateboard',
];

/** Chance a passer-by has something in hand. */
export const HELD_CHANCE = 0.25;

/** A small seeded generator (mulberry32), so a Pedestrian's look follows from its number. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whether a style may be worn by a passer-by in `slot`. */
export function streetStyle(slot: OutfitSlot, id: string): boolean {
  return !STREET_EXCLUDED.has(`${slot}-${id}`);
}

/** A random, plausible look for a passer-by; `random` returns numbers in [0, 1). */
export function pedestrianLook(art: ExplorerManifest, random: () => number): ExplorerLook {
  const pick = <T>(list: readonly T[]): T | undefined =>
    list.length > 0 ? list[Math.floor(random() * list.length) % list.length] : undefined;
  const palette = art.palette.length > 0 ? art.palette : ['#2f6fb5', '#d33b2c', '#3e9a52'];
  const slots = Object.fromEntries(
    ALL_SLOTS.map((slot): [OutfitSlot, SlotLook] => {
      const colour = pick(palette)!;
      const trim = pick(palette)!;
      const styles = art.slots[slot].filter((s) => streetStyle(slot, s.id));
      const chance = WORN[slot];
      let style: string | null = null;
      if (chance === undefined || random() < chance) {
        let s = pick(styles);
        // A rare style is kept only now and then; otherwise an everyday one is worn instead.
        const keep = s ? RARE[`${slot}-${s.id}`] : undefined;
        if (keep !== undefined && random() >= keep)
          s = pick(styles.filter((x) => RARE[`${slot}-${x.id}`] === undefined));
        style = s?.id ?? null;
      }
      return [slot, { style, colour, trim }];
    }),
  ) as Record<OutfitSlot, SlotLook>;
  const face: Partial<Record<FaceFeature, string | null>> = {};
  for (const k of FACE_FEATURES) {
    // Optional features (facial hair, glasses, details, earrings) are off more often than not.
    if (art.optionalFace.has(k) && random() < 0.7) face[k] = null;
    else {
      const c = pick(art.face[k]);
      if (c) face[k] = c.id;
    }
  }
  const figure = pick(art.figures)?.id ?? art.figures[0]?.id ?? 'figure_a';
  const held = art.held.filter((h) => STREET_HELD.includes(h.id));
  return {
    figure,
    skin: pick(art.skinTones) ?? null,
    hair: pick(art.hairColours) ?? null,
    eyeColour: pick(art.eyeColours) ?? null,
    hairStyle: pick(hairStylesFor(art, figure))?.id ?? null,
    face,
    held: random() < HELD_CHANCE ? (pick(held)?.id ?? null) : null,
    slots,
  };
}
