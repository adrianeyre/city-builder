/**
 * Surface classes: what a material is made of, read from its palette name in the art bible
 * (`brick_red`, `roof_slate`, `glass`...). The city material draws fine detail for each class at
 * street level (brick courses, roof tiles, paving joints), so the art's flat palette colours read
 * as real materials up close. Pure.
 */
export const Surface = {
  Plain: 0,
  Brick: 1,
  RoofTile: 2,
  Slate: 3,
  Masonry: 4,
  Asphalt: 5,
  Glass: 6,
  Wood: 7,
  Foliage: 8,
  Paving: 9,
  Metal: 10,
  Water: 11,
  /** Outfit parts tinted with the chosen colours (main and trim), and skin. */
  TintA: 20,
  TintB: 21,
  Skin: 22,
  /** Grass and lawns on models (verges, gardens): tinted for the season like the ground. */
  Lawn: 23,
  /** The Explorer's lips (which follow the skin), hair (and brows and beards) and irises. */
  Lips: 24,
  Hair: 25,
  Iris: 26,
  /** Vehicle glazing: smooth tinted glass with no window panes drawn on it (it moves). */
  Glazing: 27,
} as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

const RULES: readonly [RegExp, Surface][] = [
  [/^tint_a/, Surface.TintA],
  [/^tint_b/, Surface.TintB],
  [/^skin/, Surface.Skin],
  [/^lips$/, Surface.Lips],
  [/^(hair|stubble)$/, Surface.Hair],
  [/^iris$/, Surface.Iris],
  [/^(grass|lawn)(_(dark|light|tile|tile_b))?$/, Surface.Lawn],
  [/^glass_tint/, Surface.Glazing],
  [/^glass|window|skylight|aqua_glass/, Surface.Glass],
  [/brick/, Surface.Brick],
  [/^roof_(red|terracotta|tile)/, Surface.RoofTile],
  [/^roof_(slate|green|copper)|^slate/, Surface.Slate],
  [/^(asphalt|tarmac|roof_tar|roof_flat)/, Surface.Asphalt],
  [/^(paving|kerb|plaza)/, Surface.Paving],
  [/^(stone|concrete|render|rubble|monster_stone)/, Surface.Masonry],
  [/^(timber|door|trunk)|wood/, Surface.Wood],
  [/^(grass|lawn|leaf|hedge|pitch|moss|flowers)/, Surface.Foliage],
  [/^(water|ice)/, Surface.Water],
  [/^(steel|rail_steel|corrugated|cladding|shutter|gilt)/, Surface.Metal],
];

/** The surface class for a material name (palette names, `custom_*`, or anything else). */
export function surfaceClass(name: string): Surface {
  const n = name
    .toLowerCase()
    .replace(/^custom_/, '')
    .replace(/\.\d+$/, '');
  for (const [re, cls] of RULES) if (re.test(n)) return cls;
  return Surface.Plain;
}

/**
 * Soft planting a body walks through: grass, lawns, meadow flowers and crops (not hedges, bushes,
 * bamboo or bales, which stand in the way).
 */
export function isSoftPlanting(name: string): boolean {
  const n = name
    .toLowerCase()
    .replace(/^custom_/, '')
    .replace(/\.\d+$/, '');
  return /grass|lawn|mown|meadow|moss|flower|campion|knapweed|poppy|buttercup|oxeye|lavender|lavleaf|wheat|cabbage|pitch/.test(
    n,
  );
}
