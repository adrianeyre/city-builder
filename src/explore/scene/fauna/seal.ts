/**
 * Seals: a harbour seal (grey-brown, finely spotted, round-headed) and a grey seal (darker, blotched,
 * with a long "Roman" nose). A spindle-shaped sculpted body on a chain of spine bones, small fore
 * flippers and the hind flippers held together behind like a tail.
 *
 * On land a seal cannot walk: it galumphs, arching its back to hitch the hips forward, then
 * throwing the chest forward onto the fore flippers, a hump running down the body each stride.
 * Idle, it lies looking about and now and then lifts head and tail together into a "banana". In
 * the water it floats with the surface at y = 0 (see WATERLINE), head held up out of the water,
 * and swims by sweeping its hind flippers from side to side, the wave running along the body.
 */
import type { Color } from 'three';
import { PartSet, sculpt, type Built } from './build';
import { loft, type Station } from './loft';
import {
  catchlightMaterial,
  coatMaterial,
  eyeMaterial,
  hornMaterial,
  mix,
  srgb,
} from './materials';
import {
  approach,
  type Animator,
  type Motion,
  Occasional,
  smoothstep,
  TAU,
  Wander,
  wrap01,
} from './motion';
import { eye } from './parts';
import { BoneList, type RigInstance } from './rig';
import { makeRng } from './rng';
import { cone, ell, withMirrors, type Prim, type VertexInfo } from './sdf';
import { holsteinMask, spotMask } from './textures';

export type SealKind = 'harbour' | 'grey';

/** The spine, nose to tail: the bones that bend as the seal galumphs or swims. */
const SPINE = ['tail', 'hips', 'body', 'chest', 'neck', 'head'] as const;

export function buildSeal(kind: SealKind): Built {
  const grey = kind === 'grey';
  const bones = new BoneList();
  bones.add('body', null, [0, 0.17, 0]);
  bones.add('hips', 'body', [0, 0.16, -0.32]);
  bones.add('tail', 'hips', [0, 0.11, -0.6]);
  bones.add('chest', 'body', [0, 0.18, 0.26]);
  bones.add('neck', 'chest', [0, 0.22, 0.46]);
  bones.add('head', 'neck', [0, 0.28, 0.6]);
  bones.add('flipL', 'chest', [0.15, 0.1, 0.34]);
  bones.add('flipR', 'chest', [-0.15, 0.1, 0.34]);
  bones.add('hindL', 'tail', [0.05, 0.1, -0.66]);
  bones.add('hindR', 'tail', [-0.05, 0.1, -0.66]);

  const base = grey ? srgb(0x3a3836) : srgb(0x544e44);
  const belly = grey ? srgb(0x6e6a64) : srgb(0x847b6a);
  const nose = srgb(0x141212);
  const prims: Prim[] = [
    ell('body', [0, 0.17, 0], [0.22, 0.17, 0.42], { tag: 'body' }),
    ell('chest', [0, 0.18, 0.26], [0.2, 0.17, 0.22], { k: 0.08, tag: 'body' }),
    cone('hips', [0, 0.16, -0.25], [0, 0.11, -0.6], 0.17, 0.065, { k: 0.08, tag: 'body' }),
    cone('neck', [0, 0.19, 0.4], [0, 0.26, 0.56], 0.15, 0.105, { k: 0.08, tag: 'body' }),
    // Head: round for a harbour seal; longer, with a high straight muzzle, for a grey.
    ell('head', [0, 0.29, 0.62], grey ? [0.095, 0.09, 0.12] : [0.1, 0.095, 0.1], {
      k: 0.05,
      tag: 'head',
    }),
    cone('head', [0, 0.285, 0.66], [0, 0.272, grey ? 0.77 : 0.73], 0.07, grey ? 0.05 : 0.046, {
      k: 0.04,
      tag: 'muzzle',
    }),
    ell('head', [0.03, 0.265, grey ? 0.735 : 0.705], [0.035, 0.03, 0.035], {
      k: 0.025,
      tag: 'muzzle',
    }),
    ell('head', [0, 0.282, grey ? 0.79 : 0.752], [0.032, 0.02, 0.016], { k: 0.015, tag: 'nose' }),
  ];
  const colour = (v: VertexInfo): Color => {
    let c = mix(belly, base, smoothstep(-0.65, 0.15, v.n.y));
    c = mix(c, base.clone().multiplyScalar(0.8), smoothstep(0.6, 0.95, v.n.y) * 0.6);
    return mix(c, nose, v.w('nose'));
  };
  const res = sculpt(withMirrors(prims), bones, {
    cell: 0.024,
    soft: 0.06,
    colour,
    pattern: (v) => 1 - v.w('nose') - v.w('muzzle') * 0.7,
  });
  const fur = coatMaterial(
    0.42,
    {
      mask: grey ? holsteinMask(91) : spotMask(77),
      scale: grey ? 4.5 : 4.5,
      tint: grey ? srgb(0x1a1918) : srgb(0x2a261f),
    },
    0.2,
  );
  const eyeMat = eyeMaterial();
  const glint = catchlightMaterial();
  const whiskerMat = hornMaterial(0.5);
  const set = new PartSet();
  set.add(fur, res.geometry);

  const flipC = base.clone().multiplyScalar(0.8);
  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R';
    // Fore flipper: short, flat, angled back and down, with a dark nail row at the tip.
    const fore: Station[] = [
      { p: [side * 0.14, 0.11, 0.34], w: 0.035, h: 0.022 },
      { p: [side * 0.19, 0.06, 0.32], w: 0.04, h: 0.014 },
      { p: [side * 0.22, 0.02, 0.3], w: 0.042, h: 0.011 },
      { p: [side * 0.235, 0.01, 0.285], w: 0.02, h: 0.007 },
    ];
    set.add(
      fur,
      loft(fore, {
        radial: 10,
        steps: 2,
        capStart: true,
        capEnd: true,
        side: [0, 0, 1],
        colour: (a) => mix(flipC, nose, smoothstep(0.8, 0.95, a)),
        skin: bones.of(`flip${s}`),
      }),
    );
    // Hind flipper: a broad webbed fan, the two held sole to sole like a tail.
    const hind: Station[] = [
      { p: [side * 0.03, 0.1, -0.62], w: 0.025, h: 0.03 },
      { p: [side * 0.045, 0.1, -0.7], w: 0.012, h: 0.05 },
      { p: [side * 0.055, 0.1, -0.78], w: 0.009, h: 0.075 },
      { p: [side * 0.06, 0.1, -0.83], w: 0.006, h: 0.085, sq: 2.6 },
      { p: [side * 0.062, 0.1, -0.845], w: 0.003, h: 0.06 },
    ];
    set.add(
      fur,
      loft(hind, {
        radial: 10,
        steps: 2,
        capStart: true,
        capEnd: true,
        side: [1, 0, 0],
        colour: flipC,
        skin: bones.of(`hind${s}`),
      }),
    );
    // Eyes: large and dark.
    const ez = grey ? 0.665 : 0.655;
    const e = eye(
      res.field,
      [side * 0.3, 0.315, ez],
      [0, 0.315, ez],
      0.021,
      bones.of('head'),
      srgb(0x0c0806),
      [0, 0.2, 1],
      base.clone().multiplyScalar(0.5),
    );
    set.add(eyeMat, e.eye);
    set.add(glint, e.glint);
    set.add(fur, e.lid);
    // Whiskers: a few fine pale strands fanning out from the muzzle.
    for (let i = 0; i < 4; i++) {
      const y = 0.262 + i * 0.008;
      const z = (grey ? 0.74 : 0.71) + i * 0.004;
      const out = 0.07 + i * 0.01;
      set.add(
        whiskerMat,
        loft(
          [
            { p: [side * 0.035, y, z], w: 0.0018, h: 0.0018 },
            { p: [side * (0.035 + out * 0.6), y - 0.008, z + 0.02], w: 0.0012, h: 0.0012 },
            { p: [side * (0.035 + out), y - 0.022, z + 0.015], w: 0.0004, h: 0.0004 },
          ],
          { radial: 3, steps: 2, capEnd: true, colour: srgb(0xc8c0b0), skin: bones.of('head') },
        ),
      );
    }
  }
  set.noShadow(glint);
  set.noShadow(whiskerMat);
  const blueprint = set.blueprint(bones);
  const owned: Array<{ dispose(): void }> = [...set.materials];
  return { blueprint, owned, animate: (rig, seed) => new SealAnimator(rig, seed) };
}

class SealAnimator implements Animator {
  private readonly rig: RigInstance;
  private readonly look: Wander;
  private readonly banana: Occasional;
  private phase = 0;
  private moveW = 0;
  private swimW = 0;
  private idleW = 1;

  constructor(rig: RigInstance, seed: number) {
    this.rig = rig;
    const rng = makeRng(seed ^ 0x5ea1);
    this.look = new Wander(rng, 0.8, 1.5, 5, 3);
    this.banana = new Occasional(rng, 6, 16, 4);
  }

  update(dt: number, motion: Motion, speed: number, time: number): void {
    const sp = Math.max(0, speed);
    const swimming = motion === 'swim';
    const moving = !swimming && (motion === 'walk' || motion === 'run') && sp > 0.01;
    this.moveW = approach(this.moveW, moving ? 1 : 0, 4, dt);
    this.swimW = approach(this.swimW, swimming ? 1 : 0, 3, dt);
    this.idleW = approach(this.idleW, !moving && !swimming ? 1 : 0, 2, dt);
    // A galumph covers about 0.35 m; a swimming stroke about 0.8 m.
    const stride = swimming ? 0.8 : 0.35;
    const rate = swimming ? Math.max(sp, 0.25) / stride : sp / stride;
    this.phase = wrap01(this.phase + rate * dt);
    this.look.tick(dt, this.idleW + this.swimW * 0.6);
    this.banana.tick(dt, this.idleW > 0.9);
    const ph = this.phase;
    const b = (n: string) => this.rig.bones.get(n)!;
    const rest = this.rig.rest;
    for (const n of [...SPINE, 'flipL', 'flipR', 'hindL', 'hindR']) {
      b(n).rotation.set(0, 0, 0);
      b(n).position.copy(rest.get(n)!);
    }
    const body = b('body');
    const mw = this.moveW;
    const sw = this.swimW;

    // Galumphing: a hump travels from the shoulders to the hips each stride. The chest lifts and
    // lands on the fore flippers, then the hips hitch forward.
    const g = TAU * ph;
    const hump = Math.sin(g);
    body.position.y += mw * 0.045 * Math.max(0, hump);
    b('chest').rotation.x = mw * -0.22 * Math.sin(g + 0.6);
    b('neck').rotation.x = mw * 0.14 * Math.sin(g + 1.2);
    b('hips').rotation.x = mw * 0.2 * Math.sin(g - 0.9);
    b('tail').rotation.x = mw * -0.25 * Math.sin(g - 1.6) - mw * 0.1;
    body.rotation.x = mw * 0.06 * Math.sin(g);
    for (const [s, side] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      // Fore flippers push back as the chest comes down; tucked against the sides in the water.
      const f = b(`flip${s}`);
      f.rotation.x = mw * 0.5 * Math.sin(g + 2.2);
      f.rotation.z = side * sw * 0.9 + side * mw * 0.1;
      f.rotation.y = side * sw * -0.4;
    }

    // Lying idle: looking about, and now and then a "banana" with head and tail raised.
    const ban = this.banana.envelope * this.idleW;
    b('neck').rotation.x -= ban * 0.4;
    b('head').rotation.x -= ban * 0.15 - this.idleW * 0.05 * Math.sin(time * 0.9);
    b('hips').rotation.x -= ban * 0.18;
    b('tail').rotation.x -= ban * 0.45;
    b('neck').rotation.y += this.look.value * 0.45;
    b('head').rotation.y += this.look.value * 0.45;
    b('head').rotation.z += 0.12 * Math.sin(time * 0.4) * this.idleW;

    // Swimming: a side-to-side wave from the chest to the hind flippers, the hind flippers
    // spreading on each sweep; head raised clear of the water.
    const wave = (i: number, amp: number) => sw * amp * Math.sin(g - i * 0.9);
    b('chest').rotation.y += wave(0, 0.06);
    body.rotation.y += wave(1, 0.08);
    b('hips').rotation.y += wave(2, 0.22);
    b('tail').rotation.y += wave(3, 0.38);
    b('neck').rotation.x -= sw * 0.35;
    b('head').rotation.x += sw * 0.2;
    b('neck').rotation.y -= wave(0, 0.08);
    const spread = sw * (0.15 + 0.15 * Math.abs(Math.sin(g)));
    b('hindL').rotation.y = spread;
    b('hindR').rotation.y = -spread;
    // Breathing, and a gentle bob afloat.
    body.scale.setScalar(1 + 0.01 * Math.sin(time * 1.6));
    body.position.y += sw * 0.012 * Math.sin(time * 1.3);
  }
}
