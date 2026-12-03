/**
 * The shows in the big rooms (`venues.ts`): the circus's acts (a high-wire walker with a balancing
 * pole, a flyer and catcher on the trapezes, clowns on unicycles throwing cream pies, a juggler, a
 * strongman and the ringmaster), the football match (`football.ts`) with its scoreboard, the
 * skaters on the ice, and the windmill's shaft, gears and stones turning. The people are
 * Pedestrian bodies dressed for their parts, posed every frame; their props are simple solids.
 */
import {
  CanvasTexture,
  CylinderGeometry,
  Euler,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  BoxGeometry,
  type BufferGeometry,
  Color,
  type Material,
} from 'three';
import { createMatch, stepMatch, type Match } from '../football';
import { advancePhase, poseAt, STANDING, type Pose } from '../gait';
import type { InteriorPlan } from '../interiors';
import { resolveLook, type ResolvedLook } from '../look';
import type { OutfitSlot } from '../manifest';
import { pedestrianLook, seeded } from '../pedestrianLook';
import { skatePose } from '../skating';
import type { Ice, Show } from '../venues';
import { loadLook } from './figure';
import { PedestrianBody } from './pedestrians';
import type { VenueExtras } from './venue';

export interface ShowRig {
  readonly materials: Material[];
  update(time: number, reduced: boolean): void;
  dispose(): void;
}

/** What the show tells the crowd: a side's fans cheer until a time; a wave starts. */
export interface CrowdHooks {
  cheer(side: number, until: number): void;
  wave(at: number): void;
}

type Wear = Partial<Record<OutfitSlot, { style: string | null; colour?: string; trim?: string }>>;

/** Someone's look for a part: a passer-by's face and figure, dressed as `wear` says. */
export function costume(art: VenueExtras['art'], seed: number, wear: Wear): ResolvedLook {
  const base = pedestrianLook(art, seeded(seed));
  const slots = { ...base.slots };
  for (const slot of Object.keys(slots) as OutfitSlot[]) {
    const w = wear[slot];
    if (w) {
      const known = w.style === null || art.slots[slot].some((s) => s.id === w.style);
      slots[slot] = {
        style: known ? w.style : slots[slot].style,
        colour: w.colour ?? slots[slot].colour,
        trim: w.trim ?? slots[slot].trim,
      };
    } else if (slot !== 'top' && slot !== 'bottom' && slot !== 'shoes')
      slots[slot] = { ...slots[slot], style: null };
  }
  return resolveLook({ ...base, slots, held: null }, art);
}

/** The performers: bodies built as their looks load, posed by the show. */
class Cast {
  private readonly bodies: (PedestrianBody | null)[] = [];
  private readonly ready: ((b: PedestrianBody) => void)[] = [];
  private disposed = false;
  private readonly extras: VenueExtras | undefined;
  private readonly root: Group;

  constructor(extras: VenueExtras | undefined, root: Group) {
    this.extras = extras;
    this.root = root;
  }

  /** Adds a performer; `dress` is called with their body once it is built. */
  add(
    look: (art: VenueExtras['art']) => ResolvedLook,
    scale = 1,
    dress?: (b: PedestrianBody) => void,
  ): number {
    const k = this.bodies.length;
    this.bodies.push(null);
    this.ready.push(dress ?? (() => {}));
    const extras = this.extras;
    if (!extras) return k;
    const l = look(extras.art);
    void loadLook(extras.art, l, extras.library).then(() => {
      if (this.disposed) return;
      const body = PedestrianBody.create(extras.art, l, extras.library, extras.materials, k * 0.13);
      if (!body) return;
      body.root.scale.setScalar(scale);
      body.shadows = true;
      this.root.add(body.root);
      this.bodies[k] = body;
      this.ready[k]!(body);
    });
    return k;
  }

  get(k: number): PedestrianBody | null {
    return this.bodies[k] ?? null;
  }

  get count(): number {
    return this.bodies.length;
  }

  dispose(): void {
    this.disposed = true;
    for (const b of this.bodies) b?.dispose();
  }
}

const std = (colour: number, rough = 0.6, metal = 0) =>
  new MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal });

/** Builds the show for a plan. */
export function createShow(
  plan: InteriorPlan,
  root: Group,
  seed: number,
  extras: VenueExtras | undefined,
  crowd: CrowdHooks,
): ShowRig {
  const show = plan.show!;
  switch (show.kind) {
    case 'circus':
      return circus(show, root, seed, extras);
    case 'football':
      return football(plan, show.pitch, root, seed, extras, crowd);
    case 'skating':
      return skating(show.ice, root, seed, extras);
    case 'mill':
      return millWorks(plan, show, root);
    default:
      return { materials: [], update() {}, dispose() {} };
  }
}

/** A triangle wave between -1 and 1 with period 1, and its direction (+1 rising). */
function tri(t: number): { v: number; dir: number } {
  const f = t - Math.floor(t);
  return f < 0.5 ? { v: -1 + 4 * f, dir: 1 } : { v: 3 - 4 * f, dir: -1 };
}

const UP = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** A body's world rotation: turned `yaw` about up, then swung `roll` about the world's z. */
function swung(yaw: number, roll: number): Quaternion {
  return new Quaternion()
    .setFromAxisAngle(Z, roll)
    .multiply(new Quaternion().setFromAxisAngle(UP, yaw));
}

// The circus ------------------------------------------------------------------------------------

function circus(
  show: Extract<Show, { kind: 'circus' }>,
  root: Group,
  seed: number,
  extras: VenueExtras | undefined,
): ShowRig {
  const cast = new Cast(extras, root);
  const materials: Material[] = [];
  const mat = (m: MeshStandardMaterial) => {
    materials.push(m);
    return m;
  };
  const geoms: BufferGeometry[] = [];
  const geo = <G extends BufferGeometry>(g: G): G => {
    geoms.push(g);
    return g;
  };
  const { ring, wire, trapeze } = show;
  const bright = ['#d33b2c', '#f2c230', '#2d4f8e', '#3f7d5c', '#9b6fc1', '#e8822a'];
  const steel = mat(std(0xd0d4d8, 0.3, 0.8));
  const gold = mat(std(0xd8a93a, 0.35, 0.6));
  const white = mat(std(0xf8f6f0, 0.5));
  const cream = mat(std(0xfffaf0, 0.35));
  const red = mat(std(0xd0202a, 0.4));

  // The high-wire walker, with a long balancing pole.
  const walker = cast.add((art) =>
    costume(art, seed + 1, {
      top: { style: 'sports', colour: '#f3f1ea', trim: '#c9963d' },
      bottom: { style: 'leggings', colour: '#f3f1ea', trim: '#c9963d' },
      shoes: { style: 'smart', colour: '#f3f1ea' },
    }),
  );
  const pole = new Mesh(geo(new CylinderGeometry(0.02, 0.02, 7, 8).rotateZ(Math.PI / 2)), steel);
  const poleEnds = new Mesh(geo(new SphereGeometry(0.08, 10, 8)), gold);
  for (const sx of [-1, 1]) {
    const e = poleEnds.clone();
    e.position.x = sx * 3.5;
    pole.add(e);
  }
  pole.visible = false;
  root.add(pole);
  // Assistants on the platforms at each end of the wire.
  const helpers = [wire.x0, wire.x1].map((_, k) =>
    cast.add((art) =>
      costume(art, seed + 2 + k, {
        top: { style: 'sports', colour: '#c8202f', trim: '#f2c230' },
        bottom: { style: 'leggings', colour: '#c8202f' },
        shoes: { style: 'smart', colour: '#2a2c30' },
      }),
    ),
  );

  // The trapezes: a flyer and a catcher.
  const L = 4.6;
  const A = 0.62;
  const T = 2 * Math.PI * Math.sqrt(L / 9.8);
  const flyer = cast.add((art) =>
    costume(art, seed + 5, {
      top: { style: 'sports', colour: '#9b6fc1', trim: '#f2c230' },
      bottom: { style: 'leggings', colour: '#9b6fc1' },
      shoes: { style: 'smart', colour: '#f3f1ea' },
    }),
  );
  const catcher = cast.add((art) =>
    costume(art, seed + 6, {
      top: { style: 'vest', colour: '#9b6fc1', trim: '#f2c230' },
      bottom: { style: 'leggings', colour: '#2a2c30' },
      shoes: { style: 'smart', colour: '#f3f1ea' },
    }),
  );
  const bars: Group[] = [];
  for (const sx of [-1, 1]) {
    const g = new Group();
    g.position.set(trapeze.x + (sx * trapeze.gap) / 2, trapeze.h, trapeze.z);
    for (const sz of [-1, 1]) {
      const rope = new Mesh(geo(new CylinderGeometry(0.012, 0.012, L, 5)), white);
      rope.position.set(0, -L / 2, sz * 0.42);
      g.add(rope);
    }
    const bar = new Mesh(
      geo(new CylinderGeometry(0.025, 0.025, 0.9, 8).rotateX(Math.PI / 2)),
      steel,
    );
    bar.position.y = -L;
    g.add(bar);
    root.add(g);
    bars.push(g);
  }

  // Clowns on unicycles, throwing cream pies at each other.
  const clowns = [0, 1, 2].map((k) =>
    cast.add(
      (art) =>
        costume(art, seed + 10 + k, {
          top: {
            style: k === 1 ? 'hoodie' : 'shirt',
            colour: bright[k * 2]!,
            trim: bright[(k * 2 + 3) % 6]!,
          },
          bottom: { style: 'cargo', colour: bright[(k * 2 + 1) % 6]!, trim: '#f3f1ea' },
          shoes: { style: 'hightops', colour: '#d33b2c' },
          neckwear: { style: 'neckerchief', colour: '#f2c230' },
        }),
      1,
      (b) => {
        // A red nose and a shock of coloured hair.
        const neck = b.bone('neck');
        if (!neck) return;
        const nose = new Mesh(geo(new SphereGeometry(0.035, 12, 10)), red);
        nose.position.set(0, 0.13, 0.115);
        neck.add(nose);
        const wig = mat(std(new Color(bright[(k + 4) % 6]!).getHex(), 0.9));
        for (const [x, y, z, r] of [
          [0.1, 0.17, -0.02, 0.07],
          [-0.1, 0.17, -0.02, 0.07],
          [0.06, 0.24, -0.05, 0.06],
          [-0.06, 0.24, -0.05, 0.06],
        ] as const) {
          const tuft = new Mesh(geo(new SphereGeometry(r, 10, 8)), wig);
          tuft.position.set(x, y, z);
          neck.add(tuft);
        }
      },
    ),
  );
  const unicycles = clowns.map(() => unicycle(geo, steel, red, mat(std(0x1d1d1d, 0.9))));
  for (const u of unicycles) root.add(u.root);
  const pieGeo = (() => {
    const g = new Group();
    const dish = new Mesh(geo(new CylinderGeometry(0.13, 0.11, 0.04, 16)), mat(std(0xc9963d, 0.7)));
    const top = new Mesh(
      geo(new SphereGeometry(0.13, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
      cream,
    );
    top.scale.y = 0.5;
    top.position.y = 0.02;
    g.add(dish, top);
    return g;
  })();
  const pies: { mesh: Group; from: number; to: number; start: number; hit: boolean }[] = [];
  const splats: { mesh: Mesh; until: number }[] = [];
  const drops: { mesh: Mesh; v: Vector3; until: number }[] = [];
  const dropGeo = geo(new SphereGeometry(0.025, 6, 5));

  // The juggler, the strongman, the ringmaster.
  const juggler = cast.add((art) =>
    costume(art, seed + 20, {
      top: { style: 'shirt', colour: '#2d4f8e', trim: '#f2c230' },
      bottom: { style: 'chinos', colour: '#2a2c30' },
      shoes: { style: 'smart', colour: '#2a2c30' },
      headwear: { style: 'beret', colour: '#d33b2c' },
    }),
  );
  const balls = bright.slice(0, 5).map((c) => {
    const m = new Mesh(
      geo(new SphereGeometry(0.055, 12, 10)),
      mat(std(new Color(c).getHex(), 0.4)),
    );
    return m;
  });
  const strongman = cast.add(
    (art) =>
      costume(art, seed + 21, {
        top: { style: 'vest', colour: '#e8822a', trim: '#2a2c30' },
        bottom: { style: 'shorts', colour: '#2a2c30' },
        shoes: { style: 'boots', colour: '#2a2c30' },
      }),
    1.08,
  );
  const barbell = new Group();
  barbell.add(
    new Mesh(geo(new CylinderGeometry(0.025, 0.025, 1.9, 8).rotateZ(Math.PI / 2)), steel),
  );
  for (const sx of [-1, 1]) {
    const plate = new Mesh(
      geo(new CylinderGeometry(0.28, 0.28, 0.1, 20).rotateZ(Math.PI / 2)),
      mat(std(0x1d1d1d, 0.6)),
    );
    plate.position.x = sx * 0.78;
    barbell.add(plate);
    const plate2 = plate.clone();
    plate2.position.x = sx * 0.66;
    plate2.scale.set(1, 0.8, 0.8);
    barbell.add(plate2);
  }
  const ringmaster = cast.add((art) =>
    costume(art, seed + 22, {
      top: { style: 'blazer', colour: '#b8432f', trim: '#c9963d' },
      bottom: { style: 'suit', colour: '#f3f1ea' },
      shoes: { style: 'boots', colour: '#2a2c30' },
      headwear: { style: 'tophat', colour: '#2a2c30' },
    }),
  );

  const phases = new Map<number, number>();
  const step = (k: number, dist: number, speed: number) => {
    const ph = advancePhase(phases.get(k) ?? 0, dist, speed, 0.85);
    phases.set(k, ph);
    return poseAt(ph, speed, 0.85);
  };
  let last = 0;
  let nextPie = 4;
  const v = new Vector3();
  const w2 = new Vector3();

  const clownAt = (k: number, time: number) => {
    const a = time * 0.42 + (k * Math.PI * 2) / 3;
    const r = ring.r - 2.2 + 0.4 * Math.sin(time * 0.5 + k);
    return {
      x: ring.x + Math.sin(a) * r,
      z: ring.z + Math.cos(a) * r,
      yaw: a + Math.PI / 2,
      a,
      speed: 0.42 * r,
    };
  };

  return {
    materials,
    update(time, reduced) {
      const dt = Math.min(0.1, Math.max(0, time - last));
      last = time;
      const t = reduced ? 0 : time;

      // The wire walk: across and back, a pause at each end.
      const span = wire.x1 - wire.x0 - 1.4;
      const wb = cast.get(walker);
      if (wb) {
        const cyc = tri(t / 46);
        const x = (wire.x0 + wire.x1) / 2 + (cyc.v * span) / 2;
        const speed = span / 23;
        wb.root.position.set(x, wire.h + 0.01, wire.z);
        const roll = 0.06 * Math.sin(t * 1.4) + 0.03 * Math.sin(t * 3.1);
        wb.root.quaternion.copy(swung(cyc.dir > 0 ? Math.PI / 2 : -Math.PI / 2, roll));
        const pose = step(walker, speed * dt, 0.55);
        wb.pose({
          ...pose,
          shoulderL: 0.95,
          elbowL: 1.15,
          shoulderR: 0.95,
          elbowR: 1.15,
          raiseL: 0.12,
          raiseR: 0.12,
          lean: 0.02,
        });
        pole.visible = true;
        pole.position.copy(wb.root.position).add(v.set(0, 1.12, 0));
        pole.quaternion.copy(wb.root.quaternion);
        pole.translateZ(0.42);
        pole.rotateZ(0.25 * Math.sin(t * 1.4 + 0.6));
      }
      helpers.forEach((h, k) => {
        const b = cast.get(h);
        if (!b) return;
        const x = k === 0 ? wire.x0 : wire.x1;
        b.root.position.set(x - (k === 0 ? 0.2 : -0.2), wire.h, wire.z - 0.25);
        b.root.rotation.set(0, k === 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        const wave = Math.max(0, Math.sin(t * 0.9 + k * 2));
        b.pose({ ...STANDING, shoulderR: 0.4 * wave, raiseR: 1.6 * wave, elbowR: 0.2 });
      });

      // The trapezes swing; every fourth swing the flyer lets go, turns a somersault and is caught.
      const th = A * Math.sin((2 * Math.PI * t) / T);
      bars[0]!.rotation.z = th;
      bars[1]!.rotation.z = -th;
      const barAt = (k: number, angle: number) => {
        const p = bars[k]!.position;
        return new Vector3(p.x + Math.sin(angle) * L, p.y - Math.cos(angle) * L, p.z);
      };
      const cb = cast.get(catcher);
      const catcherHands = (time2: number) => {
        const a = -A * Math.sin((2 * Math.PI * time2) / T);
        // Hanging by the knees, upside down: hands 1.75 m below the bar along the ropes.
        const bar = barAt(1, a);
        return {
          at: new Vector3(bar.x - Math.sin(a) * 1.75, bar.y - Math.cos(a) * 1.75, bar.z),
          a,
        };
      };
      if (cb) {
        const a = -th;
        const bar = barAt(1, a);
        // Its knees on the bar (knee joint 0.5 up the body, upside down).
        cb.root.quaternion.copy(swung(-Math.PI / 2, a + Math.PI));
        const off = new Vector3(0, 0.52, 0).applyQuaternion(cb.root.quaternion);
        cb.root.position.copy(bar).sub(off);
        cb.pose({
          ...STANDING,
          hipL: -0.2,
          hipR: -0.2,
          kneeL: 1.75,
          kneeR: 1.75,
          shoulderL: Math.PI - 0.1,
          shoulderR: Math.PI - 0.1,
          elbowL: 0.1,
          elbowR: 0.1,
        });
      }
      const fb = cast.get(flyer);
      if (fb) {
        const tau = t % (4 * T);
        const release = T / 4 + 2 * T;
        const back = T / 4 + 3 * T;
        const hang: Pose = {
          ...STANDING,
          shoulderL: Math.PI - 0.05,
          shoulderR: Math.PI - 0.05,
          elbowL: 0.05,
          elbowR: 0.05,
          hipL: 0.15,
          hipR: 0.15,
          kneeL: 0.1,
          kneeR: 0.1,
        };
        const handsY = 2.08;
        const placeHanging = (hands: Vector3, angle: number, yaw: number) => {
          fb.root.quaternion.copy(swung(yaw, angle));
          fb.root.position
            .copy(hands)
            .sub(new Vector3(0, handsY, 0).applyQuaternion(fb.root.quaternion));
        };
        if (tau < release || tau >= back + 0.6) {
          // On their own bar (with a pike swing to drive it).
          placeHanging(barAt(0, th), th, Math.PI / 2);
          const pike = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / T + Math.PI / 2);
          fb.pose({ ...hang, hipL: 0.15 + 0.9 * pike, hipR: 0.15 + 0.9 * pike });
        } else if (tau < release + 0.75) {
          // Out of the air: a somersault from the bar to the catcher's hands.
          const k = (tau - release) / 0.75;
          const from = barAt(0, A);
          const to = catcherHands(t - tau + release + 0.75).at;
          const at = from.clone().lerp(to, k);
          at.y += 1.3 * Math.sin(Math.PI * k);
          fb.root.quaternion.copy(swung(Math.PI / 2, A - Math.PI * 2 * k));
          const mid = new Vector3(0, 1.0, 0).applyQuaternion(fb.root.quaternion);
          fb.root.position
            .copy(at)
            .sub(new Vector3(0, handsY - 1.0, 0))
            .sub(mid)
            .add(new Vector3(0, handsY - 1.0, 0));
          fb.pose({
            ...STANDING,
            hipL: 1.9,
            hipR: 1.9,
            kneeL: 2.1,
            kneeR: 2.1,
            shoulderL: 0.9,
            shoulderR: 0.9,
            elbowL: 1.6,
            elbowR: 1.6,
            lean: 0.4,
          });
        } else if (tau < back) {
          // Caught: hanging from the catcher's hands, swinging with them.
          const c = catcherHands(t);
          placeHanging(c.at, c.a, Math.PI / 2);
          fb.pose(hang);
        } else {
          // Back to the bar with a half turn.
          const k = (tau - back) / 0.6;
          const from = catcherHands(t - tau + back).at;
          const to = barAt(0, A * Math.sin((2 * Math.PI * (t - tau + back + 0.6)) / T));
          const at = from.clone().lerp(to, k);
          at.y += 0.6 * Math.sin(Math.PI * k);
          placeHanging(at, A * (1 - 2 * k), Math.PI / 2 + Math.PI * 2 * k);
          fb.pose(hang);
        }
      }

      // The clowns ride round the ring.
      clowns.forEach((c, k) => {
        const at = clownAt(k, t);
        const u = unicycles[k]!;
        const turn = (t * 0.42 * (ring.r - 2.2)) / 0.3;
        u.place(at.x, at.z, at.yaw, turn, 0.05 * Math.sin(t * 2.3 + k));
        const b = cast.get(c);
        if (!b) return;
        b.root.position.set(at.x, 0.17, at.z);
        b.root.quaternion.copy(
          new Quaternion().setFromEuler(new Euler(0, at.yaw, 0.05 * Math.sin(t * 2.3 + k), 'YXZ')),
        );
        const a = turn;
        const throwing = pies.find((p) => p.from === k && t - p.start < 0);
        const windUp = throwing ? 1 : 0;
        b.pose({
          ...STANDING,
          hipL: 0.75 + 0.45 * Math.sin(a),
          kneeL: 0.95 + 0.55 * Math.sin(a + 1.5),
          hipR: 0.75 - 0.45 * Math.sin(a),
          kneeR: 0.95 - 0.55 * Math.sin(a + 1.5),
          raiseL: 0.7 + 0.15 * Math.sin(t * 2 + k),
          shoulderL: 0.3,
          raiseR: windUp ? 0.2 : 0.7 + 0.15 * Math.sin(t * 2.2 + k),
          shoulderR: windUp ? 2.6 : 0.3,
          elbowR: windUp ? 1.6 : 0.3,
          elbowL: 0.3,
          lean: 0.08,
          headYaw: 0.3 * Math.sin(t * 0.7 + k),
        });
      });
      // A pie: in the thrower's hand a moment, then through the air, and splat.
      if (!reduced && time > nextPie && clowns.every((c) => cast.get(c))) {
        nextPie = time + 3.5 + ((seed + Math.floor(time)) % 5) * 0.6;
        const from = Math.floor(time * 7) % 3;
        const to = (from + 1 + (Math.floor(time * 3) % 2)) % 3;
        const mesh = pieGeo.clone();
        root.add(mesh);
        pies.push({ mesh, from, to, start: time + 0.7, hit: false });
      }
      for (let k = pies.length - 1; k >= 0; k--) {
        const p = pies[k]!;
        const thrower = cast.get(clowns[p.from]!)!;
        const target = cast.get(clowns[p.to]!)!;
        thrower.root.updateMatrixWorld(true);
        target.root.updateMatrixWorld(true);
        const hand = thrower
          .bone('wrist_r')!
          .getWorldPosition(v)
          .add(new Vector3(0, 0.12, 0));
        const face = target
          .bone('neck')!
          .getWorldPosition(w2)
          .add(new Vector3(0, 0.12, 0));
        const k2 = (time - p.start) / 0.8;
        if (k2 < 0) {
          p.mesh.position.copy(hand);
          continue;
        }
        if (k2 < 1) {
          p.mesh.position.copy(hand).lerp(face, k2);
          p.mesh.position.y += 1.2 * Math.sin(Math.PI * k2);
          p.mesh.rotation.set(k2 * 4, 0, k2 * 2);
          continue;
        }
        // Splat: cream on the face, and spatters flying off.
        p.mesh.removeFromParent();
        pies.splice(k, 1);
        const neck = target.bone('neck');
        if (neck) {
          const splat = new Mesh(geo(new SphereGeometry(0.12, 12, 8)), cream);
          splat.scale.set(1.1, 0.95, 0.45);
          splat.position.set(0, 0.12, 0.1);
          neck.add(splat);
          splats.push({ mesh: splat, until: time + 2.6 });
        }
        for (let j = 0; j < 14; j++) {
          const d = new Mesh(dropGeo, cream);
          d.position.copy(face);
          root.add(d);
          const a = (j / 14) * Math.PI * 2;
          drops.push({
            mesh: d,
            v: new Vector3(Math.sin(a) * 1.6, 1.5 + (j % 3) * 0.6, Math.cos(a) * 1.6),
            until: time + 1.2,
          });
        }
      }
      for (let k = splats.length - 1; k >= 0; k--)
        if (time > splats[k]!.until) {
          splats[k]!.mesh.removeFromParent();
          splats.splice(k, 1);
        }
      for (let k = drops.length - 1; k >= 0; k--) {
        const d = drops[k]!;
        d.v.y -= 9.8 * dt;
        d.mesh.position.addScaledVector(d.v, dt);
        if (time > d.until || d.mesh.position.y < 0.03) {
          d.mesh.removeFromParent();
          drops.splice(k, 1);
        }
      }

      // The juggler: five balls in a cascade, turning slowly to face everyone.
      const jb = cast.get(juggler);
      if (jb) {
        jb.root.position.set(ring.x, 0.02, ring.z - 1.6);
        jb.root.rotation.set(0, Math.PI + 0.6 * Math.sin(t * 0.15), 0);
        const beat = 0.24;
        const n = balls.length;
        const bob = Math.sin((t / beat) * Math.PI);
        jb.pose({
          ...STANDING,
          shoulderL: 0.4,
          shoulderR: 0.4,
          elbowL: 1.35 + 0.15 * bob,
          elbowR: 1.35 - 0.15 * bob,
          raiseL: 0.2,
          raiseR: 0.2,
          headPitch: -0.35,
        });
        balls.forEach((b, k) => {
          if (!b.parent) jb.root.add(b);
          const ph = (t / beat + k * (n / balls.length)) % n;
          const throwNo = Math.floor(t / beat + k);
          const fromL = throwNo % 2 === 0;
          const hx = 0.2;
          if (ph < n - 1) {
            const f = ph / (n - 1);
            const x0 = fromL ? hx : -hx;
            b.position.set(x0 + -2 * x0 * f, 1.08 + 4 * 0.85 * f * (1 - f), 0.38);
          } else {
            const f = ph - (n - 1);
            const x = fromL ? -hx : hx;
            b.position.set(
              x + (fromL ? 0.08 : -0.08) * Math.sin(Math.PI * f),
              1.06 - 0.06 * Math.sin(Math.PI * f),
              0.38,
            );
          }
        });
      }

      // The strongman: lifts the barbell from the floor to his shoulders, then over his head.
      const sb = cast.get(strongman);
      if (sb) {
        if (!barbell.parent) sb.root.add(barbell);
        sb.root.position.set(ring.x + 3, 0.02, ring.z + 2.2);
        sb.root.rotation.set(0, Math.PI + 0.5, 0);
        const c = (t % 8) / 8;
        let pose: Pose;
        let barY: number;
        if (c < 0.2) {
          pose = {
            ...STANDING,
            hipL: 1.3,
            hipR: 1.3,
            kneeL: 1.9,
            kneeR: 1.9,
            bob: -0.45,
            lean: 0.45,
            shoulderL: 0.25,
            shoulderR: 0.25,
            raiseL: 0.15,
            raiseR: 0.15,
          };
          barY = 0.3;
        } else if (c < 0.45) {
          const k = (c - 0.2) / 0.25;
          pose = {
            ...STANDING,
            hipL: 1.3 * (1 - k),
            hipR: 1.3 * (1 - k),
            kneeL: 1.9 * (1 - k),
            kneeR: 1.9 * (1 - k),
            bob: -0.45 * (1 - k),
            lean: 0.45 * (1 - k),
            shoulderL: 0.25 + 0.35 * k,
            shoulderR: 0.25 + 0.35 * k,
            elbowL: 2.3 * k,
            elbowR: 2.3 * k,
            raiseL: 0.15,
            raiseR: 0.15,
          };
          barY = 0.3 + 1.15 * k;
        } else if (c < 0.6) {
          const k = (c - 0.45) / 0.15;
          pose = {
            ...STANDING,
            shoulderL: 0.6 + 2.4 * k,
            shoulderR: 0.6 + 2.4 * k,
            elbowL: 2.3 * (1 - k),
            elbowR: 2.3 * (1 - k),
            raiseL: 0.15 + 0.15 * k,
            raiseR: 0.15 + 0.15 * k,
            spreadL: 0.12,
            spreadR: 0.12,
          };
          barY = 1.45 + 0.8 * k;
        } else if (c < 0.85) {
          pose = {
            ...STANDING,
            shoulderL: 3.0,
            shoulderR: 3.0,
            elbowL: 0.05,
            elbowR: 0.05,
            raiseL: 0.3,
            raiseR: 0.3,
            spreadL: 0.12,
            spreadR: 0.12,
            headPitch: -0.2,
          };
          barY = 2.28 + 0.01 * Math.sin(t * 20);
        } else {
          const k = (c - 0.85) / 0.15;
          pose = {
            ...STANDING,
            hipL: 1.3 * k,
            hipR: 1.3 * k,
            kneeL: 1.9 * k,
            kneeR: 1.9 * k,
            bob: -0.45 * k,
            lean: 0.45 * k,
            shoulderL: 3 - 2.75 * k,
            shoulderR: 3 - 2.75 * k,
            raiseL: 0.15,
            raiseR: 0.15,
          };
          barY = 2.28 - 1.98 * k;
        }
        sb.pose(pose);
        barbell.position.set(0, barY / 1.08, 0.22);
      }

      // The ringmaster: presenting each act in turn, arm out.
      const rb = cast.get(ringmaster);
      if (rb) {
        rb.root.position.set(ring.x - 1.2, 0.02, ring.z - ring.r + 1.1);
        const look = Math.sin(t * 0.21) * 1.2;
        rb.root.rotation.set(0, look, 0);
        const present = Math.max(0, Math.sin(t * 0.6));
        rb.pose({
          ...STANDING,
          shoulderR: 1.2 * present,
          raiseR: 0.9 * present,
          elbowR: 0.2,
          shoulderL: 0.3,
          elbowL: 1.2,
          headPitch: -0.1,
        });
      }
    },
    dispose() {
      cast.dispose();
      for (const p of pies) p.mesh.removeFromParent();
      for (const d of drops) d.mesh.removeFromParent();
      for (const u of unicycles) u.root.removeFromParent();
      for (const b of bars) b.removeFromParent();
      pole.removeFromParent();
      for (const g of geoms) g.dispose();
    },
  };
}

/** A unicycle: tyre and rim, spokes, fork, saddle and pedals; the wheel turns as it rolls. */
function unicycle(
  geo: <G extends BufferGeometry>(g: G) => G,
  steel: Material,
  paint: Material,
  rubber: Material,
): { root: Group; place(x: number, z: number, yaw: number, turn: number, roll: number): void } {
  const r = 0.3;
  const root = new Group();
  const wheel = new Group();
  wheel.position.y = r;
  const tyre = new Mesh(
    geo(new TorusGeometry(r - 0.02, 0.025, 8, 28).rotateY(Math.PI / 2)),
    rubber,
  );
  wheel.add(tyre);
  for (let k = 0; k < 8; k++) {
    const s = new Mesh(geo(new CylinderGeometry(0.004, 0.004, r * 2 - 0.06, 3)), steel);
    s.rotation.x = (k / 8) * Math.PI;
    wheel.add(s);
  }
  const crank = new Group();
  for (const sx of [-1, 1]) {
    const arm = new Mesh(geo(new BoxGeometry(0.02, 0.15, 0.025)), steel);
    arm.position.set(sx * 0.08, sx * -0.07, 0);
    const pedal = new Mesh(geo(new BoxGeometry(0.1, 0.02, 0.06)), rubber);
    pedal.position.set(sx * 0.12, sx * -0.14, 0);
    crank.add(arm, pedal);
  }
  wheel.add(crank);
  root.add(wheel);
  for (const sx of [-1, 1]) {
    const fork = new Mesh(geo(new CylinderGeometry(0.014, 0.014, 0.42, 6)), paint);
    fork.position.set(sx * 0.05, r + 0.21, 0);
    root.add(fork);
  }
  const post = new Mesh(geo(new CylinderGeometry(0.016, 0.016, 0.42, 6)), steel);
  post.position.set(0, r + 0.6, 0);
  const saddle = new Mesh(geo(new BoxGeometry(0.12, 0.05, 0.26)), rubber);
  saddle.position.set(0, r + 0.82, 0);
  root.add(post, saddle);
  return {
    root,
    place(x, z, yaw, turn, roll) {
      root.position.set(x, 0, z);
      root.rotation.set(0, yaw, roll, 'YXZ');
      wheel.rotation.x = turn;
    },
  };
}

// Football ---------------------------------------------------------------------------------------

function football(
  plan: InteriorPlan,
  pitch: { x0: number; x1: number; z0: number; z1: number },
  root: Group,
  seed: number,
  extras: VenueExtras | undefined,
  crowd: CrowdHooks,
): ShowRig {
  const cast = new Cast(extras, root);
  const match: Match = createMatch(pitch);
  const kits = [
    { top: '#2d4f8e', trim: '#f3f1ea', bottom: '#f3f1ea' },
    { top: '#b8432f', trim: '#f3f1ea', bottom: '#2a2c30' },
  ] as const;
  const bodies = match.players.map((p) =>
    cast.add((art) =>
      costume(art, seed + 100 + p.id, {
        top: {
          style: 'sports',
          colour: p.role === 'gk' ? (p.team === 0 ? '#3f7d5c' : '#f2c230') : kits[p.team].top,
          trim: kits[p.team].trim,
        },
        bottom: { style: 'shorts', colour: p.role === 'gk' ? '#2a2c30' : kits[p.team].bottom },
        shoes: { style: 'runners', colour: '#2a2c30' },
      }),
    ),
  );
  const ref = cast.add((art) =>
    costume(art, seed + 99, {
      top: { style: 'sports', colour: '#2a2c30', trim: '#f2c230' },
      bottom: { style: 'shorts', colour: '#2a2c30' },
      shoes: { style: 'runners', colour: '#2a2c30' },
    }),
  );
  const materials: Material[] = [];
  const ballTex = new CanvasTexture(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const g = c.getContext('2d')!;
      g.fillStyle = '#f8f8f5';
      g.fillRect(0, 0, 128, 64);
      g.fillStyle = '#1d1d1d';
      for (const [x, y] of [
        [16, 16],
        [48, 40],
        [80, 16],
        [112, 40],
        [32, 56],
        [96, 56],
        [64, 4],
      ] as const) {
        g.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          g.lineTo(x + Math.sin(a) * 7, y + Math.cos(a) * 7);
        }
        g.fill();
      }
      return c;
    })(),
  );
  ballTex.colorSpace = SRGBColorSpace;
  const ballMat = new MeshStandardMaterial({ map: ballTex, roughness: 0.45 });
  materials.push(ballMat);
  const ballGeo = new SphereGeometry(0.11, 20, 14);
  const ball = new Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  root.add(ball);
  // The scoreboard over the far stand.
  const board = document.createElement('canvas');
  board.width = 512;
  board.height = 160;
  const boardTex = new CanvasTexture(board);
  boardTex.colorSpace = SRGBColorSpace;
  const boardMat = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: boardTex,
    emissiveIntensity: 1.2,
  });
  materials.push(boardMat);
  const screenGeo = new BoxGeometry(11.8, 3.7, 0.04);
  const screen = new Mesh(screenGeo, boardMat);
  screen.position.set(plan.width / 2, 12 * 0.42 + 5.5, plan.depth - 0.92);
  screen.rotation.y = Math.PI;
  root.add(screen);
  let shown = '';
  const draw = () => {
    const minutes = Math.floor(match.clock / 20) % 90;
    const text = `${match.score[0]}-${match.score[1]}-${minutes}`;
    if (text === shown) return;
    shown = text;
    const g = board.getContext('2d')!;
    g.fillStyle = '#05070c';
    g.fillRect(0, 0, 512, 160);
    g.font = 'bold 44px sans-serif';
    g.textBaseline = 'middle';
    g.fillStyle = '#7fb2d6';
    g.textAlign = 'left';
    g.fillText('BLUES', 20, 55);
    g.fillStyle = '#ff8a7a';
    g.textAlign = 'right';
    g.fillText('REDS', 492, 55);
    g.fillStyle = '#f2c230';
    g.textAlign = 'center';
    g.font = 'bold 64px sans-serif';
    g.fillText(`${match.score[0]} – ${match.score[1]}`, 256, 55);
    g.font = '36px sans-serif';
    g.fillStyle = '#f3f1ea';
    g.fillText(`${minutes}'`, 256, 125);
    boardTex.needsUpdate = true;
  };
  draw();
  const rand = seeded(seed ^ 0xf00b);
  const phases = new Map<number, number>();
  let last = -1;
  let nextWave = 25;
  const quat = new Quaternion();
  return {
    materials,
    update(time, reduced) {
      const dt = last < 0 ? 0 : Math.min(0.1, time - last);
      last = time;
      if (!reduced) {
        // Fixed steps, so the match plays the same at any frame rate.
        let left = dt;
        while (left > 1e-4) {
          const h = Math.min(1 / 60, left);
          left -= h;
          const goal = stepMatch(match, h, rand);
          if (goal !== null) crowd.cheer(goal, time + 6);
        }
        if (time > nextWave) {
          crowd.wave(time);
          nextWave = time + 70;
        }
      }
      draw();
      const b = match.ball;
      ball.position.set(b.x, b.y, b.z);
      if (Math.hypot(b.vx, b.vz) > 0.05) {
        const axis = new Vector3(b.vz, 0, -b.vx).normalize();
        ball.quaternion.premultiply(
          quat.setFromAxisAngle(axis, (Math.hypot(b.vx, b.vz) * dt) / 0.11),
        );
      }
      match.players.forEach((p, k) => {
        const body = cast.get(bodies[k]!);
        if (!body) return;
        body.root.position.set(p.x, 0.05, p.z);
        body.root.rotation.set(0, p.yaw, 0);
        const speed = Math.hypot(p.vx, p.vz);
        let pose: Pose;
        if (p.kicked < 0.35) {
          // The kick: the right leg swings through.
          const f = p.kicked / 0.35;
          const swing = Math.sin(Math.PI * f);
          pose = {
            ...STANDING,
            hipR: -0.6 + 1.7 * f,
            kneeR: 1.2 * (1 - f),
            hipL: 0.15,
            kneeL: 0.3,
            shoulderL: 0.5 * swing,
            raiseL: 0.5 * swing,
            raiseR: 0.3 * swing,
            lean: 0.12,
          };
        } else {
          const ph = advancePhase(phases.get(k) ?? k * 0.17, p.moved, Math.max(speed, 0.1), 0.85);
          phases.set(k, ph);
          pose = poseAt(ph, speed, 0.85);
          if (p.joy > 0)
            pose = {
              ...pose,
              shoulderL: 2.6,
              shoulderR: 2.6,
              elbowL: 0.2,
              elbowR: 0.2,
              raiseL: 0.4,
              raiseR: 0.4,
            };
          if (p.role === 'gk' && speed < 0.5)
            pose = {
              ...STANDING,
              hipL: 0.35,
              hipR: 0.35,
              kneeL: 0.6,
              kneeR: 0.6,
              bob: -0.08,
              lean: 0.25,
              shoulderL: 0.5,
              shoulderR: 0.5,
              raiseL: 0.5,
              raiseR: 0.5,
              elbowL: 0.4,
              elbowR: 0.4,
            };
        }
        body.pose(pose);
      });
      const rb = cast.get(ref);
      if (rb) {
        const r = match.referee;
        rb.root.position.set(r.x, 0.05, r.z);
        rb.root.rotation.set(0, Math.atan2(b.x - r.x, b.z - r.z), 0);
        const ph = advancePhase(
          phases.get(-1) ?? 0,
          r.moved,
          Math.max(0.1, Math.hypot(r.vx, r.vz)),
          0.85,
        );
        phases.set(-1, ph);
        rb.pose(poseAt(ph, Math.hypot(r.vx, r.vz), 0.85));
      }
    },
    dispose() {
      cast.dispose();
      ballGeo.dispose();
      screenGeo.dispose();
      ballTex.dispose();
      boardTex.dispose();
      ball.removeFromParent();
      screen.removeFromParent();
    },
  };
}

// Skating -----------------------------------------------------------------------------------------

/** Ice skates: a boot round the shoe and a blade under it, hung from an ankle. */
export function skates(
  geo: <G extends BufferGeometry>(g: G) => G,
  boot: Material,
  blade: Material,
): Group[] {
  return [0, 1].map(() => {
    const g = new Group();
    const b = new Mesh(geo(new BoxGeometry(0.11, 0.16, 0.27)), boot);
    b.position.set(0, -0.02, 0.04);
    const s = new Mesh(geo(new BoxGeometry(0.012, 0.05, 0.32)), blade);
    s.position.set(0, -0.12, 0.04);
    g.add(b, s);
    return g;
  });
}

/** A pair of skates for the Explorer, with what frees them. */
export function skateKit(): { parts: Group[]; dispose(): void } {
  const geoms: BufferGeometry[] = [];
  const boot = std(0xf3f1ea, 0.5);
  const blade = std(0xd0d4d8, 0.2, 0.9);
  const parts = skates(
    (g) => {
      geoms.push(g);
      return g;
    },
    boot,
    blade,
  );
  return {
    parts,
    dispose() {
      for (const p of parts) p.removeFromParent();
      for (const g of geoms) g.dispose();
      boot.dispose();
      blade.dispose();
    },
  };
}

function skating(ice: Ice, root: Group, seed: number, extras: VenueExtras | undefined): ShowRig {
  const cast = new Cast(extras, root);
  const materials: Material[] = [];
  const geoms: BufferGeometry[] = [];
  const geo = <G extends BufferGeometry>(g: G): G => {
    geoms.push(g);
    return g;
  };
  const boot = std(0xf3f1ea, 0.5);
  const blade = std(0xd0d4d8, 0.2, 0.9);
  const darkBoot = std(0x1d1d1d, 0.5);
  materials.push(boot, blade, darkBoot);
  const palette = [
    '#d33b2c',
    '#2d4f8e',
    '#f2c230',
    '#3f7d5c',
    '#9b6fc1',
    '#e8822a',
    '#f3f1ea',
    '#5f86ad',
  ];
  const cx = (ice.x0 + ice.x1) / 2;
  const cz = (ice.z0 + ice.z1) / 2;
  const skaters = Array.from({ length: 12 }, (_, k) => {
    const child = k % 5 === 4;
    const lane = 1.2 + (k % 4) * 1.4;
    const speed = (child ? 2.2 : 3.2) + ((k * 37) % 10) * 0.12;
    const id = cast.add(
      (art) =>
        costume(art, seed + 300 + k, {
          top: {
            style: k % 2 === 0 ? 'puffer' : 'jumper',
            colour: palette[k % palette.length]!,
            trim: palette[(k + 3) % palette.length]!,
          },
          bottom: { style: k % 3 === 0 ? 'leggings' : 'jeans', colour: '#2a2c30' },
          headwear: {
            style: k % 3 === 1 ? 'beanie' : null,
            colour: palette[(k + 5) % palette.length]!,
          },
          gloves: { style: 'knit', colour: palette[(k + 2) % palette.length]! },
        }),
      child ? 0.72 : 1,
      (b) => {
        for (const [side, s] of skates(geo, k % 2 === 0 ? boot : darkBoot, blade).entries()) {
          const ankle = b.bone(side === 0 ? 'ankle_l' : 'ankle_r');
          ankle?.add(s);
        }
      },
    );
    return { id, lane, speed, start: (k / 12) * Math.PI * 2, phase: k * 0.21 };
  });
  // A figure skater in the middle: spins, glides and arabesques.
  const star = cast.add(
    (art) =>
      costume(art, seed + 399, {
        top: { style: 'dress', colour: '#9b6fc1', trim: '#f3f1ea' },
        bottom: { style: 'leggings', colour: '#c9963d' },
      }),
    1,
    (b) => {
      for (const [side, s] of skates(geo, boot, blade).entries())
        b.bone(side === 0 ? 'ankle_l' : 'ankle_r')?.add(s);
    },
  );
  const ax = (ice.x1 - ice.x0) / 2 - 2;
  const az = (ice.z1 - ice.z0) / 2 - 2;
  return {
    materials,
    update(time, reduced) {
      const t = reduced ? 0 : time;
      for (const s of skaters) {
        const b = cast.get(s.id);
        if (!b) continue;
        // Round the rink anticlockwise on an oval lane.
        const a0 = ax - s.lane;
        const b0 = az - s.lane;
        const mean = (a0 + b0) / 2;
        const th = s.start + (t * s.speed) / mean;
        const x = cx + Math.sin(th) * a0;
        const z = cz + Math.cos(th) * b0;
        const dx = Math.cos(th) * a0;
        const dz = -Math.sin(th) * b0;
        const yaw = Math.atan2(dx, dz);
        const effort = 0.55 + 0.45 * Math.max(0, Math.sin(t * 0.3 + s.start * 3));
        const ph = (s.phase + (t * s.speed) / 4.2) % 1;
        b.root.position.set(x, 0.12, z);
        b.root.quaternion.copy(
          new Quaternion().setFromEuler(new Euler(0, yaw, -0.16 * (s.speed / 3.2), 'YXZ')),
        );
        b.pose(skatePose(ph, effort));
      }
      const sb = cast.get(star);
      if (sb) {
        const c = t % 16;
        sb.root.position.set(
          cx + (c < 8 ? 0 : Math.sin((c - 8) * 0.8) * 2.5),
          0.12,
          cz + (c < 8 ? 0 : Math.cos((c - 8) * 0.8) * 2.5 - 2.5),
        );
        if (c < 6) {
          // A spin, arms drawn in, faster and faster.
          const spin = 4 + c * 2;
          sb.root.rotation.set(0, (t * spin) % (Math.PI * 2), 0);
          sb.pose({
            ...STANDING,
            shoulderL: 0.4,
            shoulderR: 0.4,
            elbowL: 1.9,
            elbowR: 1.9,
            raiseL: 0.3,
            raiseR: 0.3,
            hipR: 0.5,
            kneeR: 1.4,
            spreadR: 0.15,
          });
        } else if (c < 8) {
          sb.root.rotation.set(0, Math.PI, 0);
          sb.pose({
            ...STANDING,
            raiseL: 1.4,
            raiseR: 1.4,
            shoulderL: 0.3,
            shoulderR: 0.3,
            headPitch: -0.3,
          });
        } else {
          // An arabesque round a circle.
          sb.root.rotation.set(0, (c - 8) * 0.8 + Math.PI / 2, 0);
          sb.pose({
            ...STANDING,
            hipR: -1.3,
            kneeR: 0.05,
            lean: 0.9,
            hipL: 0.05,
            raiseL: 1.2,
            raiseR: 1.2,
            shoulderL: 0.4,
            shoulderR: 0.2,
            headPitch: -0.4,
          });
        }
      }
    },
    dispose() {
      cast.dispose();
      for (const g of geoms) g.dispose();
    },
  };
}

// The windmill -----------------------------------------------------------------------------------

function millWorks(
  plan: InteriorPlan,
  show: Extract<Show, { kind: 'mill' }>,
  root: Group,
): ShowRig {
  const H = plan.height;
  const oak = std(0x6b4a2b, 0.75);
  const iron = std(0x3a3d42, 0.5, 0.6);
  const cog = std(0xb08a5a, 0.7);
  const materials: Material[] = [oak, iron, cog];
  const geoms: BufferGeometry[] = [];
  const geo = <G extends BufferGeometry>(g: G): G => {
    geoms.push(g);
    return g;
  };
  const { shaft } = show;
  const spurR = 1.62;
  const nutR = 0.56;
  const wheelY = H - 0.75;
  // The main shaft, octagonal oak, with the great spur wheel on it.
  const main = new Group();
  main.position.set(shaft.x, 0, shaft.z);
  const post = new Mesh(geo(new CylinderGeometry(0.22, 0.24, H, 8)), oak);
  post.position.y = H / 2;
  main.add(post);
  const wheel = new Group();
  wheel.position.y = wheelY;
  const rim = new Mesh(geo(new TorusGeometry(spurR - 0.08, 0.08, 8, 48).rotateX(Math.PI / 2)), oak);
  wheel.add(rim);
  for (let k = 0; k < 4; k++) {
    const arm = new Mesh(geo(new BoxGeometry(0.14, 0.16, spurR * 2 - 0.1)), oak);
    arm.rotation.y = (k / 4) * Math.PI;
    wheel.add(arm);
  }
  const teeth = 48;
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * Math.PI * 2;
    const t = new Mesh(geo(new BoxGeometry(0.08, 0.16, 0.12)), cog);
    t.position.set(Math.sin(a) * spurR, 0.06, Math.cos(a) * spurR);
    t.rotation.y = a;
    wheel.add(t);
  }
  main.add(wheel);
  for (const y of [0.6, H - 0.2]) {
    const band = new Mesh(geo(new CylinderGeometry(0.255, 0.255, 0.06, 8)), iron);
    band.position.y = y;
    main.add(band);
  }
  root.add(main);
  // A stone nut on each stone's spindle, meshing with the spur wheel.
  const nuts = show.stones.map((s) => {
    const g = new Group();
    g.position.set(s.x, 0, s.z);
    const spindle = new Mesh(geo(new CylinderGeometry(0.05, 0.05, wheelY - 0.85, 8)), iron);
    spindle.position.y = 0.85 + (wheelY - 0.85) / 2;
    g.add(spindle);
    const nut = new Group();
    nut.position.y = wheelY + 0.06;
    nut.add(new Mesh(geo(new CylinderGeometry(nutR - 0.06, nutR - 0.06, 0.18, 20)), oak));
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const t = new Mesh(geo(new BoxGeometry(0.1, 0.16, 0.08)), cog);
      t.position.set(Math.sin(a) * nutR, 0, Math.cos(a) * nutR);
      t.rotation.y = a;
      nut.add(t);
    }
    g.add(nut);
    // The runner stone's top, turning in its case, flour round its edge.
    const runner = new Mesh(geo(new CylinderGeometry(0.72, 0.72, 0.05, 28)), std(0x8d8a84, 0.95));
    runner.position.y = 0.88;
    materials.push(runner.material as Material);
    g.add(runner);
    root.add(g);
    return { g, nut, runner };
  });
  // Flour dust in the air, drifting in the light.
  const dustGeo = geo(new SphereGeometry(0.008, 4, 3));
  const dustMat = std(0xfffaf0, 1);
  materials.push(dustMat);
  const motes = Array.from({ length: 70 }, (_, k) => {
    const m = new Mesh(dustGeo, dustMat);
    root.add(m);
    return { m, k };
  });
  // The sack hoist's chain hanging through the hatch, its hook swaying.
  const chain = new Mesh(geo(new CylinderGeometry(0.012, 0.012, H - 1.4, 5)), iron);
  const hoist = new Group();
  hoist.position.set(shaft.x + 2.6, H, shaft.z - 2.2);
  chain.position.y = -(H - 1.4) / 2;
  const hook = new Mesh(geo(new TorusGeometry(0.06, 0.012, 5, 12, Math.PI * 1.4)), iron);
  hook.position.y = -(H - 1.4);
  hoist.add(chain, hook);
  root.add(hoist);
  return {
    materials,
    update(time, reduced) {
      const t = reduced ? 0 : time;
      // The sails turn the shaft; the nuts turn faster, the other way.
      const a = t * 0.9;
      main.rotation.y = a;
      for (const n of nuts) {
        n.nut.rotation.y = (-a * spurR) / nutR;
        n.runner.rotation.y = (-a * spurR) / nutR;
      }
      for (const { m, k } of motes) {
        const r = ((k * 7919) % 100) / 100;
        const s = ((k * 104729) % 100) / 100;
        m.position.set(
          shaft.x + (r - 0.5) * 7 + 0.3 * Math.sin(t * 0.2 + k),
          0.6 + ((s * 3 + t * 0.05 * (0.5 + r)) % 3),
          shaft.z + (s - 0.5) * 7 + 0.3 * Math.cos(t * 0.17 + k),
        );
      }
      hoist.rotation.z = 0.03 * Math.sin(t * 0.8);
    },
    dispose() {
      main.removeFromParent();
      hoist.removeFromParent();
      for (const n of nuts) n.g.removeFromParent();
      for (const { m } of motes) m.removeFromParent();
      for (const g of geoms) g.dispose();
    },
  };
}
