/**
 * Emergency lights: the blue lamps of police cars, ambulances and fire engines, switched on and off
 * by the driver. Where each model's lamps are (found from its blue beacon glow), which flash
 * together, and how they flash, worked out here without three.js so it is unit-tested;
 * `scene/lightBar.ts` draws them.
 */

/** One blue lamp, as a box in the model's own frame (metres, the GLB faces +x). */
export interface BeaconLamp {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /** Which of the two alternating banks the lamp flashes with. */
  readonly bank: 0 | 1;
}

/** The material the art gives a vehicle's blue lamps (`beacon_blue` in the palette). */
export function isBeaconMaterial(name: string): boolean {
  return /beacon_blue/.test(name);
}

/** Parts whose vertices come this close (metres) are one lamp. */
const JOIN = 0.012;
/** Lamps within this distance of the middle line flash front and back in turn, not side to side. */
const MIDDLE = 0.12;

/**
 * The lamps in a model's beacon geometry (triangles, as x, y, z triples in the model's frame): each
 * connected piece is one lamp, boxed (parts that touch count as one piece). Lamps on one side of the vehicle flash together, the
 * other side in turn; a lamp on the middle line goes with the front or back half instead.
 */
export function beaconLamps(positions: ArrayLike<number>): BeaconLamp[] {
  const list = lampBoxes(positions);
  if (list.length === 0) return [];
  const mid = (b: { min: readonly number[]; max: readonly number[] }, c: number): number =>
    (b.min[c]! + b.max[c]!) / 2;
  const cx = list.reduce((s, b) => s + mid(b, 0), 0) / list.length;
  const cz = list.reduce((s, b) => s + mid(b, 2), 0) / list.length;
  return list
    .map((b) => {
      const dz = mid(b, 2) - cz;
      const bank: 0 | 1 = Math.abs(dz) > MIDDLE ? (dz < 0 ? 0 : 1) : mid(b, 0) < cx ? 0 : 1;
      return { min: b.min, max: b.max, bank };
    })
    .sort((a, b) => a.min[0] - b.min[0] || a.min[2] - b.min[2]);
}

/** A lamp's box in its model's frame (metres). */
export interface LampBox {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/**
 * The separate lamps in some lamp geometry (triangles, as x, y, z triples in the model's frame):
 * each connected piece is one lamp, boxed (parts that touch count as one piece).
 */
export function lampBoxes(positions: ArrayLike<number>): LampBox[] {
  const n = Math.floor(positions.length / 3);
  if (n === 0) return [];
  // Unique points (to the millimetre), then union-find over a grid of JOIN-sized cells.
  const key = (v: number): number => Math.round(v * 1000);
  const seen = new Map<string, number>();
  const pts: [number, number, number][] = [];
  /** Each vertex's unique point. */
  const at: number[] = [];
  for (let i = 0; i < n; i++) {
    const p: [number, number, number] = [
      positions[i * 3]!,
      positions[i * 3 + 1]!,
      positions[i * 3 + 2]!,
    ];
    const k = `${key(p[0])},${key(p[1])},${key(p[2])}`;
    let u = seen.get(k);
    if (u === undefined) {
      u = pts.length;
      seen.set(k, u);
      pts.push(p);
    }
    at.push(u);
  }
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const union = (i: number, j: number): void => {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[a] = b;
  };
  // A triangle's corners are one piece.
  for (let t = 0; t + 2 < at.length; t += 3) {
    union(at[t]!, at[t + 1]!);
    union(at[t]!, at[t + 2]!);
  }
  const cell = (v: number): number => Math.floor(v / JOIN);
  const grid = new Map<string, number[]>();
  pts.forEach((p, i) => {
    const k = `${cell(p[0])},${cell(p[1])},${cell(p[2])}`;
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  });
  pts.forEach((p, i) => {
    const [cx, cy, cz] = [cell(p[0]), cell(p[1]), cell(p[2])];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (j <= i) continue;
            const q = pts[j]!;
            if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= JOIN) union(i, j);
          }
  });
  const boxes = new Map<number, { min: number[]; max: number[] }>();
  pts.forEach((p, i) => {
    const r = find(i);
    const b = boxes.get(r) ?? { min: [...p], max: [...p] };
    for (let c = 0; c < 3; c++) {
      b.min[c] = Math.min(b.min[c]!, p[c]!);
      b.max[c] = Math.max(b.max[c]!, p[c]!);
    }
    boxes.set(r, b);
  });
  return [...boxes.values()].map((b) => ({
    min: [b.min[0]!, b.min[1]!, b.min[2]!] as const,
    max: [b.max[0]!, b.max[1]!, b.max[2]!] as const,
  }));
}

/** Seconds for the whole flash pattern: each side flashes twice, then the other side. */
export const FLASH_CYCLE = 0.8;
/** Each flash lasts this long, with a gap of the same between a side's two flashes. */
const FLASH = 0.1;

/**
 * How bright each bank is (0 to 1) `t` seconds after the lights went on: bank 0 double-flashes in
 * the first half of the cycle and bank 1 in the second, about 2.5 flashes a second on each side
 * (well under the 3 a second that can trouble photosensitive players). With reduced motion the
 * lamps glow steadily instead of flashing.
 */
export function beaconFlash(t: number, reduced: boolean): readonly [number, number] {
  if (reduced) return [0.8, 0.8];
  const phase = (((t % FLASH_CYCLE) + FLASH_CYCLE) % FLASH_CYCLE) / FLASH_CYCLE;
  // Seconds into this side's half of the cycle.
  const within = (phase % 0.5) * FLASH_CYCLE;
  const lit = within < FLASH || (within >= FLASH * 2 && within < FLASH * 3) ? 1 : 0.08;
  return phase < 0.5 ? [lit, 0.08] : [0.08, lit];
}

/**
 * The siren tones British emergency vehicles use, in the order `N` steps through them: the slow
 * rising and falling wail, the fast yelp, the two-tone (hi-lo), the very fast phaser (or "priority")
 * and the rumbler, a yelp with a deep tone under it that is felt as much as heard.
 */
export const SIREN_TONES = ['wail', 'yelp', 'two-tone', 'phaser', 'rumbler'] as const;
export type SirenTone = (typeof SIREN_TONES)[number];

/** What the HUD calls each tone. */
export const SIREN_TONE_NAMES: Readonly<Record<SirenTone, string>> = {
  wail: 'Wail',
  yelp: 'Yelp',
  'two-tone': 'Two-tone',
  phaser: 'Phaser',
  rumbler: 'Rumbler',
};

/** What the driver has switched on: the lights, and the siren's tone (it needs the lights). */
export interface Beacons {
  lights: boolean;
  /** The tone sounding, or null with the siren off. */
  siren: SirenTone | null;
}

/**
 * The light bar's switches after a press: the lights switch on and off (taking the siren with them
 * when they go off). The siren steps through its tones, wail first (bringing the lights on with
 * it), then off after the last one (leaving the lights on).
 */
export function toggleBeacons(now: Beacons, press: 'lights' | 'siren'): Beacons {
  if (press === 'lights')
    return now.lights ? { lights: false, siren: null } : { ...now, lights: true };
  if (now.siren === null) return { lights: true, siren: SIREN_TONES[0] };
  const next = SIREN_TONES[SIREN_TONES.indexOf(now.siren) + 1];
  return { ...now, siren: next ?? null };
}
