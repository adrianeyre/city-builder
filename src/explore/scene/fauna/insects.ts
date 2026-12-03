/**
 * Butterflies: a red admiral, a peacock, a blue morpho, a brimstone and a cabbage white. A furry
 * lofted body with clubbed antennae and two painted, see-through wings hinged along the body. The
 * origin is the body's centre, facing +z; the caller flies it about the flower beds.
 *
 * They flutter round flower beds and are mostly seen from a few metres away, so the wings are a
 * touch larger than life and the flap is made to read at that size: a full, quick downstroke from
 * well above the back to below the body, a short hold at the top, and every so often a glide with
 * the wings held out flat; the body bobs with each beat. Perched ('idle'), the wings close
 * upright over the back and open slowly now and then to bask.
 */
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { PartSet, type Built } from './build';
import { finishPart, loft } from './loft';
import { coatMaterial, membraneMaterial, mix, srgb } from './materials';
import { approach, type Animator, type Motion, Occasional, smoothstep, TAU } from './motion';
import { BoneList, type RigInstance } from './rig';
import { makeRng, type Rng } from './rng';
import { wingMap, type ButterflyKind } from './textures';

/** Wingspan (m), a little over life size so the wings read from a distance. */
const SPAN: Record<ButterflyKind, number> = {
  redadmiral: 0.075,
  peacock: 0.075,
  morpho: 0.12,
  brimstone: 0.07,
  cabbagewhite: 0.065,
};

const BODY: Record<ButterflyKind, number> = {
  redadmiral: 0x221a14,
  peacock: 0x2a1a14,
  morpho: 0x1a1410,
  brimstone: 0x8a8a40,
  cabbagewhite: 0x4a4a44,
};

function wing(side: number, span: number, bone: number): BufferGeometry {
  // A gently curved sheet: x from the hinge out to the tip, z from the front edge back.
  const half = span / 2;
  const nx = 6;
  const nz = 6;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const v = j / nz;
      const x = side * u * half;
      const z = half * 0.42 - v * half * 0.95;
      // A slight camber, highest at the middle of the wing.
      const y = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * half * 0.04;
      pos.push(x, y, z);
      uv.push(u, 1 - v);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + nx + 1;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return finishPart(g, srgb(0xffffff), bone);
}

export function buildButterfly(kind: ButterflyKind): Built {
  const span = SPAN[kind];
  const s = span / 0.075;
  const bones = new BoneList();
  bones.add('body', null, [0, 0, 0]);
  bones.add('wingL', 'body', [0.0015 * s, 0.0015 * s, 0.002 * s]);
  bones.add('wingR', 'body', [-0.0015 * s, 0.0015 * s, 0.002 * s]);
  const bodyC = srgb(BODY[kind]);
  const fur = coatMaterial(0.9);
  const map = wingMap(kind);
  const wingMat = membraneMaterial(map, 1, 0.55);
  const set = new PartSet();
  const L = (x: number): number => x * s;
  // Head, thorax and a tapering abdomen, with a fuzzy pale underside.
  set.add(
    fur,
    loft(
      [
        { p: [0, 0, L(0.011)], w: L(0.0008), h: L(0.0008) },
        { p: [0, 0, L(0.0098)], w: L(0.0018), h: L(0.0018) },
        { p: [0, 0, L(0.0075)], w: L(0.0019), h: L(0.0019) },
        { p: [0, 0, L(0.0055)], w: L(0.0024), h: L(0.0026) },
        { p: [0, 0, L(0.0)], w: L(0.0031), h: L(0.0033) },
        { p: [0, 0, L(-0.0045)], w: L(0.0026), h: L(0.0028) },
        { p: [0, -L(0.0004), L(-0.012)], w: L(0.0021), h: L(0.0022) },
        { p: [0, -L(0.0008), L(-0.02)], w: L(0.0012), h: L(0.0012) },
        { p: [0, -L(0.001), L(-0.023)], w: L(0.0004), h: L(0.0004) },
      ],
      {
        radial: 8,
        steps: 2,
        capStart: true,
        capEnd: true,
        side: [-1, 0, 0],
        colour: (_a, r) =>
          mix(
            bodyC,
            bodyC.clone().multiplyScalar(1.8),
            smoothstep(0.3, 0.5, Math.abs(r - 0.5) < 0.2 ? 0.5 : 0),
          ),
        skin: 0,
      },
    ),
  );
  for (const side of [1, -1]) {
    set.add(
      fur,
      loft(
        [
          { p: [side * L(0.001), L(0.001), L(0.0105)], w: L(0.0003), h: L(0.0003) },
          { p: [side * L(0.004), L(0.005), L(0.022)], w: L(0.00025), h: L(0.00025) },
          { p: [side * L(0.0062), L(0.0075), L(0.029)], w: L(0.0006), h: L(0.0006) },
          { p: [side * L(0.0066), L(0.0078), L(0.0305)], w: L(0.0002), h: L(0.0002) },
        ],
        { radial: 4, steps: 2, capEnd: true, colour: bodyC, skin: 0 },
      ),
    );
    set.add(wingMat, wing(side, span, bones.of(side > 0 ? 'wingL' : 'wingR')));
  }
  set.noShadow(fur);
  const blueprint = set.blueprint(bones);
  const owned: Array<{ dispose(): void }> = [...set.materials];
  if (map) owned.push(map);
  return { blueprint, owned, animate: (rig, seed) => new ButterflyAnimator(rig, seed, span) };
}

class ButterflyAnimator implements Animator {
  private readonly rig: RigInstance;
  private readonly rng: Rng;
  private readonly glide: Occasional;
  private readonly bask: Occasional;
  private readonly span: number;
  private phase: number;
  private flyW = 0;
  private glideW = 0;

  constructor(rig: RigInstance, seed: number, span: number) {
    this.rig = rig;
    this.rng = makeRng(seed ^ 0xb077);
    this.phase = this.rng();
    this.glide = new Occasional(this.rng, 1.2, 3.5, 0.5);
    this.bask = new Occasional(this.rng, 2, 6, 3.5);
    this.span = span;
  }

  update(dt: number, motion: Motion, speed: number, time: number): void {
    const flying = motion === 'fly' || motion === 'walk' || motion === 'run';
    this.flyW = approach(this.flyW, flying ? 1 : 0, 6, dt);
    this.glide.tick(dt, flying);
    this.bask.tick(dt, !flying);
    this.glideW = approach(this.glideW, this.glide.progress >= 0 ? 1 : 0, 10, dt);
    // About 7 beats a second (a touch slower at a hover), so each beat spans several frames.
    const rate = 6 + Math.min(3, speed * 1.5);
    this.phase += dt * rate * (1 - this.glideW * 0.9);
    const p = this.phase % 1;
    // Quick downstroke (0..0.4), slower upstroke, a moment's hold at the top.
    const stroke = p < 0.4 ? 1 - smoothstep(0, 0.4, p) : smoothstep(0.4, 0.92, p);
    const up = 1.3;
    const down = -0.45;
    const flap = down + (up - down) * stroke;
    const glideAngle = 0.12;
    const flyAngle = flap + (glideAngle - flap) * this.glideW;
    // Perched: wings closed over the back, opening slowly to bask now and then.
    const perched = 1.45 - this.bask.envelope * 1.25 + Math.sin(time * 1.3) * 0.04;
    const angle = perched + (flyAngle - perched) * this.flyW;
    this.rig.bones.get('wingL')!.rotation.z = angle;
    this.rig.bones.get('wingR')!.rotation.z = -angle;
    const body = this.rig.bones.get('body')!;
    // The body rises on each downstroke.
    body.position.y = this.flyW * (1 - this.glideW) * Math.sin(TAU * p) * this.span * 0.12;
    body.rotation.x = this.flyW * (-0.25 + 0.15 * Math.sin(TAU * p));
  }
}
