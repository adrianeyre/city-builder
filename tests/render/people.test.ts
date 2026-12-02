/**
 * People walking the map's pavements: where they walk and how many, how they keep to one pavement
 * round corners, that their legs keep pace and never run backwards, that everyone is dressed in
 * their own colours, and that the art has every frame they need.
 */
import { Container, Rectangle, Spritesheet, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { HEADINGS, type Heading } from '../../src/render/fleet';
import type { DepthKey } from '../../src/render/depth';
import type { MovingDrawable } from '../../src/render/objects';
import { ViewTransform } from '../../src/render/orientation';
import { unprojectAt } from '../../src/render/projection';
import {
  CLOTHES,
  DYED_HAIR,
  HAIR_COLOURS,
  liveliness,
  MAX_PEOPLE,
  PAVEMENT_OFFSET,
  pavementOffset,
  PEOPLE_MIN_ZOOM,
  PEOPLE_VARIANTS,
  peopleCount,
  PeopleLayer,
  PERSON_LAYERS,
  PERSON_ROUTE_TILES,
  personFrame,
  planPeople,
  randomPersonLook,
  SHOE_COLOURS,
  SKIN_TONES,
  STAND_FRAME,
  walkable,
  walked,
  walkFrame,
  WALK_FRAMES,
} from '../../src/render/people';
import { shuttle } from '../../src/render/vehicles';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, Density, NEIGHBOURS, type World } from '../../src/sim/world';
import { sprites } from '../helpers/sprites';
import { flatWorld } from '../sim/helpers';

/** A town grid of roads every 4 tiles, every block built up with `kind` Buildings. */
function town(size = 40, kind: number = BuildingKind.Residential, level = 1): World {
  const world = flatWorld(size);
  for (let k = 2; k < size; k += 4) {
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: k }, to: { x: size - 1, y: k } });
    applyCommand(world, { type: 'placeRoad', from: { x: k, y: 0 }, to: { x: k, y: size - 1 } });
  }
  for (let i = 0; i < world.road.length; i++) {
    if (world.road[i] === 1) continue;
    world.building[i] = kind;
    world.level[i] = level;
  }
  return world;
}

const ADJACENT = (world: World, a: number, b: number): boolean => {
  const ax = a % world.width;
  const ay = (a - ax) / world.width;
  return NEIGHBOURS.some((n) => (ay + n.y) * world.width + ax + n.x === b);
};

describe('person frames', () => {
  it('names every layer of every frame of every figure', () => {
    expect(personFrame(3, 'xp', 5, 'top')).toBe('people/p03_xp_05_top');
    expect(personFrame(11, 'yn', STAND_FRAME, 'shadow')).toBe('people/p11_yn_08_shadow');
    expect(PERSON_LAYERS[0]).toBe('shadow');
  });

  it('are all in the art, for every figure, heading and frame', () => {
    const names = new Set(sprites());
    // Every figure has skin, hair, a top, shoes and a shadow; bottoms and the extra layer are
    // left out for a dress, or a figure with no hat or bag, but then in every frame.
    for (let v = 0; v < PEOPLE_VARIANTS; v++)
      for (const layer of PERSON_LAYERS) {
        const has = HEADINGS.flatMap((h) =>
          Array.from({ length: STAND_FRAME + 1 }, (_, f) => names.has(personFrame(v, h, f, layer))),
        );
        if (layer === 'bottom' || layer === 'extra') {
          expect(new Set(has).size, `p${v} ${layer} in every frame or none`).toBe(1);
        } else {
          expect(has.every(Boolean), `p${v} ${layer}`).toBe(true);
        }
      }
  });
});

describe('where people walk', () => {
  it('walks road pavements, never the Motorway network or open ground', () => {
    const world = town(20);
    const road = world.road.indexOf(1);
    expect(walkable(world, road)).toBe(true);
    world.motorway[road] = 1;
    expect(walkable(world, road)).toBe(false);
    expect(walkable(world, world.road.indexOf(0))).toBe(false);
  });

  it('finds pavements livelier beside shops and dense homes, quiet by industry, dead by nothing', () => {
    const road = (w: World): number => w.road.findIndex((r, i) => r === 1 && liveliness(w, i) > 0);
    const homes = town(20, BuildingKind.Residential, 1);
    const flats = town(20, BuildingKind.Residential, 3);
    flats.density.fill(Density.High);
    const shops = town(20, BuildingKind.Commercial, 1);
    const works = town(20, BuildingKind.Industrial, 1);
    const empty = town(20, BuildingKind.None, 0);
    const at = road(homes);
    expect(liveliness(flats, at)).toBeGreaterThan(liveliness(homes, at));
    expect(liveliness(shops, at)).toBeGreaterThan(liveliness(homes, at));
    expect(liveliness(works, at)).toBeLessThan(liveliness(homes, at));
    expect(empty.road.some((r, i) => r === 1 && liveliness(empty, i) > 0)).toBe(false);
  });

  it('calls for more people with more life, within the caps', () => {
    expect(peopleCount(100, 0)).toBe(0);
    expect(peopleCount(1, 500)).toBe(0);
    expect(peopleCount(100, 40)).toBe(20);
    expect(peopleCount(100, 100_000)).toBe(100);
    expect(peopleCount(100_000, 10_000_000)).toBe(MAX_PEOPLE);
  });

  it('plans routes along the pavements, the same every time', () => {
    const world = town(40);
    const plans = planPeople(world);
    expect(plans.length).toBeGreaterThan(20);
    expect(plans.length).toBeLessThanOrEqual(MAX_PEOPLE);
    for (const { path } of plans) {
      expect(path.length).toBeGreaterThanOrEqual(2);
      expect(path.length).toBeLessThanOrEqual(PERSON_ROUTE_TILES);
      expect(new Set(path).size).toBe(path.length);
      for (const i of path) expect(walkable(world, i)).toBe(true);
      for (let k = 1; k < path.length; k++)
        expect(ADJACENT(world, path[k - 1]!, path[k]!)).toBe(true);
    }
    expect(planPeople(world)).toEqual(plans);
  });

  it('keeps people on their routes when the city changes far away', () => {
    const world = town(40);
    const before = planPeople(world);
    // A new home in one far corner: almost everyone keeps their route.
    world.building[0] = BuildingKind.Residential;
    world.level[0] = 1;
    const after = planPeople(world);
    const kept = before.filter((p, n) => JSON.stringify(after[n]?.path) === JSON.stringify(p.path));
    expect(kept.length / before.length).toBeGreaterThan(0.85);
  });

  it('plans nobody on a town with no Buildings', () => {
    expect(planPeople(town(30, BuildingKind.None, 0))).toEqual([]);
  });
});

describe('how people are dressed', () => {
  /** The same generator the plans use, from a fixed seed. */
  function seeded(seed: number): () => number {
    let a = seed;
    return () => {
      a = (a * 1103515245 + 12345) % 2 ** 31;
      return a / 2 ** 31;
    };
  }

  it('dresses everyone from the palettes, with bottoms unlike the top', () => {
    const rnd = seeded(7);
    for (let n = 0; n < 500; n++) {
      const look = randomPersonLook(rnd);
      expect(look.variant).toBeGreaterThanOrEqual(0);
      expect(look.variant).toBeLessThan(PEOPLE_VARIANTS);
      expect(SKIN_TONES).toContain(look.tints.skin);
      expect([...HAIR_COLOURS, ...DYED_HAIR]).toContain(look.tints.hair);
      expect(CLOTHES).toContain(look.tints.top);
      expect(CLOTHES).toContain(look.tints.bottom);
      expect(CLOTHES).toContain(look.tints.extra);
      expect(SHOE_COLOURS).toContain(look.tints.shoes);
      expect(look.tints.bottom).not.toBe(look.tints.top);
    }
  });

  it('gives a busy town every figure, and almost no two people dressed alike', () => {
    const plans = planPeople(town(64, BuildingKind.Commercial, 3));
    expect(plans.length).toBeGreaterThan(100);
    expect(new Set(plans.map((p) => p.look.variant)).size).toBe(PEOPLE_VARIANTS);
    const outfits = new Set(plans.map((p) => JSON.stringify(p.look)));
    expect(outfits.size).toBeGreaterThan(plans.length * 0.98);
  });

  it('uses the Explorer palettes from the art manifest', async () => {
    const { readFileSync } = await import('node:fs');
    const manifest = JSON.parse(readFileSync('public/explore/manifest.json', 'utf8')) as {
      explorer: { palette: string[]; skinTones: string[]; hairColours: string[] };
    };
    const hex = (list: readonly number[]): string[] =>
      list.map((c) => `#${c.toString(16).padStart(6, '0')}`);
    expect(hex(CLOTHES)).toEqual(manifest.explorer.palette);
    expect(hex(SKIN_TONES)).toEqual(manifest.explorer.skinTones);
    expect(hex([...HAIR_COLOURS, ...DYED_HAIR]).sort()).toEqual(
      [...manifest.explorer.hairColours].sort(),
    );
  });
});

describe('the pavement', () => {
  const view = new ViewTransform(0, 10, 10);
  /** A path east along row 5, then south down column 5. */
  const bend = [52, 53, 54, 55, 65, 75];

  it('is beside the road on the walker’s side, whichever way they walk', () => {
    const along = [50, 51, 52, 53];
    const left = pavementOffset(along, 1.2, 1, 10, view);
    const right = pavementOffset(along, 1.2, -1, 10, view);
    // Walking east (+x), the left pavement is to the north (-y).
    expect(left.x).toBeCloseTo(0);
    expect(left.y).toBeCloseTo(-PAVEMENT_OFFSET);
    expect(right.y).toBeCloseTo(PAVEMENT_OFFSET);
    // The side belongs to the path, not the direction: walking back keeps the same pavement.
    expect(pavementOffset(along, 2.7, 1, 10, view)).toEqual(left);
  });

  it('follows the pavement round the outside and inside of a bend', () => {
    // At the bend tile's centre: the outer corner (north-east) on the left, the inner on the right.
    const outer = pavementOffset(bend, 3, 1, 10, view);
    const inner = pavementOffset(bend, 3, -1, 10, view);
    expect(outer.x).toBeCloseTo(PAVEMENT_OFFSET);
    expect(outer.y).toBeCloseTo(-PAVEMENT_OFFSET);
    expect(inner.x).toBeCloseTo(-PAVEMENT_OFFSET);
    expect(inner.y).toBeCloseTo(PAVEMENT_OFFSET);
    // Smooth into and out of it: at the tile's edges each road's own pavement.
    const enter = pavementOffset(bend, 2.5 + 1e-9, 1, 10, view);
    expect(enter.x).toBeCloseTo(0);
    expect(enter.y).toBeCloseTo(-PAVEMENT_OFFSET);
    const leave = pavementOffset(bend, 3.5 - 1e-9, 1, 10, view);
    expect(leave.x).toBeCloseTo(PAVEMENT_OFFSET);
    expect(leave.y).toBeCloseTo(0);
  });

  it('stays on the pavement in every turned view', () => {
    for (const rotation of [1, 2, 3] as const) {
      const turned = new ViewTransform(rotation, 10, 10);
      for (let p = 0; p <= bend.length - 1; p += 0.1) {
        const o = pavementOffset(bend, p, 1, 10, turned);
        const d = Math.hypot(o.x, o.y);
        expect(d).toBeGreaterThanOrEqual(PAVEMENT_OFFSET - 1e-9);
        expect(d).toBeLessThanOrEqual(PAVEMENT_OFFSET * Math.SQRT2 + 1e-9);
      }
    }
  });
});

describe('walking', () => {
  it('steps through the walk cycle as they go, and never backwards on the way back', () => {
    const length = 6;
    let last = -1;
    for (let t = 0; t < 120; t += 0.05) {
      const state = shuttle(length, t, 0, 1, 0.16, 2);
      const d = walked(length, state);
      if (last >= 0 && d < last) expect(d).toBeLessThan(0.01); // a new cycle starts at 0
      last = d;
      const frame = walkFrame(length, state);
      if (state.turn < 1) expect(frame).toBe(STAND_FRAME);
      else expect(frame).toBeLessThan(WALK_FRAMES);
    }
  });

  it('takes a full cycle of eight frames every two steps', () => {
    const seen = new Set<number>();
    for (let t = 2; t < 6; t += 0.02) seen.add(walkFrame(8, shuttle(8, t, 0, 1, 0.16, 2)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('the people layer', () => {
  /** A sheet with every person frame of the given figures (figure 1 wears a dress: no bottoms). */
  function sheet(): Spritesheet {
    const source = new TextureSource({ width: 64, height: 64, resolution: 1 });
    const textures: Record<string, Texture> = {};
    for (let v = 0; v < PEOPLE_VARIANTS; v++)
      for (const h of HEADINGS)
        for (let f = 0; f <= STAND_FRAME; f++)
          for (const layer of PERSON_LAYERS) {
            if (v === 1 && layer === 'bottom') continue;
            textures[personFrame(v, h, f, layer)] = new Texture({
              source,
              frame: new Rectangle(0, 0, 20, 24),
              defaultAnchor: { x: 0.5, y: 20 / 24 },
            });
          }
    return { textures } as unknown as Spritesheet;
  }

  class Objects {
    readonly moving = new Set<MovingDrawable<Container>>();
    addMoving<T extends Container>(sprite: T, key: DepthKey, bounds: never): MovingDrawable<T> {
      const m = { sprite, key, bounds, group: 0 };
      this.moving.add(m as MovingDrawable<Container>);
      return m;
    }
    move(m: MovingDrawable<Container>, key: DepthKey): void {
      m.key = key;
    }
    removeMoving(m: MovingDrawable<Container>): void {
      this.moving.delete(m);
    }
  }

  function setup(textures = sheet()) {
    const world = town(40);
    const mirror = { version: 1, tiles: world };
    const objects = new Objects();
    const layer = new PeopleLayer(textures, mirror, objects as never, new ViewTransform(0, 40, 40));
    const names = new Map(Object.entries(textures.textures).map(([k, t]) => [t, k]));
    /** The frame each person's skin layer shows. */
    const frames = (): string[] =>
      [...objects.moving].map(
        (m) => names.get((m.sprite.children[1] as unknown as { texture: Texture }).texture) ?? '',
      );
    return { world, mirror, objects, layer, frames };
  }

  it('draws nobody until the people have streamed in', () => {
    const { objects, layer } = setup({ textures: {} } as unknown as Spritesheet);
    layer.update(1000, false, 1);
    expect(layer.ready).toBe(false);
    expect(layer.count).toBe(0);
    expect(objects.moving.size).toBe(0);
  });

  it('draws everyone on the pavements, each layer tinted with their own colours', () => {
    const { objects, layer } = setup();
    layer.update(1000, false, 1);
    expect(layer.count).toBe(planPeople(town(40)).length);
    expect(objects.moving.size).toBe(layer.count);
    const looks = layer.looks;
    let n = 0;
    for (const m of objects.moving) {
      const look = looks[n++]!;
      const [shadow, skin, bottom, , top, hair] = m.sprite.children as Container[];
      expect(m.sprite.children).toHaveLength(PERSON_LAYERS.length);
      expect((shadow as unknown as { tint: number }).tint).toBe(0xffffff);
      expect((skin as unknown as { tint: number }).tint).toBe(look.tints.skin);
      expect((top as unknown as { tint: number }).tint).toBe(look.tints.top);
      expect((hair as unknown as { tint: number }).tint).toBe(look.tints.hair);
      // Bottoms are hidden on the figure in a dress.
      expect(bottom!.visible).toBe(look.variant !== 1);
    }
  });

  it('shows walking frames, or stands everyone still with reduced motion', () => {
    const { layer, frames } = setup();
    layer.update(5000, false, 1);
    const walking = frames();
    expect(walking.length).toBeGreaterThan(0);
    expect(walking.every((f) => f.startsWith('people/'))).toBe(true);
    expect(walking.filter((f) => !f.includes('_08_')).length).toBeGreaterThan(walking.length / 2);
    layer.update(5000, true, 1);
    expect(frames().every((f) => f.includes('_08_'))).toBe(true);
  });

  it('stands everyone on a tile of their own route, on its pavement', () => {
    const { world, objects, layer } = setup();
    const plans = planPeople(world);
    for (const t of [1000, 4321, 9999, 23_456]) {
      layer.update(t, false, 1);
      let n = 0;
      for (const m of objects.moving) {
        const { x, y } = m.sprite.position;
        const p = unprojectAt(x, y, 0);
        const tile = (p.y | 0) * world.width + (p.x | 0);
        expect(plans[n]!.path, `person ${n} at ${p.x}, ${p.y}`).toContain(tile);
        // On the pavement: well off the road's centre line, inside the tile.
        const fx = p.x - Math.floor(p.x) - 0.5;
        const fy = p.y - Math.floor(p.y) - 0.5;
        expect(Math.max(Math.abs(fx), Math.abs(fy))).toBeGreaterThan(0.2);
        n++;
      }
    }
  });

  it('hides people when zoomed right out, and brings them back', () => {
    const { objects, layer } = setup();
    layer.update(1000, false, 1);
    const all = objects.moving.size;
    layer.update(1100, false, PEOPLE_MIN_ZOOM / 2);
    expect(objects.moving.size).toBe(0);
    expect(layer.shownCount).toBe(0);
    layer.update(1200, false, PEOPLE_MIN_ZOOM);
    expect(objects.moving.size).toBe(all);
  });

  it('re-dresses its people rather than remaking them when the city changes', () => {
    const { world, mirror, objects, layer } = setup();
    layer.update(1000, false, 1);
    const before = new Set([...objects.moving].map((m) => m.sprite));
    for (let i = 0; i < world.road.length; i++)
      if (world.building[i] === BuildingKind.Residential) world.building[i] = BuildingKind.None;
    for (let i = 0; i < 400; i++)
      if (world.road[i] !== 1) world.building[i] = BuildingKind.Commercial;
    mirror.version += 1;
    layer.update(2000, false, 1);
    expect(layer.count).toBeGreaterThan(0);
    for (const m of objects.moving) expect(before.has(m.sprite)).toBe(true);
    layer.destroy();
    expect(objects.moving.size).toBe(0);
  });

  it('turns people to face each of the four ways', () => {
    const seen = new Set<Heading>();
    const { layer, frames } = setup();
    for (let t = 0; t < 60_000 && seen.size < 4; t += 700) {
      layer.update(t, false, 1);
      for (const f of frames()) seen.add(f.split('_')[1] as Heading);
    }
    expect([...seen].sort()).toEqual([...HEADINGS].sort());
  });
});
