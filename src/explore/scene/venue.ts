/**
 * Draws the big rooms (`venues.ts`) round their plan: the big top's striped canvas, king poles and
 * sawdust ring; the stadium's pitch, goals, stands, roofs and floodlights; the rink's ice and
 * boards; the windmill's brick tower, beams and millstones; the observation gallery's glass. Their
 * stepped stands are drawn step by step, the seats on them instanced, and a crowd too big to be
 * Visitors sits in them as instanced figures that jump up when their side scores. The show on
 * each is played by `shows.ts`.
 */
import {
  BackSide,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Shape,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InteriorPlan, Item } from '../interiors';
import type { ExplorerManifest } from '../manifest';
import { iceDistance, tierSeats, TIER_SEAT, type Fan, type Ice, type Tiers } from '../venues';
import { BALL, BOX, canvasTexture, CYL, floorTexture, ROD, type Kit, type Mats } from './interior';
import type { ModelLibrary } from './models';
import { createShow, type ShowRig } from './shows';

/** What a show's performers are made from: the Explorer's art (Pedestrian bodies). */
export interface VenueExtras {
  readonly art: ExplorerManifest;
  readonly library: ModelLibrary;
  readonly materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial };
}

export interface VenueRig {
  readonly materials: Material[];
  readonly textures: Texture[];
  update(time: number, reduced: boolean): void;
  dispose(): void;
}

const NONE: VenueRig = { materials: [], textures: [], update() {}, dispose() {} };

const std = (colour: number, rough = 0.7, metal = 0, extra: Partial<MeshStandardMaterial> = {}) =>
  Object.assign(
    new MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal }),
    extra,
  );

/** A ring sector lying flat, `h` high: radii r0 to r1, angles a0 to a1 (0 is +z). */
export function sectorGeometry(
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  h: number,
): BufferGeometry {
  const n = Math.max(2, Math.ceil(((a1 - a0) * r1) / 0.6));
  const shape = new Shape();
  // Shape (u, v) lies as (x, -z) once turned flat, so angle a is at (sin a, -cos a).
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    const p = [Math.sin(a) * r1, -Math.cos(a) * r1] as const;
    if (k === 0) shape.moveTo(p[0], p[1]);
    else shape.lineTo(p[0], p[1]);
  }
  for (let k = n; k >= 0; k--) {
    const a = a0 + ((a1 - a0) * k) / n;
    shape.lineTo(Math.sin(a) * r0, -Math.cos(a) * r0);
  }
  const g = new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** The pieces a stand's step is cut into round its aisles and ways through: [from, to] along it. */
function spans(
  lo: number,
  hi: number,
  cuts: readonly (readonly [number, number])[],
): [number, number][] {
  const sorted = [...cuts].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = lo;
  for (const [c0, c1] of sorted) {
    if (c1 <= at) continue;
    if (c0 > at) out.push([at, Math.min(c0, hi)]);
    at = Math.max(at, c1);
    if (at >= hi) break;
  }
  if (at < hi) out.push([at, hi]);
  return out.filter(([a, b]) => b - a > 0.01);
}

/** Draws a stand's steps (and its stairs' half steps) into the kit. */
function drawTiers(kit: Kit, t: Tiers, step: Material, nosing: Material, wallR?: number): void {
  const id = new Matrix4();
  const top = t.rows * t.rise;
  if (t.shape === 'line') {
    const acrossX = t.toward === '+z' || t.toward === '-z';
    const lo = acrossX ? t.x0 : t.z0;
    const hi = acrossX ? t.x1 : t.z1;
    const total = acrossX ? t.z1 - t.z0 : t.x1 - t.x0;
    const place = (d0: number, d1: number, a0: number, a1: number, h: number, m: Material) => {
      const dm = (d0 + d1) / 2;
      const am = (a0 + a1) / 2;
      const dd = d1 - d0;
      const da = a1 - a0;
      let x: number;
      let z: number;
      switch (t.toward) {
        case '+x':
          x = t.x1 - dm;
          z = am;
          break;
        case '-x':
          x = t.x0 + dm;
          z = am;
          break;
        case '+z':
          x = am;
          z = t.z1 - dm;
          break;
        default:
          x = am;
          z = t.z0 + dm;
      }
      if (acrossX) kit.put(m, BOX, id, x, h / 2, z, 0, da, h, dd);
      else kit.put(m, BOX, id, x, h / 2, z, 0, dd, h, da);
    };
    const cuts = t.aisles.map((a) => [a - 0.55, a + 0.55] as const);
    for (let row = 0; row < t.rows; row++) {
      const h = (row + 1) * t.rise;
      for (const [a0, a1] of spans(lo, hi, cuts)) {
        place(row * t.run, (row + 1) * t.run, a0, a1, h, step);
        place(row * t.run, row * t.run + 0.05, a0, a1, h + 0.012, nosing);
      }
    }
    if (total > t.rows * t.run + 0.01) place(t.rows * t.run, total, lo, hi, top, step);
    for (const a of t.aisles)
      for (let k = 0; k < t.rows * 2; k++) {
        const h = Math.min(top, (k + 1) * (t.rise / 2));
        place((k * t.run) / 2, ((k + 1) * t.run) / 2, a - 0.55, a + 0.55, h, step);
        place((k * t.run) / 2, (k * t.run) / 2 + 0.06, a - 0.55, a + 0.55, h + 0.012, nosing);
      }
    return;
  }
  const outer = wallR ?? t.r0 + t.rows * t.run;
  for (let row = 0; row <= t.rows; row++) {
    const r0 = t.r0 + row * t.run;
    const r1 = row === t.rows ? outer : r0 + t.run;
    if (r1 <= r0) continue;
    const h = Math.min(top, (row + 1) * t.rise);
    const cuts: [number, number][] = [];
    for (const [g, half] of t.gaps) cuts.push([g - half, g + half]);
    if (row < t.rows) for (const a of t.aisles) cuts.push([a - 0.55 / r0, a + 0.55 / r0]);
    // Angles round from -π; cuts wrapping past ±π are split.
    const fixed: [number, number][] = [];
    for (const [c0, c1] of cuts) {
      const a = ((((c0 + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      const b = a + (c1 - c0);
      if (b > Math.PI) {
        fixed.push([a, Math.PI], [-Math.PI, b - Math.PI * 2]);
      } else fixed.push([a, b]);
    }
    for (const [a0, a1] of spans(-Math.PI, Math.PI, fixed)) {
      kit.put(step, sectorGeometry(r0, r1, a0, a1, h), id, t.cx, 0, t.cz);
      if (row < t.rows)
        kit.put(nosing, sectorGeometry(r0, r0 + 0.05, a0, a1, h + 0.012), id, t.cx, 0, t.cz);
    }
  }
  for (const a of t.aisles)
    for (let k = 0; k < t.rows * 2; k++) {
      const r0 = t.r0 + (k * t.run) / 2;
      const h = (k + 1) * (t.rise / 2);
      const half = 0.55 / (t.r0 + (k * t.run) / 2);
      kit.put(step, sectorGeometry(r0, r0 + t.run / 2, a - half, a + half, h), id, t.cx, 0, t.cz);
      kit.put(
        nosing,
        sectorGeometry(r0, r0 + 0.06, a - half, a + half, h + 0.012),
        id,
        t.cx,
        0,
        t.cz,
      );
    }
}

/** A seat on a step: pan, back and stand, facing +z, its pan `TIER_SEAT` up. */
function seatGeometry(kind: 'plastic' | 'cushion'): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, rx = 0) => {
    const g = new BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    parts.push(g);
  };
  if (kind === 'plastic') {
    box(0, TIER_SEAT - 0.03, 0.02, 0.44, 0.05, 0.4);
    box(0, TIER_SEAT + 0.22, -0.2, 0.44, 0.42, 0.05, -0.12);
    box(0, TIER_SEAT / 2 - 0.03, -0.1, 0.06, TIER_SEAT - 0.06, 0.06);
  } else {
    box(0, TIER_SEAT - 0.06, 0.02, 0.5, 0.12, 0.42);
    box(0, TIER_SEAT + 0.2, -0.2, 0.5, 0.42, 0.1, -0.1);
    box(0, (TIER_SEAT - 0.1) / 2, -0.05, 0.42, TIER_SEAT - 0.1, 0.3);
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  for (const p of parts) p.dispose();
  return g;
}

/** Instanced seats on every seat place of the stands; `colour` picks each one's colour. */
function seatsOf(
  root: Group,
  tiers: readonly Tiers[],
  kind: 'plastic' | 'cushion',
  colour: (t: Tiers, k: number) => number,
): { materials: Material[] } {
  const all: { x: number; y: number; z: number; yaw: number; t: Tiers }[] = [];
  for (const t of tiers) for (const s of tierSeats(t)) all.push({ ...s, t });
  if (all.length === 0) return { materials: [] };
  const material = std(0xffffff, kind === 'plastic' ? 0.45 : 0.85);
  const mesh = new InstancedMesh(seatGeometry(kind), material, all.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const c = new Color();
  all.forEach((s, k) => {
    m.compose(
      new Vector3(s.x, s.y, s.z),
      q.setFromAxisAngle(new Vector3(0, 1, 0), s.yaw),
      new Vector3(1, 1, 1),
    );
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, c.setHex(colour(s.t, k)));
  });
  mesh.receiveShadow = true;
  mesh.name = 'seats';
  root.add(mesh);
  return { materials: [material] };
}

/** A seated spectator, in parts by colour: shirt, skin (head and hands), legs, hair. */
function fanParts(): {
  shirt: BufferGeometry;
  skin: BufferGeometry;
  legs: BufferGeometry;
  hair: BufferGeometry;
} {
  const at = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0) => {
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    return g.index ? g.toNonIndexed() : g;
  };
  const hip = TIER_SEAT + 0.08;
  const merge = (list: BufferGeometry[]) => mergeGeometries(list)!;
  const shirt = merge([
    at(new CapsuleGeometry(0.16, 0.3, 3, 10), 0, hip + 0.3, -0.06, -0.08),
    at(new CapsuleGeometry(0.05, 0.26, 2, 6), 0.21, hip + 0.3, 0.02, 0.5, 0.15),
    at(new CapsuleGeometry(0.05, 0.26, 2, 6), -0.21, hip + 0.3, 0.02, 0.5, -0.15),
  ]);
  const skin = merge([
    at(new SphereGeometry(0.105, 12, 9), 0, hip + 0.66, -0.04),
    at(new SphereGeometry(0.045, 6, 5), 0.13, hip + 0.06, 0.24),
    at(new SphereGeometry(0.045, 6, 5), -0.13, hip + 0.06, 0.24),
  ]);
  const legs = merge([
    at(new CapsuleGeometry(0.075, 0.34, 2, 8), 0.1, hip - 0.02, 0.16, Math.PI / 2),
    at(new CapsuleGeometry(0.075, 0.34, 2, 8), -0.1, hip - 0.02, 0.16, Math.PI / 2),
    at(new CapsuleGeometry(0.06, 0.36, 2, 8), 0.1, hip - 0.25, 0.36),
    at(new CapsuleGeometry(0.06, 0.36, 2, 8), -0.1, hip - 0.25, 0.36),
    at(new BoxGeometry(0.1, 0.07, 0.24), 0.1, 0.04, 0.42),
    at(new BoxGeometry(0.1, 0.07, 0.24), -0.1, 0.04, 0.42),
  ]);
  const hair = merge([
    at(
      new SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      0,
      hip + 0.675,
      -0.055,
      -0.25,
    ),
  ]);
  return { shirt, skin, legs, hair };
}

const SKINS = [0xf2d3b8, 0xe0b48f, 0xc68c5d, 0x8d5a36, 0x5c3920, 0xf7dcc8];
const HAIRS = [0x2a1d14, 0x4a3020, 0x7a5532, 0xc9a25a, 0x1b1b1b, 0x9a9a9a, 0xa0522d];
const CLOTHES = [
  0x2d4f8e, 0xd33b2c, 0x3f7d5c, 0xf2c230, 0xf3f1ea, 0x2a2c30, 0x9b6fc1, 0xe8822a, 0x5f86ad,
];
const TROUSERS = [0x22252b, 0x2d3f5e, 0x4b4f55, 0x6b5a45, 0x1e2a3a];

/** The drawn crowd: each fan four instanced parts, and their excitement (jumping, a wave). */
class FanCrowd {
  readonly meshes: InstancedMesh[] = [];
  readonly materials: Material[] = [];
  private readonly fans: readonly Fan[];
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly one = new Vector3(1, 1, 1);
  private readonly p = new Vector3();
  /** Who is jumping (a side's fans, -1 none) until when; a wave's start. */
  cheer: { side: number; until: number } = { side: -1, until: 0 };
  wave = -100;
  private moving = true;

  constructor(root: Group, fans: readonly Fan[], kits?: readonly [number, number]) {
    this.fans = fans;
    const parts = fanParts();
    const c = new Color();
    const make = (g: BufferGeometry, pick: (f: Fan, k: number) => number, rough: number) => {
      const mat = std(0xffffff, rough);
      this.materials.push(mat);
      const mesh = new InstancedMesh(g, mat, fans.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      fans.forEach((f, k) => mesh.setColorAt(k, c.setHex(pick(f, k))));
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      root.add(mesh);
      this.meshes.push(mesh);
    };
    const pick = (list: readonly number[], v: number) =>
      list[Math.floor(v * list.length) % list.length]!;
    make(
      parts.shirt,
      (f) =>
        kits && (f.tone * 7919) % 1 < 0.75 ? kits[f.side]! : pick(CLOTHES, (f.tone * 31) % 1),
      0.85,
    );
    make(parts.skin, (f) => pick(SKINS, (f.tone * 13) % 1), 0.6);
    make(parts.legs, (f) => pick(TROUSERS, (f.tone * 17) % 1), 0.9);
    make(parts.hair, (f) => pick(HAIRS, (f.tone * 23) % 1), 0.8);
    this.update(0, false);
  }

  update(time: number, reduced: boolean): void {
    const cheering = time < this.cheer.until;
    const waving = time - this.wave < 14;
    if (!cheering && !waving && !this.moving) return;
    this.moving = cheering || waving;
    this.fans.forEach((f, k) => {
      let lift = 0;
      if (!reduced) {
        if (cheering && f.side === this.cheer.side)
          lift = 0.28 * Math.abs(Math.sin(time * 7 + f.tone * 40)) + 0.1;
        if (waving) {
          // A Mexican wave round the ground: by the fan's bearing from the middle.
          const a = Math.atan2(f.x - 36, f.z - 52);
          const front = ((time - this.wave) * 0.9) % (Math.PI * 2);
          const d = Math.abs(((a + Math.PI - front + Math.PI * 4) % (Math.PI * 2)) - Math.PI);
          if (d < 0.35) lift = Math.max(lift, 0.32 * (1 - d / 0.35));
        }
      }
      this.p.set(f.x, f.y + lift, f.z);
      this.m.compose(this.p, this.q.setFromAxisAngle(this.up, f.yaw), this.one);
      for (const mesh of this.meshes) mesh.setMatrixAt(k, this.m);
    });
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
  }
}

/** Builds a venue's walls, stands, seats, crowd and show into `root` (and `kit`). */
export function buildVenue(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  mats: Mats,
  seed: number,
  extras?: VenueExtras,
): VenueRig {
  const show = plan.show;
  if (!show && !plan.tiers && plan.round === undefined && !plan.open) return NONE;
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const disposers: (() => void)[] = [];
  const own = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const tex = (t: Texture): Texture => {
    textures.push(t);
    return t;
  };
  const id = new Matrix4();
  const box = (
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
  ) => kit.put(m, BOX, id, x, y, z, yaw, w, h, d);
  const cyl = (m: Material, x: number, y: number, z: number, r: number, h: number) =>
    kit.put(m, CYL, id, x, y, z, 0, r * 2, h, r * 2);
  const W = plan.width;
  const D = plan.depth;
  const H = plan.height;
  const cx = W / 2;
  const cz = D / 2;

  // A round floor for a round room.
  if (plan.round !== undefined) {
    const f = floorTexture(plan.floor, plan.accent, seed);
    tex(f.map);
    f.map.repeat.set((plan.round * 2) / f.metres, (plan.round * 2) / f.metres);
    const floor = new Mesh(
      new CircleGeometry(plan.round + 0.3, 72),
      own(new MeshStandardMaterial({ map: f.map, roughness: f.rough })),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0.001, cz);
    floor.receiveShadow = true;
    root.add(floor);
  }

  // The stands: concrete steps (painted in a tent), their nosings picked out.
  const stepMat = own(std(show?.kind === 'circus' ? 0x3a1f2b : 0x9ea3a8, 0.9));
  const nosing = own(
    std(show?.kind === 'circus' ? 0xc9a24a : 0xf2c230, 0.5, show?.kind === 'circus' ? 0.6 : 0),
  );
  for (const t of plan.tiers ?? [])
    drawTiers(kit, t, stepMat, nosing, plan.round !== undefined ? plan.round : undefined);

  let crowd: FanCrowd | null = null;
  const kits: readonly [number, number] = [0x1f4fa8, 0xc8202f];
  if (plan.tiers) {
    const seatMats = seatsOf(
      root,
      plan.tiers,
      show?.kind === 'circus' ? 'cushion' : 'plastic',
      (t, k) => {
        if (show?.kind === 'circus') return 0x9b1b2a;
        if (show?.kind === 'football') {
          // Each side's seats in its colours, the club's initials picked out in white.
          const left = t.shape === 'line' && t.toward === '+x';
          return k % 23 === 0 ? 0xf3f1ea : left ? kits[0] : kits[1];
        }
        return 0x2d4f8e;
      },
    );
    materials.push(...seatMats.materials);
  }
  if (plan.fans && plan.fans.length > 0) {
    crowd = new FanCrowd(root, plan.fans, show?.kind === 'football' ? kits : undefined);
    materials.push(...crowd.materials);
    const c = crowd;
    disposers.push(() => c.dispose());
  }

  const lights: Object3D[] = [];
  const addLight = (l: Object3D) => {
    lights.push(l);
    root.add(l);
  };

  switch (show?.kind) {
    case 'circus':
      bigTop(plan, root, kit, mats, own, tex, addLight, show);
      break;
    case 'football':
      stadium(plan, root, kit, own, tex, addLight, show.pitch);
      break;
    case 'skating':
      rink(plan, root, kit, own, tex, addLight, show.ice);
      break;
    case 'mill':
      mill(plan, root, kit, mats, own, tex, addLight);
      break;
    case 'gallery':
      gallery(plan, root, kit, mats, own, addLight);
      break;
    default:
  }
  void box;
  void cyl;
  void H;

  // The show: acts, a match, skaters, the mill turning.
  let rig: ShowRig | null = null;
  if (show) {
    rig = createShow(plan, root, seed, extras, {
      cheer: (side, until) => {
        if (crowd) crowd.cheer = { side, until };
      },
      wave: (at) => {
        if (crowd) crowd.wave = at;
      },
    });
    materials.push(...rig.materials);
  }

  return {
    materials,
    textures,
    update(time, reduced) {
      rig?.update(time, reduced);
      crowd?.update(time, reduced);
    },
    dispose() {
      rig?.dispose();
      for (const d of disposers) d();
      for (const l of lights) l.removeFromParent();
    },
  };
}

type Own = <T extends Material>(m: T) => T;
type Tex = (t: Texture) => Texture;

/** Red and cream stripes round the canvas, `n` of each. */
function stripes(n: number, a: string, b: string): Texture {
  return canvasTexture(512, (g, s) => {
    for (let k = 0; k < n * 2; k++) {
      g.fillStyle = k % 2 === 0 ? a : b;
      g.fillRect((k * s) / (n * 2), 0, s / (n * 2) + 1, s);
    }
    // A little weave and weathering.
    for (let k = 0; k < 4000; k++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.04})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });
}

function bigTop(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  mats: Mats,
  own: Own,
  tex: Tex,
  light: (l: Object3D) => void,
  show: Extract<NonNullable<InteriorPlan['show']>, { kind: 'circus' }>,
): void {
  const id = new Matrix4();
  const W = plan.width;
  const D = plan.depth;
  const R = plan.round ?? W / 2;
  const cx = W / 2;
  const cz = D / 2;
  const wallH = 4.6;
  // The side wall and the roof's canvas, seen from inside: red and cream.
  const wallTex = tex(stripes(24, '#c8202f', '#f3ead6'));
  wallTex.repeat.set(1, 1);
  const wall = new Mesh(
    new CylinderGeometry(R, R, wallH, 96, 1, true),
    own(std(0xffffff, 0.92, 0, { map: wallTex, side: BackSide })),
  );
  wall.position.set(cx, wallH / 2, cz);
  wall.receiveShadow = true;
  root.add(wall);
  const roofTex = tex(stripes(24, '#c8202f', '#f3ead6'));
  const roofH = plan.height - wallH;
  const roof = new Mesh(
    new CylinderGeometry(1.2, R, roofH, 96, 6, true),
    own(std(0xffffff, 0.92, 0, { map: roofTex, side: BackSide })),
  );
  roof.position.set(cx, wallH + roofH / 2, cz);
  root.add(roof);
  // The crown at the top of the king poles, closing the canvas.
  const crown = new Mesh(
    new CircleGeometry(1.25, 32).rotateX(Math.PI / 2),
    own(std(0xc8202f, 0.9)),
  );
  crown.position.set(cx, plan.height - 0.01, cz);
  root.add(crown);
  // A scalloped navy and gold valance round the top of the wall.
  const navy = own(std(0x1d2b5a, 0.8));
  const gold = own(std(0xd8a93a, 0.45, 0.4));
  const band = new Mesh(new CylinderGeometry(R - 0.05, R - 0.05, 0.6, 96, 1, true), navy);
  (band.material as MeshStandardMaterial).side = BackSide;
  band.position.set(cx, wallH - 0.3, cz);
  root.add(band);
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    const flag = new ConeGeometry(0.32, 0.5, 3);
    flag.rotateX(Math.PI);
    kit.put(
      gold,
      flag,
      id,
      cx + Math.sin(a) * (R - 0.12),
      wallH - 0.85,
      cz + Math.cos(a) * (R - 0.12),
      a,
    );
    flag.dispose();
  }
  // The king poles, and strings of bulbs from their tops down to the wall.
  const pole = own(std(0xd9d2c4, 0.4, 0.5));
  for (const sx of [-1, 1]) {
    kit.put(
      pole,
      CYL,
      id,
      cx + sx * (show.ring.r + 0.8),
      plan.height / 2,
      show.ring.z,
      0,
      0.32,
      plan.height,
      0.32,
    );
    kit.put(gold, CYL, id, cx + sx * (show.ring.r + 0.8), 0.25, show.ring.z, 0, 0.6, 0.5, 0.6);
  }
  const bulb = own(
    new MeshStandardMaterial({ color: 0x000000, emissive: 0xffd27a, emissiveIntensity: 2.4 }),
  );
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    for (let j = 1; j < 12; j++) {
      const t = j / 12;
      const r = 1.3 + (R - 1.5) * t;
      const y = plan.height - 0.3 - roofH * t - 0.25 * Math.sin(Math.PI * t);
      kit.put(bulb, BALL, id, cx + Math.sin(a) * r, y, cz + Math.cos(a) * r, 0, 0.09, 0.09, 0.09);
    }
  }
  // The ring: sawdust inside a padded kerb, red and gold.
  const sawdust = tex(
    canvasTexture(256, (g, s) => {
      g.fillStyle = '#d9b77a';
      g.fillRect(0, 0, s, s);
      for (let k = 0; k < 9000; k++) {
        const v = 150 + Math.random() * 80;
        g.fillStyle = `rgba(${v},${v * 0.78},${v * 0.45},0.5)`;
        g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1);
      }
    }),
  );
  sawdust.repeat.set(4, 4);
  const ringFloor = new Mesh(
    new CircleGeometry(show.ring.r, 64),
    own(std(0xffffff, 1, 0, { map: sawdust })),
  );
  ringFloor.rotation.x = -Math.PI / 2;
  ringFloor.position.set(show.ring.x, 0.02, show.ring.z);
  ringFloor.receiveShadow = true;
  root.add(ringFloor);
  const kerb = new TorusGeometry(show.ring.r + 0.18, 0.2, 10, 72);
  kerb.rotateX(Math.PI / 2);
  kit.put(mats.red, kerb, id, show.ring.x, 0.2, show.ring.z);
  kerb.dispose();
  const trim = new TorusGeometry(show.ring.r + 0.18, 0.05, 6, 72);
  trim.rotateX(Math.PI / 2);
  kit.put(gold, trim, id, show.ring.x, 0.38, show.ring.z);
  trim.dispose();
  // The ring's floor beyond the kerb to the front row: dark boards.
  // The artistes' way in: a velvet curtain under the band's stand.
  const velvet = own(std(0x7a0f1c, 0.95));
  const backZ = cz + R - 0.25;
  box3(kit, velvet, cx, 2.2, backZ, 4.6, 4.4, 0.15);
  box3(kit, gold, cx, 4.5, backZ - 0.1, 5, 0.3, 0.3);
  box3(kit, mats.darkWood, cx, 4.9, backZ - 0.8, 5, 0.12, 1.8);
  for (const sx of [-2.3, 2.3]) box3(kit, gold, cx + sx, 2.3, backZ - 0.1, 0.18, 4.6, 0.18);
  // The doorway the Explorer came in by: a lit tent flap.
  const flap = own(
    new MeshStandardMaterial({
      color: 0xf4ead2,
      emissive: 0xfff2cc,
      emissiveIntensity: 0.55,
      side: DoubleSide,
    }),
  );
  box3(kit, flap, cx, 1.4, 0.05, 2.1, 2.8, 0.02);
  box3(kit, gold, cx, 2.9, 0.12, 2.6, 0.2, 0.12);
  // The high wire's poles and platforms; the trapeze rig's beams under the roof.
  const steel = own(std(0xc0c4c8, 0.35, 0.8));
  const w = show.wire;
  for (const x of [w.x0, w.x1]) {
    kit.put(steel, CYL, id, x, w.h / 2, w.z, 0, 0.12, w.h, 0.12);
    kit.put(mats.darkWood, CYL, id, x, w.h - 0.05, w.z, 0, 1.0, 0.1, 1.0);
    kit.put(gold, CYL, id, x, w.h + 0.45, w.z, 0, 1.0, 0.02, 1.0);
    // Guy lines down to the ring's kerb.
    const dir = Math.sign(x - show.ring.x);
    const gx = show.ring.x + dir * (show.ring.r + 0.1);
    const len = Math.hypot(gx - x, w.h);
    const guy = new CylinderGeometry(0.012, 0.012, len, 4);
    guy.rotateZ(Math.atan2(gx - x, w.h) * -1);
    kit.put(steel, guy, id, (x + gx) / 2, w.h / 2, w.z, 0);
    guy.dispose();
  }
  const wireLen = w.x1 - w.x0;
  kit.put(steel, ROD, id, (w.x0 + w.x1) / 2, w.h, w.z, 0, wireLen, 0.02, 0.02);
  // A safety net under the trapezes.
  const netW = show.trapeze.gap + 6;
  const netGrid = tex(
    canvasTexture(
      64,
      (g, s) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.strokeRect(0, 0, s, s);
      },
      false,
    ),
  );
  netGrid.repeat.set(netW / 0.3, 4 / 0.3);
  const net = own(
    new MeshStandardMaterial({
      color: 0xf3f1ea,
      roughness: 0.9,
      alphaMap: netGrid,
      alphaTest: 0.5,
      side: DoubleSide,
    }),
  );
  const netMesh = new Mesh(new PlaneGeometry(netW, 4).rotateX(-Math.PI / 2), net);
  netMesh.position.set(show.trapeze.x, 2.4, show.trapeze.z);
  root.add(netMesh);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      kit.put(
        steel,
        CYL,
        id,
        show.trapeze.x + sx * (show.trapeze.gap / 2 + 3),
        1.2,
        show.trapeze.z + sz * 2,
        0,
        0.06,
        2.4,
        0.06,
      );
  kit.put(
    steel,
    ROD,
    id,
    show.trapeze.x,
    show.trapeze.h + 0.1,
    show.trapeze.z,
    0,
    show.trapeze.gap + 2,
    0.12,
    0.12,
  );
  // Lights: warm and low round the tent, and spotlights on the ring.
  const fill = new PointLight(0xffd9a8, 30, 40, 1.4);
  fill.position.set(cx, plan.height - 2, cz);
  light(fill);
  for (const [x, z] of [
    [cx - 9, cz - 9],
    [cx + 9, cz - 9],
    [cx, cz + 11],
  ] as const) {
    const s = new SpotLight(0xfff1d6, 160, 40, 0.42, 0.45, 1.3);
    s.position.set(x, plan.height - 3, z);
    s.target.position.set(show.ring.x, 0, show.ring.z);
    light(s);
    light(s.target);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const p = new PointLight(0xffc98a, 6, 14, 1.6);
    p.position.set(cx + Math.sin(a) * (R - 2.5), 3.6, cz + Math.cos(a) * (R - 2.5));
    light(p);
  }
}

function box3(
  kit: Kit,
  m: Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw = 0,
): void {
  kit.put(m, BOX, new Matrix4(), x, y, z, yaw, w, h, d);
}

/** Grass mown in stripes, the pitch's markings drawn on. */
function pitchTexture(w: number, l: number): Texture {
  const px = 18;
  return canvasTexture(1024, (g, s) => {
    const sx = s / w;
    const sz = s / l;
    const stripes = 12;
    for (let k = 0; k < stripes; k++) {
      g.fillStyle = k % 2 === 0 ? '#3f8f3a' : '#4aa043';
      g.fillRect(0, (k * s) / stripes, s, s / stripes + 1);
    }
    for (let k = 0; k < 20000; k++) {
      g.fillStyle = `rgba(20,60,10,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * s, Math.random() * s, 1, 2);
    }
    g.strokeStyle = '#f6f6f2';
    g.lineWidth = Math.max(2, 0.12 * sx);
    const m = 1.2;
    const rect = (x: number, z: number, ww: number, ll: number) =>
      g.strokeRect(x * sx, z * sz, ww * sx, ll * sz);
    rect(m, m, w - 2 * m, l - 2 * m);
    g.beginPath();
    g.moveTo(m * sx, (l / 2) * sz);
    g.lineTo((w - m) * sx, (l / 2) * sz);
    g.stroke();
    g.beginPath();
    g.ellipse((w / 2) * sx, (l / 2) * sz, 6 * sx, 6 * sz, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#f6f6f2';
    g.beginPath();
    g.ellipse((w / 2) * sx, (l / 2) * sz, 0.25 * sx, 0.25 * sz, 0, 0, Math.PI * 2);
    g.fill();
    for (const end of [0, 1]) {
      const z0 = end === 0 ? m : l - m;
      const dir = end === 0 ? 1 : -1;
      const box = (ww: number, dd: number) => {
        const zz = dir > 0 ? z0 : z0 - dd;
        rect(w / 2 - ww / 2, zz, ww, dd);
      };
      box(Math.min(w - 4, 26), 10);
      box(11, 3.6);
      g.beginPath();
      g.ellipse((w / 2) * sx, (z0 + dir * 7.5) * sz, 0.22 * sx, 0.22 * sz, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(
        (w / 2) * sx,
        (z0 + dir * 7.5) * sz,
        6 * sx,
        6 * sz,
        0,
        dir > 0 ? 0.65 : Math.PI + 0.65,
        dir > 0 ? Math.PI - 0.65 : Math.PI * 2 - 0.65,
      );
      g.stroke();
    }
    void px;
  });
}

function stadium(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  own: Own,
  tex: Tex,
  light: (l: Object3D) => void,
  pitch: { x0: number; x1: number; z0: number; z1: number },
): void {
  const id = new Matrix4();
  const W = plan.width;
  const D = plan.depth;
  const pw = pitch.x1 - pitch.x0;
  const pl = pitch.z1 - pitch.z0;
  // The grass runs out past the lines to the hoardings.
  const grass = tex(pitchTexture(pw, pl));
  const turf = new Mesh(new BoxGeometry(pw, 0.04, pl), own(std(0xffffff, 0.95, 0, { map: grass })));
  turf.position.set((pitch.x0 + pitch.x1) / 2, 0.03, (pitch.z0 + pitch.z1) / 2);
  turf.receiveShadow = true;
  root.add(turf);
  const apron = new Mesh(new BoxGeometry(pw + 4, 0.03, pl + 4.6), own(std(0x3f8f3a, 0.95)));
  apron.position.set(turf.position.x, 0.012, turf.position.z);
  apron.receiveShadow = true;
  root.add(apron);
  // The goals: posts, crossbar, the net's frame and the net.
  const white = own(std(0xf8f8f5, 0.35));
  const netMat = own(
    new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      transparent: true,
      opacity: 0.55,
      side: DoubleSide,
      alphaMap: tex(
        canvasTexture(
          128,
          (g, s) => {
            g.fillStyle = '#000';
            g.fillRect(0, 0, s, s);
            g.strokeStyle = '#fff';
            g.lineWidth = 3;
            for (let k = 0; k <= 8; k++) {
              g.beginPath();
              g.moveTo((k * s) / 8, 0);
              g.lineTo((k * s) / 8, s);
              g.moveTo(0, (k * s) / 8);
              g.lineTo(s, (k * s) / 8);
              g.stroke();
            }
          },
          false,
        ),
      ),
    }),
  );
  const gw = 7.32 * 0.82;
  const gh = 2.44;
  const gd = 1.8;
  const mid = (pitch.x0 + pitch.x1) / 2;
  for (const [z, dir] of [
    [pitch.z0 + 1.2, -1],
    [pitch.z1 - 1.2, 1],
  ] as const) {
    for (const sx of [-1, 1])
      kit.put(white, CYL, id, mid + (sx * gw) / 2, gh / 2, z, 0, 0.12, gh, 0.12);
    kit.put(white, ROD, id, mid, gh, z, 0, gw + 0.12, 0.12, 0.12);
    for (const sx of [-1, 1]) {
      const back = new CylinderGeometry(0.03, 0.03, Math.hypot(gd, gh), 6);
      back.rotateX(dir * Math.atan2(gd, gh));
      kit.put(white, back, id, mid + (sx * gw) / 2, gh / 2, z + (dir * gd) / 2);
      back.dispose();
    }
    const top = new Mesh(new BoxGeometry(gw, 0.01, gd), netMat);
    top.position.set(mid, gh - 0.02, z + (dir * gd) / 2);
    root.add(top);
    const backNet = new Mesh(new BoxGeometry(gw, 0.01, Math.hypot(gd, gh)), netMat);
    backNet.rotation.x = Math.PI / 2 - dir * Math.atan2(gd, gh) * -1;
    backNet.rotation.x = dir > 0 ? Math.atan2(gh, gd) : -Math.atan2(gh, gd);
    backNet.position.set(mid, gh / 2, z + (dir * gd) / 2);
    root.add(backNet);
    for (const sx of [-1, 1]) {
      const side = new Mesh(new BoxGeometry(0.01, gh, gd), netMat);
      side.position.set(mid + (sx * gw) / 2, gh / 2, z + (dir * gd) / 2);
      root.add(side);
    }
  }
  // Corner flags.
  const flag = own(std(0xf2c230, 0.6, 0, { side: DoubleSide }));
  for (const x of [pitch.x0 + 1.2, pitch.x1 - 1.2])
    for (const z of [pitch.z0 + 1.2, pitch.z1 - 1.2]) {
      kit.put(white, CYL, id, x, 0.75, z, 0, 0.04, 1.5, 0.04);
      box3(kit, flag, x + 0.18, 1.35, z, 0.35, 0.25, 0.01);
    }
  // The ground's walls round the stands and the concourse, and the roofs over the side stands.
  const concrete = own(std(0xb9bcc0, 0.9));
  const cladding = own(std(0x2b4f8e, 0.6, 0.2));
  const steel = own(std(0x3d4248, 0.45, 0.7));
  const roofMat = own(std(0xe6e9ec, 0.5, 0.3, { side: DoubleSide }));
  const top = 12 * 0.42;
  box3(kit, cladding, -0.2, (top + 4) / 2, D / 2, 0.4, top + 4, D);
  box3(kit, cladding, W + 0.2, (top + 4) / 2, D / 2, 0.4, top + 4, D);
  box3(kit, cladding, W / 2, (top + 4) / 2, D + 0.2, W, top + 4, 0.4);
  // The near end: the club's wall over the turnstiles, its name painted on.
  box3(kit, cladding, W / 2, 4, -0.2, W, 8, 0.4);
  const sign = tex(
    canvasTexture(1024, (g, s) => {
      g.fillStyle = '#1f3f78';
      g.fillRect(0, 0, s, s);
      g.fillStyle = '#f2c230';
      g.font = `bold ${s * 0.16}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('CITY STADIUM', s / 2, s / 2);
    }),
  );
  const signMesh = new Mesh(
    new BoxGeometry(18, 18 * 0.25, 0.02),
    own(std(0xffffff, 0.6, 0, { map: sign })),
  );
  sign.repeat.set(1, 0.25);
  sign.offset.set(0, 0.375);
  signMesh.position.set(W / 2, 5.6, 0.02);
  root.add(signMesh);

  // The concourse's end of each side stand: a wall where its steps stop.
  for (const x of [6.2, W - 6.2]) box3(kit, concrete, x, top / 2, 12 - 0.1, 12.4, top, 0.2);
  for (const sx of [0, 1]) {
    const x = sx === 0 ? 6 : W - 6;
    const roof = new Mesh(new BoxGeometry(15, 0.25, D - 14), roofMat);
    roof.position.set(x + (sx === 0 ? 1.5 : -1.5), top + 4.2, D / 2 + 4);
    roof.rotation.z = (sx === 0 ? -1 : 1) * 0.08;
    roof.castShadow = true;
    root.add(roof);
    for (let z = 16; z < D - 4; z += 12) {
      box3(kit, steel, sx === 0 ? 0.4 : W - 0.4, (top + 4.4) / 2, z, 0.35, top + 4.4, 0.35);
      const truss = new BoxGeometry(15, 0.4, 0.2);
      kit.put(steel, truss, id, x + (sx === 0 ? 1.5 : -1.5), top + 3.85, z);
      truss.dispose();
    }
  }
  // Floodlight masts at the corners.
  const lamp = own(
    new MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 2.6 }),
  );
  for (const [x, z] of [
    [3, 6],
    [W - 3, 6],
    [3, D - 3],
    [W - 3, D - 3],
  ] as const) {
    kit.put(steel, CYL, id, x, 14, z, 0, 0.5, 28, 0.5);
    const yaw = Math.atan2(W / 2 - x, D / 2 - z);
    box3(kit, steel, x, 28.2, z, 4.2, 2.6, 0.4, yaw);
    box3(kit, lamp, x + Math.sin(yaw) * 0.22, 28.2, z + Math.cos(yaw) * 0.22, 3.9, 2.3, 0.05, yaw);
  }
  // A scoreboard over the far stand (its digits drawn by the show).
  box3(kit, steel, W / 2, top + 5.5, D - 0.6, 12.4, 4.4, 0.6);
  const fill = new PointLight(0xffffff, 0, 1, 2);
  light(fill);
  void kit;
}

function rink(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  own: Own,
  tex: Tex,
  light: (l: Object3D) => void,
  ice: Ice,
): void {
  const id = new Matrix4();
  const iw = ice.x1 - ice.x0;
  const il = ice.z1 - ice.z0;
  // The ice: white with a blue sheen, the markings frozen under it.
  const iceTex = tex(
    canvasTexture(1024, (g, s) => {
      g.fillStyle = '#eef6fb';
      g.fillRect(0, 0, s, s);
      for (let k = 0; k < 2500; k++) {
        g.strokeStyle = `rgba(180,205,225,${Math.random() * 0.35})`;
        g.lineWidth = 1;
        g.beginPath();
        const x = Math.random() * s;
        const y = Math.random() * s;
        const a = Math.random() * Math.PI;
        const l = 10 + Math.random() * 60;
        g.moveTo(x, y);
        g.quadraticCurveTo(
          x + Math.cos(a) * l * 0.5 + 8,
          y + Math.sin(a) * l * 0.5,
          x + Math.cos(a) * l,
          y + Math.sin(a) * l,
        );
        g.stroke();
      }
      const sz = s / il;
      const sx = s / iw;
      g.fillStyle = 'rgba(200,32,47,0.85)';
      g.fillRect(0, s / 2 - 0.15 * sz, s, 0.3 * sz);
      g.fillStyle = 'rgba(45,79,142,0.85)';
      for (const f of [0.33, 0.67]) g.fillRect(0, f * s - 0.15 * sz, s, 0.3 * sz);
      g.strokeStyle = 'rgba(200,32,47,0.85)';
      g.lineWidth = 0.08 * sx;
      for (const [fx, fz] of [
        [0.5, 0.5],
        [0.27, 0.17],
        [0.73, 0.17],
        [0.27, 0.83],
        [0.73, 0.83],
      ] as const) {
        g.beginPath();
        g.ellipse(fx * s, fz * s, 4.5 * sx, 4.5 * sz, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }),
  );
  const shape = new Shape();
  const r = ice.corner;
  const x0 = ice.x0;
  const x1 = ice.x1;
  const z0 = -ice.z1;
  const z1 = -ice.z0;
  shape.moveTo(x0 + r, z0);
  shape.lineTo(x1 - r, z0);
  shape.absarc(x1 - r, z0 + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x1, z1 - r);
  shape.absarc(x1 - r, z1 - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x0 + r, z1);
  shape.absarc(x0 + r, z1 - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x0, z0 + r);
  shape.absarc(x0 + r, z0 + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 12 });
  g.rotateX(-Math.PI / 2);
  // UVs across the pad.
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let k = 0; k < pos.count; k++)
    uv.setXY(k, (pos.getX(k) - ice.x0) / iw, 1 - (pos.getZ(k) - ice.z0) / il);
  const iceMesh = new Mesh(
    g,
    own(std(0xffffff, 0.08, 0.05, { map: iceTex, envMapIntensity: 1.4 })),
  );
  iceMesh.position.y = 0.0;
  iceMesh.receiveShadow = true;
  iceMesh.name = 'ice';
  root.add(iceMesh);
  // The boards: white with a yellow kick plate, a cap rail, and glass above along the ends.
  const board = own(std(0xf7f7f4, 0.4));
  const kick = own(std(0xf2c230, 0.5));
  const cap = own(std(0x2d4f8e, 0.4));
  const glass = own(
    new MeshStandardMaterial({
      color: 0xdff1fb,
      roughness: 0.05,
      transparent: true,
      opacity: 0.18,
      side: DoubleSide,
    }),
  );
  const pts: { x: number; z: number }[] = [];
  const n = 160;
  for (let k = 0; k < n; k++) {
    // Round the pad's outline by angle from its middle, pushed out to the rounded rectangle.
    const a = (k / n) * Math.PI * 2;
    const mx = (ice.x0 + ice.x1) / 2;
    const mz = (ice.z0 + ice.z1) / 2;
    let lo = 0;
    let hi = Math.max(iw, il);
    for (let it = 0; it < 30; it++) {
      const m = (lo + hi) / 2;
      if (iceDistance(ice, mx + Math.sin(a) * m, mz + Math.cos(a) * m) < 0) lo = m;
      else hi = m;
    }
    pts.push({ x: mx + Math.sin(a) * (lo + 0.1), z: mz + Math.cos(a) * (lo + 0.1) });
  }
  for (let k = 0; k < n; k++) {
    const a = pts[k]!;
    const b = pts[(k + 1) % n]!;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (mz < ice.z0 + 1 && mx > ice.gate[0] && mx < ice.gate[1]) continue;
    const len = Math.hypot(b.x - a.x, b.z - a.z) + 0.02;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    kit.put(board, BOX, id, mx, 0.55, mz, yaw, 0.1, 1.1, len);
    kit.put(kick, BOX, id, mx, 0.11, mz, yaw, 0.12, 0.22, len);
    kit.put(cap, BOX, id, mx, 1.12, mz, yaw, 0.2, 0.05, len);
    const end = mz < ice.z0 + r || mz > ice.z1 - r;
    if (end) kit.put(glass, BOX, id, mx, 1.9, mz, yaw, 0.02, 1.5, len);
  }
  // Rubber matting from the door to the gate.
  const mat = own(std(0x22252b, 0.95));
  box3(
    kit,
    mat,
    (ice.gate[0] + ice.gate[1]) / 2,
    0.01,
    ice.z0 / 2,
    ice.gate[1] - ice.gate[0],
    0.02,
    ice.z0,
  );
  // Bright and cool over the ice.
  for (const z of [ice.z0 + il * 0.25, ice.z0 + il * 0.75]) {
    const p = new PointLight(0xf3f7ff, 30, 40, 1.4);
    p.position.set((ice.x0 + ice.x1) / 2, plan.height - 1, z);
    light(p);
  }
  // Banners hung from the roof.
  const colours = [0xd33b2c, 0x2d4f8e, 0xf2c230, 0x3f7d5c];
  colours.forEach((c, k) => {
    const banner = own(std(c, 0.8, 0, { side: DoubleSide }));
    box3(
      kit,
      banner,
      ice.x0 + ((k + 0.5) * iw) / colours.length,
      plan.height - 1.6,
      plan.depth - 0.4,
      2.2,
      2.6,
      0.02,
    );
  });
}

function mill(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  mats: Mats,
  own: Own,
  tex: Tex,
  light: (l: Object3D) => void,
): void {
  const id = new Matrix4();
  const R = plan.round ?? plan.width / 2;
  const cx = plan.width / 2;
  const cz = plan.depth / 2;
  const H = plan.height;
  // Whitewashed brick, round, tapering in a little as it rises.
  const brick = tex(
    canvasTexture(512, (g, s) => {
      g.fillStyle = '#d9d1c3';
      g.fillRect(0, 0, s, s);
      const rows = 16;
      const bh = s / rows;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < 8; c++) {
          const off = r % 2 === 0 ? 0 : s / 16;
          const v = 200 + Math.random() * 40;
          g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.86})`;
          g.fillRect(((c * s) / 8 + off) % s, r * bh, s / 8 - 4, bh - 4);
        }
      for (let k = 0; k < 3000; k++) {
        g.fillStyle = `rgba(90,70,50,${Math.random() * 0.08})`;
        g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    }),
  );
  brick.repeat.set(8, 2);
  const wall = new Mesh(
    new CylinderGeometry(R * 0.93, R, H, 48, 1, true),
    own(std(0xffffff, 0.95, 0, { map: brick, side: BackSide })),
  );
  wall.position.set(cx, H / 2, cz);
  wall.receiveShadow = true;
  root.add(wall);
  // The floor above: boards on beams, a hatch for the ladder and the sack hoist.
  const oak = own(std(0x6b4a2b, 0.7));
  const boards = own(std(0x8a6239, 0.8));
  const ceiling = new Mesh(new CylinderGeometry(R, R, 0.12, 48), boards);
  ceiling.position.set(cx, H + 0.06, cz);
  root.add(ceiling);
  for (const a of [0, Math.PI / 2]) {
    const beam = new BoxGeometry(0.28, 0.32, R * 1.9);
    kit.put(oak, beam, id, cx, H - 0.16, cz, a);
    beam.dispose();
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const joist = new BoxGeometry(0.14, 0.2, R * 0.9);
    kit.put(oak, joist, id, cx + Math.sin(a) * R * 0.5, H - 0.1, cz + Math.cos(a) * R * 0.5, a);
    joist.dispose();
  }
  // Small deep windows letting in shafts of daylight.
  const sky = own(
    new MeshStandardMaterial({ color: 0x000000, emissive: 0xdfeefa, emissiveIntensity: 1.3 }),
  );
  for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI * 0.85, -Math.PI * 0.85]) {
    const x = cx + Math.sin(a) * (R * 0.965 - 0.02);
    const z = cz + Math.cos(a) * (R * 0.965 - 0.02);
    kit.put(sky, BOX, id, x, 2.2, z, a, 0.6, 0.8, 0.04);
    kit.put(mats.white, BOX, id, x, 1.75, z, a, 0.8, 0.08, 0.3);
    kit.put(oak, BOX, id, x, 2.2, z, a, 0.06, 0.8, 0.06);
  }
  // The door the Explorer came in by.
  const door = own(std(0x2d5f9e, 0.6));
  kit.put(door, BOX, id, cx, 1.05, 0.06, 0, 1.0, 2.1, 0.06);
  kit.put(oak, BOX, id, cx, 2.15, 0.08, 0, 1.25, 0.12, 0.12);
  kit.put(mats.metal, BOX, id, cx + 0.35, 1.05, 0.11, 0, 0.04, 0.12, 0.04);
  // Warm light from a lantern and the windows.
  const p = new PointLight(0xffd9a8, 10, 14, 1.5);
  p.position.set(cx, H - 0.8, cz - 1.5);
  light(p);
  const q = new PointLight(0xe6f0ff, 5, 10, 1.6);
  q.position.set(cx + 3, 2.5, cz);
  light(q);
  kit.put(mats.candle, BALL, id, cx, H - 0.8, cz - 1.5, 0, 0.18, 0.24, 0.18);
  kit.put(mats.darkMetal, CYL, id, cx, H - 0.45, cz - 1.5, 0, 0.02, 0.7, 0.02);
}

function gallery(
  plan: InteriorPlan,
  root: Group,
  kit: Kit,
  mats: Mats,
  own: Own,
  light: (l: Object3D) => void,
): void {
  const id = new Matrix4();
  const R = plan.round ?? plan.width / 2;
  const cx = plan.width / 2;
  const cz = plan.depth / 2;
  const H = plan.height;
  // Glass all round, floor to ceiling, between slim mullions; an upstand and a handrail.
  const glass = own(
    new MeshStandardMaterial({
      color: 0xe6f3fb,
      roughness: 0.04,
      metalness: 0.1,
      transparent: true,
      opacity: 0.12,
      side: DoubleSide,
    }),
  );
  const pane = new Mesh(new CylinderGeometry(R, R, H, 64, 1, true), glass);
  pane.position.set(cx, H / 2, cz);
  pane.renderOrder = 2;
  root.add(pane);
  const frame = own(std(0x3d4248, 0.4, 0.7));
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    kit.put(frame, BOX, id, cx + Math.sin(a) * R, H / 2, cz + Math.cos(a) * R, a, 0.08, H, 0.12);
  }
  const rail = new TorusGeometry(R - 0.35, 0.03, 6, 96);
  rail.rotateX(Math.PI / 2);
  kit.put(mats.metal, rail, id, cx, 1.05, cz);
  rail.dispose();
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    kit.put(
      mats.metal,
      CYL,
      id,
      cx + Math.sin(a) * (R - 0.35),
      0.52,
      cz + Math.cos(a) * (R - 0.35),
      0,
      0.03,
      1.05,
      0.03,
    );
  }
  const upstand = new Mesh(
    new CylinderGeometry(R, R, 0.25, 64, 1, true),
    own(std(0x3d4248, 0.5, 0.5, { side: DoubleSide })),
  );
  upstand.position.set(cx, 0.125, cz);
  root.add(upstand);
  // The ceiling: a white ring with downlights; the roof over it.
  const ceiling = new Mesh(
    new CylinderGeometry(R + 0.2, R + 0.2, 0.25, 64),
    own(std(0xf4f4f2, 0.8)),
  );
  ceiling.position.set(cx, H + 0.12, cz);
  root.add(ceiling);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    kit.put(
      mats.lamp,
      CYL,
      id,
      cx + Math.sin(a) * (R - 1.6),
      H - 0.01,
      cz + Math.cos(a) * (R - 1.6),
      0,
      0.2,
      0.02,
      0.2,
    );
  }
  // The floor beneath, seen through the glass from the lift: a deck round the tower's mast.
  const under = new Mesh(
    new CylinderGeometry(R + 0.2, R * 0.6, 1.2, 64),
    own(std(0xd9dde1, 0.6, 0.3)),
  );
  under.position.set(cx, -0.62, cz);
  root.add(under);
  // The lift: doors on the near side where the Explorer came up.
  const lift = own(std(0xb9c0c7, 0.25, 0.9));
  box3(kit, lift, cx, H / 2, 0.15, 3, H, 0.3);
  box3(kit, mats.darkMetal, cx - 0.48, 1.1, 0.31, 0.92, 2.2, 0.02);
  box3(kit, mats.darkMetal, cx + 0.48, 1.1, 0.31, 0.92, 2.2, 0.02);
  box3(kit, mats.lamp, cx, 2.45, 0.31, 0.6, 0.15, 0.02);
  const p = new PointLight(0xf3f7ff, 6, 20, 1.6);
  p.position.set(cx, H - 0.5, cz);
  light(p);
}

/** Models a venue's own pieces of furniture (`interiors.ts` item types). */
export function furnishVenue(kit: Kit, m: Mats, it: Item, f: Matrix4): void {
  const { w, d, h } = it;
  const b = (mat: Material, x: number, y: number, z: number, sw: number, sh: number, sd: number) =>
    kit.put(mat, BOX, f, x, y, z, 0, sw, sh, sd);
  const c = (mat: Material, x: number, y: number, z: number, r: number, ch: number) =>
    kit.put(mat, CYL, f, x, y, z, 0, r * 2, ch, r * 2);
  switch (it.type) {
    case 'hoarding':
      b(m.black, 0, h / 2, 0, w - 0.04, h, d);
      b(
        it.tone < 0.33 ? m.blue : it.tone < 0.66 ? m.red : m.yellow,
        0,
        h / 2 + 0.05,
        d / 2 + 0.005,
        w - 0.2,
        h - 0.25,
        0.01,
      );
      b(m.white, 0, h / 2 + 0.05, d / 2 + 0.012, w * 0.5, 0.18, 0.005);
      break;
    case 'millstone':
      // A wooden tun case round the stones on a low stone base, a hopper over it on its horse.
      c(m.marble, 0, 0.2, 0, w * 0.5, 0.4);
      c(m.wood, 0, 0.62, 0, w * 0.47, 0.44);
      c(m.darkWood, 0, 0.85, 0, w * 0.48, 0.04);
      b(m.lightWood, 0, h + 0.55, 0, 0.6, 0.5, 0.6);
      for (const sx of [-1, 1]) b(m.darkWood, sx * 0.35, h + 0.15, 0, 0.06, 0.5, 0.06);
      // The meal spout and a sack under it.
      b(m.darkWood, 0, 0.5, w * 0.5, 0.14, 0.14, 0.25);
      c(m.linen, 0, 0.32, w * 0.5 + 0.3, 0.22, 0.64);
      break;
    case 'shaft':
      // The shaft itself turns (`shows.ts`); its foot bearing on a stone block.
      b(m.marble, 0, 0.12, 0, 0.6, 0.24, 0.6);
      break;
    case 'sack': {
      c(m.linen, 0, h * 0.45, 0, w * 0.45, h * 0.9);
      kit.put(m.linen, BALL, f, 0, h * 0.88, 0, 0, w * 0.75, h * 0.35, d * 0.9);
      c(m.wood, 0, h * 0.97, 0, 0.04, 0.12);
      break;
    }
    case 'ladder':
      for (const sx of [-1, 1]) {
        const rail = new BoxGeometry(0.07, Math.hypot(h, d), 0.05);
        rail.rotateX(-Math.atan2(d, h));
        kit.put(m.wood, rail, f, (sx * w) / 2, h / 2, 0);
        rail.dispose();
      }
      for (let k = 1; k < h / 0.28; k++) {
        const t = (k * 0.28) / h;
        b(m.wood, 0, k * 0.28, d / 2 - t * d, w, 0.05, 0.12);
      }
      // The hatch above, opening to the floor over.
      b(m.black, 0, h + 0.06, 0, w + 0.4, 0.14, d * 0.6);
      break;
    case 'grainbin':
      b(m.wood, 0, h / 2, 0, w, h, d);
      b(m.sand, 0, h - 0.1, 0, w - 0.1, 0.05, d - 0.1);
      b(m.darkWood, 0, h + 0.02, -d / 2 + 0.05, w, 0.05, 0.08);
      break;
    case 'liftcore':
      c(m.metal, 0, h / 2, 0, w / 2, h);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        kit.put(
          m.screen,
          BOX,
          f,
          Math.sin(a) * (w / 2 + 0.01),
          1.6,
          Math.cos(a) * (w / 2 + 0.01),
          a,
          0.9,
          0.6,
          0.02,
        );
      }
      break;
    case 'telescope':
      c(m.darkMetal, 0, 0.55, 0, 0.06, 1.1);
      c(m.darkMetal, 0, 0.03, 0, 0.2, 0.06);
      b(m.blue, 0, 1.18, 0, 0.36, 0.22, 0.3);
      for (const sx of [-1, 1]) kit.put(m.black, CYL, f, sx * 0.09, 1.22, 0.2, 0, 0.11, 0.28, 0.11);
      break;
    default:
  }
}
