/**
 * The Explorer's look (#110): a Figure, its skin, hair and eye colours, hair style and face, what
 * it holds, and, for each Outfit slot (garments and accessories), a style and a colour. It is a
 * per-player preference kept in the browser, so the same Explorer appears in every city; it is not
 * part of any save and never a Command. Every read and write of storage is guarded: when storage
 * is empty, blocked or holds something unexpected, the default Explorer is used.
 */
import type { StorageLike } from '../ui/settings';
import {
  ALL_SLOTS,
  FACE_FEATURES,
  OPTIONAL_FEATURES,
  OPTIONAL_SLOTS,
  type ExplorerManifest,
  type FaceChoice,
  type FaceFeature,
  type OutfitSlot,
  type StyleEntry,
} from './manifest';

export const LOOK_KEY = 'city-builder:explorer';

export interface SlotLook {
  /** Style id, or null for none (only headwear and accessories can be none). */
  readonly style: string | null;
  /** `#rrggbb` main colour, and the trim colour. */
  readonly colour: string;
  readonly trim: string;
}

export interface ExplorerLook {
  readonly figure: string;
  /** `#rrggbb` skin, hair and eye colours; null for the Figure's own. */
  readonly skin: string | null;
  readonly hair: string | null;
  readonly eyeColour: string | null;
  /** Hair style id; null for the Figure's own. */
  readonly hairStyle: string | null;
  /**
   * A choice per face feature; a feature left out is the Figure's own, and null is none (only
   * facial hair, glasses, details and earrings can be none).
   */
  readonly face: Readonly<Partial<Record<FaceFeature, string | null>>>;
  /** The item held in the right hand, or null. */
  readonly held: string | null;
  readonly slots: Readonly<Record<OutfitSlot, SlotLook>>;
}

/** A look with every choice made (see `resolveLook`). */
export interface ResolvedLook extends ExplorerLook {
  readonly skin: string;
  readonly hair: string;
  readonly eyeColour: string;
  /** The hair style worn; null only for older art, where each Figure has its own hair. */
  readonly hairStyle: string | null;
  readonly face: FaceChoice;
}

/** The Explorer everyone starts as (ids from the art manifest; checked by `resolveLook`). */
export const DEFAULT_LOOK: ExplorerLook = {
  figure: 'figure_a',
  skin: null,
  hair: null,
  eyeColour: null,
  hairStyle: null,
  face: {},
  held: null,
  slots: {
    top: { style: 'tshirt', colour: '#2f6fb5', trim: '#f2f2ee' },
    bottom: { style: 'jeans', colour: '#3d4f6b', trim: '#d2a645' },
    shoes: { style: 'trainers', colour: '#f2f2ee', trim: '#d33b2c' },
    headwear: { style: null, colour: '#d33b2c', trim: '#f2f2ee' },
    neckwear: { style: null, colour: '#c9963d', trim: '#f3f1ea' },
    bag: { style: null, colour: '#8e5a3c', trim: '#2a2c30' },
    wrist: { style: null, colour: '#2a2c30', trim: '#c9963d' },
    gloves: { style: null, colour: '#2a2c30', trim: '#b8432f' },
  },
};

const HEX = /^#[0-9a-f]{6}$/i;

function hex(v: unknown): string | null {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null;
}

function shortId(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : null;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function slotLook(value: unknown, fallback: SlotLook): SlotLook {
  if (typeof value !== 'object' || value === null) return fallback;
  const v = value as Record<string, unknown>;
  const style =
    v['style'] === null ? null : typeof v['style'] === 'string' ? v['style'] : fallback.style;
  const colour = typeof v['colour'] === 'string' && HEX.test(v['colour']) ? v['colour'] : null;
  const trim = typeof v['trim'] === 'string' && HEX.test(v['trim']) ? v['trim'] : null;
  return {
    style: style !== null && style.length > 64 ? fallback.style : style,
    colour: (colour ?? fallback.colour).toLowerCase(),
    trim: (trim ?? fallback.trim).toLowerCase(),
  };
}

/** A look from its stored JSON, with anything missing or malformed taken from the default. */
export function parseLook(raw: string | null | undefined): ExplorerLook {
  if (!raw) return DEFAULT_LOOK;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_LOOK;
    const p = parsed as Record<string, unknown>;
    const slotsIn =
      typeof p['slots'] === 'object' && p['slots'] !== null
        ? (p['slots'] as Record<string, unknown>)
        : {};
    const slots = Object.fromEntries(
      ALL_SLOTS.map((slot) => [slot, slotLook(slotsIn[slot], DEFAULT_LOOK.slots[slot])]),
    ) as Record<OutfitSlot, SlotLook>;
    const figure = shortId(p['figure']) ?? DEFAULT_LOOK.figure;
    const faceIn =
      typeof p['face'] === 'object' && p['face'] !== null
        ? (p['face'] as Record<string, unknown>)
        : {};
    const face: Partial<Record<FaceFeature, string | null>> = {};
    for (const k of FACE_FEATURES) {
      const v = faceIn[k];
      if (v === null && OPTIONAL_FEATURES.has(k)) face[k] = null;
      else if (shortId(v)) face[k] = v as string;
    }
    return {
      figure,
      skin: hex(p['skin']),
      hair: hex(p['hair']),
      eyeColour: hex(p['eyeColour']),
      hairStyle: shortId(p['hairStyle']),
      face,
      held: shortId(p['held']),
      slots,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

/** The saved look, or the default when there is none or storage cannot be read. */
export function loadLook(store: StorageLike | null = storage()): ExplorerLook {
  try {
    return parseLook(store?.getItem(LOOK_KEY));
  } catch {
    return DEFAULT_LOOK;
  }
}

/** Saves the look; when storage is unavailable it still applies for this visit. */
export function saveLook(look: ExplorerLook, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Blocked or full storage: nothing to do.
  }
}

/** The hair styles the art has for a Figure. */
export function hairStylesFor(art: ExplorerManifest, figure: string): ExplorerManifest['hair'] {
  return art.hair.filter((h) => figure in h.files);
}

/**
 * The look with every id checked against the art manifest and every choice made: an unknown
 * Figure or garment style becomes the first one there is (headwear and accessories become none),
 * an unknown hair style the Figure's own, an unknown held item none, and colours and face
 * features not chosen are the Figure's own.
 */
export function resolveLook(look: ExplorerLook, art: ExplorerManifest): ResolvedLook {
  const entry = art.figures.find((f) => f.id === look.figure) ?? art.figures[0];
  const figure = entry?.id ?? look.figure;
  const optional = art.optionalFace;
  const face = Object.fromEntries(
    FACE_FEATURES.map((k) => {
      const choices = art.face[k];
      const own = entry?.face[k] ?? null;
      const chosen = k in look.face ? look.face[k] : own;
      const fallback = optional.has(k) ? null : (own ?? choices[0]?.id ?? null);
      if (chosen === null || chosen === undefined) return [k, fallback];
      if (choices.some((c) => c.id === chosen)) return [k, chosen];
      return [k, fallback];
    }),
  ) as Record<FaceFeature, string | null>;
  const held = look.held !== null && art.held.some((h) => h.id === look.held) ? look.held : null;
  const slots = Object.fromEntries(
    ALL_SLOTS.map((slot) => {
      const chosen = look.slots[slot] ?? DEFAULT_LOOK.slots[slot];
      const styles = art.slots[slot];
      const optionalSlot = OPTIONAL_SLOTS.has(slot);
      let style = chosen.style;
      if (style === null) {
        if (!optionalSlot) style = styles[0]?.id ?? null;
      } else if (!styles.some((s) => s.id === style)) {
        style = optionalSlot ? null : (styles[0]?.id ?? null);
      }
      return [slot, { ...chosen, style }];
    }),
  ) as Record<OutfitSlot, SlotLook>;
  const hairs = hairStylesFor(art, figure);
  const own = entry?.hairStyle ?? null;
  const pickHair = (id: string | null): string | null =>
    id !== null && hairs.some((h) => h.id === id) ? id : null;
  const hairStyle = pickHair(look.hairStyle) ?? pickHair(own) ?? hairs[0]?.id ?? null;
  return {
    figure,
    skin: look.skin ?? entry?.skinTone ?? '#c68e66',
    hair: look.hair ?? entry?.hairColour ?? '#3b2619',
    eyeColour: look.eyeColour ?? entry?.eyeColour ?? '#2b1a12',
    hairStyle,
    face,
    held,
    slots,
  };
}

/** The style worn in a slot, if any. */
export function wornStyle(
  look: ExplorerLook,
  art: ExplorerManifest,
  slot: OutfitSlot,
): StyleEntry | undefined {
  const id = look.slots[slot]?.style;
  return id === null || id === undefined ? undefined : art.slots[slot].find((s) => s.id === id);
}

/**
 * The slots and face features hidden by what is worn (a dress covers the bottom, long sleeves
 * the wrist, a hijab the earrings). A slot that is itself hidden hides nothing.
 */
export function hiddenParts(look: ExplorerLook, art: ExplorerManifest): Set<string> {
  const hidden = new Set<string>();
  for (const slot of ALL_SLOTS) {
    if (hidden.has(slot)) continue;
    for (const c of wornStyle(look, art, slot)?.covers ?? []) if (c !== slot) hidden.add(c);
  }
  return hidden;
}

/** The look as the Figure `id` comes, keeping the Outfit and held item. */
export function withFigure(look: ExplorerLook, id: string): ExplorerLook {
  return {
    ...look,
    figure: id,
    skin: null,
    hair: null,
    eyeColour: null,
    hairStyle: null,
    face: {},
  };
}

/** A fresh random look from the art manifest; `random` returns numbers in [0, 1). */
export function randomLook(
  art: ExplorerManifest,
  random: () => number = Math.random,
): ExplorerLook {
  const pick = <T>(list: readonly T[]): T | undefined =>
    list.length > 0 ? list[Math.floor(random() * list.length) % list.length] : undefined;
  const palette = art.palette.length > 0 ? art.palette : ['#2f6fb5', '#d33b2c', '#3e9a52'];
  const slots = Object.fromEntries(
    ALL_SLOTS.map((slot) => {
      const styles = art.slots[slot];
      // Headwear is left off about a third of the time, each accessory about two thirds.
      const skip = slot === 'headwear' ? 0.35 : OPTIONAL_SLOTS.has(slot) ? 0.65 : 0;
      const style = random() < skip ? null : (pick(styles)?.id ?? null);
      return [slot, { style, colour: pick(palette)!, trim: pick(palette)! }];
    }),
  ) as Record<OutfitSlot, SlotLook>;
  const face: Partial<Record<FaceFeature, string | null>> = {};
  for (const k of FACE_FEATURES) {
    // Optional features (facial hair, glasses, details, earrings) are left off more often than not.
    if (art.optionalFace.has(k) && random() < 0.65) face[k] = null;
    else {
      const c = pick(art.face[k]);
      if (c) face[k] = c.id;
    }
  }
  const tone = (list: readonly string[]): string | null => pick(list) ?? null;
  const figure = pick(art.figures)?.id ?? DEFAULT_LOOK.figure;
  return {
    figure,
    skin: tone(art.skinTones),
    hair: tone(art.hairColours),
    eyeColour: tone(art.eyeColours),
    hairStyle: pick(hairStylesFor(art, figure))?.id ?? null,
    face,
    // Something in hand about half the time.
    held: random() < 0.5 ? null : (pick(art.held)?.id ?? null),
    slots,
  };
}

/**
 * A plain name for a colour, for screen readers and tooltips on the colour swatches ("dark
 * blue", "light grey").
 */
export function colourName(hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  const r = ((v >> 16) & 255) / 255;
  const g = ((v >> 8) & 255) / 255;
  const b = (v & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  if (l < 0.13) return 'black';
  if (l > 0.9 && s < 0.5) return 'white';
  const shade = l < 0.32 ? 'dark ' : l > 0.68 ? 'light ' : '';
  if (s < 0.15) return `${shade}grey`.trim();
  let hue: string;
  if (h < 15 || h >= 340) hue = 'red';
  else if (h < 40) hue = l < 0.45 && s < 0.7 ? 'brown' : 'orange';
  else if (h < 65) hue = l < 0.4 ? 'olive' : 'yellow';
  else if (h < 160) hue = 'green';
  else if (h < 195) hue = 'teal';
  else if (h < 255) hue = 'blue';
  else if (h < 290) hue = 'purple';
  else hue = 'pink';
  return `${shade}${hue}`;
}

/**
 * The looks the people round Buildings wear (`scene/crowd.ts`): `n` random looks seeded from the
 * city's seed, so a city's crowd is the same on every visit, with nothing in their hands.
 */
export function crowdLooks(art: ExplorerManifest, seed: number, n = 10): ResolvedLook[] {
  let state = (seed ^ 0x5bd1e995) >>> 0 || 1;
  const random = (): number => {
    // xorshift32: small and seedable.
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  if (art.figures.length === 0) return [];
  return Array.from({ length: n }, () =>
    resolveLook({ ...randomLook(art, random), held: null }, art),
  );
}
