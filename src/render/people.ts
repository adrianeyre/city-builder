/**
 * People walking the pavements of the map: decoration only, like the moving vehicles (PRD §6.6).
 * They are drawn from the main-thread mirror and never simulated, so nothing here writes to the
 * mirror and the worker never hears about them.
 *
 * Where: on the pavements either side of the roads (not the Motorway network), more of them beside
 * shops and busy high-density homes, a few beside industry and none on empty roads. Each walks back
 * and forth along a short route of its own, keeping to one pavement round corners and across
 * junctions, and stops for a moment at each end before turning round.
 *
 * How they look: twelve figures from the art repo (the same Figures and wardrobe as the people in
 * Explore), rendered walking in the four directions with a walk cycle of eight frames and a
 * standing frame. Every frame is split into layers rendered in white: skin, hair, top, bottoms,
 * shoes, and an extra layer for a hat or a bag, plus the shadow. Each layer is tinted with the
 * person's own colours, so everyone is dressed differently. They come in an atlas of their own,
 * streamed in after first play (`atlas.ts`); until it is there, nobody is drawn.
 */
import { Container, Sprite, type Spritesheet, type Texture } from 'pixi.js';
import { BuildingKind, Density, NEIGHBOURS, type World } from '../sim/world';
import type { DepthKey } from './depth';
import { headingOf, leftOf, type Heading } from './fleet';
import type { MovingDrawable, ObjectLayerView } from './objects';
import { ViewTransform } from './orientation';
import { project, type ScreenRect } from './projection';
import { shuttle, shuttleHeading, trainPose, type Shuttle } from './vehicles';

/** How many figures the art has (`people/p00` to `people/p11`). */
export const PEOPLE_VARIANTS = 12;
/** Frames of the walk cycle (one cycle is two steps), and the standing frame after them. */
export const WALK_FRAMES = 8;
export const STAND_FRAME = 8;
/** Layers of a person, in drawing order. */
export const PERSON_LAYERS = ['shadow', 'skin', 'bottom', 'shoes', 'top', 'hair', 'extra'] as const;
export type PersonLayer = (typeof PERSON_LAYERS)[number];
/** Logical size of every person frame, and where the ground under them is (see the art repo). */
export const PERSON_FRAME = { width: 20, height: 24, groundY: 20 } as const;

/** How far from the road's centre line the pavement's middle is, in tiles (it runs 0.24 to 0.42). */
export const PAVEMENT_OFFSET = 0.33;
/** Each person keeps up to this much nearer the kerb or the verge, in tiles. */
export const PAVEMENT_JITTER = 0.04;
/** Most people on the whole map, and at most this many per road tile with a pavement. */
export const MAX_PEOPLE = 240;
export const PEOPLE_PER_TILE = 1;
/** Liveliness (see `liveliness`) that calls for one person. */
export const LIVELINESS_PER_PERSON = 2;
/** Longest route a person walks, in tiles. */
export const PERSON_ROUTE_TILES = 8;
/** Walking speed in tiles per second (sped up, as the vehicles are), slowest and fastest. */
export const PERSON_SPEED = { min: 0.14, max: 0.19 } as const;
/** Seconds a person stands at each end of their route, shortest and longest. */
export const PERSON_DWELL_S = { min: 1, max: 4 } as const;
/**
 * Metres a walk cycle (two steps) covers for each figure, from its build's leg length (1.6 legs a
 * cycle, as the art renders it), so a planted foot never slides: slim, average, sturdy, petite,
 * tall and broad, two figures each.
 */
export const STRIDE_METRES: readonly number[] = [
  1.39, 1.39, 1.448, 1.448, 1.489, 1.489, 1.316, 1.316, 1.563, 1.563, 1.514, 1.514,
];
const METRES_PER_TILE = 13;
/** People are hidden at zooms below this (they would be a few pixels high). */
export const PEOPLE_MIN_ZOOM = 0.5;

/** Skin tones, hair colours and clothes from the Explorer's palette (the art manifest). */
export const SKIN_TONES: readonly number[] = [
  0xf6dcc8, 0xf3d6c2, 0xecc2a2, 0xe0b18c, 0xd6a27c, 0xc68e66, 0xb98159, 0xa06a46, 0x8a5a3c,
  0x734a30, 0x5b3a27, 0x43291c,
];
/** Natural hair colours, black to white. */
export const HAIR_COLOURS: readonly number[] = [
  0x17110e, 0x1d1716, 0x22160f, 0x3b2619, 0x6a3f24, 0x9a4a26, 0xb5582c, 0xc99a5b, 0xe2c68f,
  0x8f8a84, 0xe8e6e1,
];
/** Dyed hair (pink, blue), worn by about one person in twenty-five. */
export const DYED_HAIR: readonly number[] = [0xd77fa1, 0x3f7fb0];
export const CLOTHES: readonly number[] = [
  0xf3f1ea, 0x2a2c30, 0x56606b, 0x2d4f8e, 0x5f86ad, 0x7fb2d6, 0x4f9a9a, 0x3f7d5c, 0xc9d6b4,
  0xc9963d, 0xf2c230, 0xe8822a, 0xb8432f, 0x9b6fc1, 0x8e5a3c, 0xd8c6a6,
];
/** Shoes are mostly dark, white or brown. */
export const SHOE_COLOURS: readonly number[] = [0x2a2c30, 0x2a2c30, 0xf3f1ea, 0x8e5a3c, 0x56606b];

/** A person's figure and the colour of each tinted layer (the shadow is never tinted). */
export interface PersonLook {
  readonly variant: number;
  readonly tints: Readonly<Record<Exclude<PersonLayer, 'shadow'>, number>>;
}

export interface PersonPlan {
  /** Road tiles walked along, back and forth. */
  readonly path: readonly number[];
  /** Which pavement: +1 the left of the path's direction, -1 the right. */
  readonly side: 1 | -1;
  /** Tiles from the pavement's middle, outwards (towards the verge) when positive. */
  readonly jitter: number;
  readonly speed: number;
  readonly dwell: number;
  /** Spreads people round their cycles (as a vehicle's slot of `of`). */
  readonly slot: number;
  readonly of: number;
  readonly look: PersonLook;
}

/** The atlas frame of a person: `people/p03_xp_05_top`. */
export function personFrame(
  variant: number,
  heading: Heading,
  frame: number,
  layer: PersonLayer,
): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `people/p${two(variant)}_${heading}_${two(frame)}_${layer}`;
}

/** A small deterministic generator (mulberry32), so a person keeps their look and route. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(list: readonly T[], r: number): T {
  return list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
}

/** A random look: a figure, a skin tone, hair, and clothes from the palette. */
export function randomPersonLook(rnd: () => number): PersonLook {
  const variant = Math.floor(rnd() * PEOPLE_VARIANTS) % PEOPLE_VARIANTS;
  const top = pick(CLOTHES, rnd());
  // Bottoms differ from the top, so an outfit never reads as one block of colour.
  let bottom = pick(CLOTHES, rnd());
  if (bottom === top) bottom = CLOTHES[(CLOTHES.indexOf(top) + 1 + Math.floor(rnd() * 15)) % 16]!;
  const hair = rnd() < 0.04 ? pick(DYED_HAIR, rnd()) : pick(HAIR_COLOURS, rnd());
  return {
    variant,
    tints: {
      skin: pick(SKIN_TONES, rnd()),
      hair,
      top,
      bottom,
      shoes: pick(SHOE_COLOURS, rnd()),
      extra: pick(CLOTHES, rnd()),
    },
  };
}

type PeopleTiles = Pick<
  World,
  'width' | 'height' | 'road' | 'motorway' | 'building' | 'density' | 'level'
>;

/** True where people can walk: a road with pavements (not the Motorway network). */
export function walkable(tiles: Pick<World, 'road' | 'motorway'>, i: number): boolean {
  return tiles.road[i] === 1 && tiles.motorway[i] !== 1;
}

/** How many people a Building beside a pavement brings out: shops most, industry least. */
function buildingLiveliness(tiles: PeopleTiles, i: number): number {
  const kind = tiles.building[i]!;
  if (kind === BuildingKind.None) return 0;
  const dense = tiles.density[i] === Density.High ? 2 : 1;
  const level = Math.max(1, tiles.level[i]!);
  if (kind === BuildingKind.Residential) return dense * level;
  if (kind === BuildingKind.Commercial) return 2 * dense * level;
  if (kind === BuildingKind.Industrial) return 0.5;
  // Services, venues, parks, landmarks and stations draw people too.
  return 1.5;
}

/** How lively a road tile's pavements are: the Buildings beside it. 0 where nobody walks. */
export function liveliness(tiles: PeopleTiles, i: number): number {
  if (!walkable(tiles, i)) return 0;
  const { width, height } = tiles;
  const x = i % width;
  const y = (i - x) / width;
  let sum = 0;
  for (const n of NEIGHBOURS) {
    const nx = x + n.x;
    const ny = y + n.y;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    sum += buildingLiveliness(tiles, ny * width + nx);
  }
  return sum;
}

/** How many people the map's pavements call for. */
export function peopleCount(pavementTiles: number, total: number): number {
  if (pavementTiles < 2 || total <= 0) return 0;
  return Math.min(
    MAX_PEOPLE,
    Math.floor(pavementTiles * PEOPLE_PER_TILE),
    Math.floor(total / LIVELINESS_PER_PERSON),
  );
}

/** The liveliness that makes a start tile certain to be taken. */
const SURE_START = 12;

/**
 * Routes and looks for everyone on the pavements. Person `n` is seeded by `n` alone and looks for
 * a start near a random point of the map, so a person keeps their look, and their route unless the
 * roads near it change. Starts are taken more readily on livelier tiles.
 */
export function planPeople(tiles: PeopleTiles): PersonPlan[] {
  const { width, height } = tiles;
  const size = width * height;
  const lively = new Float32Array(size);
  let pavements = 0;
  let total = 0;
  for (let i = 0; i < size; i++) {
    if (!walkable(tiles, i)) continue;
    pavements++;
    lively[i] = liveliness(tiles, i);
    total += lively[i]!;
  }
  const count = peopleCount(pavements, total);
  const plans: PersonPlan[] = [];
  const onPath = new Set<number>();
  for (let n = 0; plans.length < count && n < count * 4; n++) {
    const rnd = random(0x2545f491 ^ Math.imul(n + 1, 0x9e3779b1));
    const look = randomPersonLook(rnd);
    // A start: the first lively tile at or after a random point, taken more often the livelier.
    let start = -1;
    for (let tries = 0; tries < 6 && start < 0; tries++) {
      const from = Math.floor(rnd() * size);
      for (let k = 0; k < size; k++) {
        const i = (from + k) % size;
        if (lively[i]! <= 0) continue;
        if (rnd() < lively[i]! / SURE_START) start = i;
        break;
      }
    }
    if (start < 0) continue;
    const path = [start];
    onPath.clear();
    onPath.add(start);
    const want = 2 + Math.floor(rnd() * (PERSON_ROUTE_TILES - 1));
    while (path.length < want) {
      const at = path[path.length - 1]!;
      const x = at % width;
      const y = (at - x) / width;
      const next: number[] = [];
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (walkable(tiles, j) && !onPath.has(j)) next.push(j);
      }
      if (next.length === 0) break;
      const j = next[Math.floor(rnd() * next.length)]!;
      path.push(j);
      onPath.add(j);
    }
    if (path.length < 2) continue;
    plans.push({
      path,
      side: rnd() < 0.5 ? 1 : -1,
      jitter: (rnd() * 2 - 1) * PAVEMENT_JITTER,
      speed: PERSON_SPEED.min + rnd() * (PERSON_SPEED.max - PERSON_SPEED.min),
      dwell: PERSON_DWELL_S.min + rnd() * (PERSON_DWELL_S.max - PERSON_DWELL_S.min),
      slot: Math.floor(rnd() * 997),
      of: 997,
      look,
    });
  }
  return plans;
}

/** The heading of step `k` to `k + 1` of a path, in view tiles (clamped to the path). */
function stepHeading(
  path: readonly number[],
  k: number,
  width: number,
  view: ViewTransform,
): Heading {
  const i = Math.min(Math.max(k, 0), path.length - 2);
  const a = path[i]!;
  const b = path[i + 1]!;
  const va = view.cell(a % width, Math.floor(a / width));
  const vb = view.cell(b % width, Math.floor(b / width));
  return headingOf(vb.x - va.x, vb.y - va.y);
}

/**
 * Where on the road a person `progress` tiles along their path stands, in view tiles from the
 * path's centre line: on the pavement on their side of the path, whichever way they walk. Round a
 * bend they keep to the pavement, out round its outer corner or in round its inner one: at the bend
 * tile's centre they are offset across both roads at once.
 */
export function pavementOffset(
  path: readonly number[],
  progress: number,
  side: 1 | -1,
  width: number,
  view: ViewTransform,
  jitter = 0,
): { x: number; y: number } {
  const reach = (PAVEMENT_OFFSET + jitter) * side;
  const offset = (k: number): { x: number; y: number } => {
    const l = leftOf(stepHeading(path, k, width, view));
    return { x: l.x * reach, y: l.y * reach };
  };
  const k = Math.min(Math.max(Math.round(progress), 0), path.length - 1);
  const u = progress - k;
  // The steps into and out of tile k (the same at either end of the path).
  const into = offset(k - 1 < 0 ? 0 : k - 1);
  const out = offset(k > path.length - 2 ? path.length - 2 : k);
  if (into.x === out.x && into.y === out.y) return into;
  // A bend: slide on to the other road's pavement as the tile's centre nears, then off this one.
  if (u < 0) {
    const t = (u + 0.5) / 0.5;
    return { x: into.x + out.x * t, y: into.y + out.y * t };
  }
  const t = (0.5 - u) / 0.5;
  return { x: out.x + into.x * t, y: out.y + into.y * t };
}

/** Tiles walked since the shuttle cycle began, always growing (so the legs never run backwards). */
export function walked(length: number, state: Shuttle): number {
  return state.dir > 0 ? state.progress : length - 1 + (length - 1 - state.progress);
}

/** The frame to draw: the walk cycle while moving, the standing frame while waiting. */
export function walkFrame(length: number, state: Shuttle, variant = 0): number {
  if (state.turn < 1) return STAND_FRAME;
  const stride = STRIDE_METRES[variant] ?? STRIDE_METRES[0]!;
  const cycles = (walked(length, state) * METRES_PER_TILE) / stride;
  return Math.floor(cycles * WALK_FRAMES) % WALK_FRAMES;
}

/** A person drawn on the map: a container of tinted layers, depth-sorted with the objects. */
interface PersonView {
  plan: PersonPlan;
  readonly container: Container;
  readonly layers: Record<PersonLayer, Sprite>;
  moving: MovingDrawable<Container> | null;
  /** The frame drawn, to change textures only when it changes. */
  frame: string;
}

/** The parts of the object layer people are drawn in (narrow, so tests can stand in for it). */
export type PeopleObjects = Pick<ObjectLayerView, 'addMoving' | 'move' | 'removeMoving'>;

/** Re-plans at most this often while the map keeps changing. */
const REPLAN_MS = 500;

export class PeopleLayer {
  private readonly sheet: Spritesheet;
  private readonly mirror: { readonly version: number; readonly tiles: World };
  private readonly objects: PeopleObjects;
  private readonly view: ViewTransform;
  private people: PersonView[] = [];
  private plannedVersion = -1;
  private lastPlan = -Infinity;
  private shown = true;

  constructor(
    sheet: Spritesheet,
    mirror: { readonly version: number; readonly tiles: World },
    objects: PeopleObjects,
    view: ViewTransform,
  ) {
    this.sheet = sheet;
    this.mirror = mirror;
    this.objects = objects;
    this.view = view;
  }

  /** Whether the people's frames are in the sheet yet (they stream in after first play). */
  get ready(): boolean {
    return this.sheet.textures[personFrame(0, 'xp', 0, 'skin')] !== undefined;
  }

  /** People planned on the map (drawn when zoomed in far enough). */
  get count(): number {
    return this.people.length;
  }

  /** People drawn now. */
  get shownCount(): number {
    return this.shown ? this.people.length : 0;
  }

  /** Each person's figure and colours (for tests and the debug hooks). */
  get looks(): PersonLook[] {
    return this.people.map((p) => p.plan.look);
  }

  private texture(name: string): Texture | undefined {
    return this.sheet.textures[name];
  }

  private makePerson(plan: PersonPlan): PersonView {
    const container = new Container({ label: 'person' });
    const layers = {} as Record<PersonLayer, Sprite>;
    for (const layer of PERSON_LAYERS) {
      const sprite = new Sprite();
      container.addChild(sprite);
      layers[layer] = sprite;
    }
    const person: PersonView = { plan, container, layers, moving: null, frame: '' };
    this.dress(person, plan);
    return person;
  }

  /** Tints a person's layers for their look (and forgets the frame drawn). */
  private dress(person: PersonView, plan: PersonPlan): void {
    person.plan = plan;
    person.frame = '';
    for (const layer of PERSON_LAYERS) {
      const sprite = person.layers[layer];
      sprite.tint = layer === 'shadow' ? 0xffffff : plan.look.tints[layer];
      // A figure without this layer (bottoms under a dress, no hat or bag) never shows it.
      sprite.visible = this.texture(personFrame(plan.look.variant, 'xp', 0, layer)) !== undefined;
    }
  }

  private replan(): void {
    const plans = planPeople(this.mirror.tiles);
    // Keep the containers: a re-plan only re-dresses people, which is cheap.
    while (this.people.length > plans.length) {
      const person = this.people.pop()!;
      if (person.moving) this.objects.removeMoving(person.moving);
      person.container.destroy({ children: true });
    }
    for (let n = 0; n < plans.length; n++) {
      const person = this.people[n];
      if (person) this.dress(person, plans[n]!);
      else this.people.push(this.makePerson(plans[n]!));
    }
  }

  /** Puts people in or takes them out of the object layer. */
  private show(shown: boolean): void {
    if (shown === this.shown) return;
    this.shown = shown;
    for (const person of this.people) {
      if (shown || !person.moving) continue;
      this.objects.removeMoving(person.moving);
      person.moving = null;
    }
  }

  /**
   * Moves everyone to where they are at `nowMs`; with reduced motion they stand still. Nobody is
   * drawn until the people's atlas is in, or at zooms below `PEOPLE_MIN_ZOOM`.
   */
  update(nowMs: number, reducedMotion: boolean, zoom: number): void {
    if (!this.ready) return;
    if (this.mirror.version !== this.plannedVersion && nowMs - this.lastPlan >= REPLAN_MS) {
      this.plannedVersion = this.mirror.version;
      this.lastPlan = nowMs;
      this.replan();
    }
    this.show(zoom >= PEOPLE_MIN_ZOOM);
    if (!this.shown) return;
    const seconds = reducedMotion ? 0 : nowMs / 1000;
    const tiles = this.mirror.tiles;
    for (const person of this.people) {
      const { plan } = person;
      const { path } = plan;
      const state = shuttle(path.length, seconds, plan.slot, plan.of, plan.speed, plan.dwell);
      const pose = trainPose(tiles, path, state.progress, 'road', this.view);
      const off = pavementOffset(
        path,
        state.progress,
        plan.side,
        tiles.width,
        this.view,
        plan.jitter,
      );
      const heading = shuttleHeading(pose.heading, state);
      const frame = reducedMotion ? STAND_FRAME : walkFrame(path.length, state, plan.look.variant);
      this.place(
        person,
        heading,
        frame,
        pose.x + off.x,
        pose.y + off.y,
        pose.z,
        pose.lift,
        pose.key,
      );
    }
  }

  private place(
    person: PersonView,
    heading: Heading,
    frame: number,
    x: number,
    y: number,
    z: number,
    lift: number,
    key: DepthKey,
  ): void {
    const variant = person.plan.look.variant;
    const id = `${variant}${heading}${frame}`;
    if (person.frame !== id) {
      person.frame = id;
      for (const layer of PERSON_LAYERS) {
        const sprite = person.layers[layer];
        if (!sprite.visible) continue;
        const texture = this.texture(personFrame(variant, heading, frame, layer));
        if (!texture) continue;
        sprite.texture = texture;
        sprite.anchor.copyFrom(
          texture.defaultAnchor ?? { x: 0.5, y: PERSON_FRAME.groundY / PERSON_FRAME.height },
        );
      }
    }
    // Poses are tile centres; vehicles add half a tile because their sprites stand on the tile's
    // bottom corner, but a person stands on their own feet.
    const ground = project(x, y, z);
    const sx = ground.sx;
    const sy = ground.sy - lift;
    person.container.position.set(sx, sy);
    const bounds: ScreenRect = {
      x: sx - PERSON_FRAME.width / 2,
      y: sy - PERSON_FRAME.groundY,
      width: PERSON_FRAME.width,
      height: PERSON_FRAME.height,
    };
    if (!person.moving) person.moving = this.objects.addMoving(person.container, key, bounds);
    else this.objects.move(person.moving, key, bounds);
  }

  destroy(): void {
    for (const person of this.people) {
      if (person.moving) this.objects.removeMoving(person.moving);
      person.container.destroy({ children: true });
    }
    this.people = [];
  }
}
