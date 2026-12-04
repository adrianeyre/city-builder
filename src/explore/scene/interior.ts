/**
 * Draws a room inside a Building (`interiors.ts`): floor, walls with windows and its doors, a lit
 * ceiling, and every piece of furniture, modelled from simple solids with proper materials (wood,
 * fabric, metal, glass, screens that glow). Pieces sharing a material are merged, so a room is a
 * few dozen draws however full it is. The club's dance floor lights up in time and its lights
 * sweep; screens and fish tanks glow.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOOR, type InteriorPlan, type Item } from '../interiors';
import { buildVenue, furnishVenue, type VenueExtras } from './venue';
import { TankFish, type TankWater } from './tankFish';

/** A seeded random number in [0, 1) for decoration (book colours, paintings). */
export function noise(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Draws a texture on a canvas (the browser's), repeating. */
export function canvasTexture(
  size: number,
  draw: (g: CanvasRenderingContext2D, size: number) => void,
  colour = true,
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  draw(g, size);
  const t = new CanvasTexture(canvas);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  if (colour) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The floor's texture and how many metres one repeat covers. */
export function floorTexture(
  kind: InteriorPlan['floor'],
  accent: number,
  seed: number,
): { map: Texture; metres: number; rough: number } {
  const r = noise(seed);
  switch (kind) {
    case 'wood':
      return {
        metres: 3,
        rough: 0.55,
        map: canvasTexture(512, (g, n) => {
          const plank = n / 8;
          for (let k = 0; k < 8; k++) {
            let y = 0;
            while (y < n) {
              const len = n * (0.35 + r() * 0.5);
              const base = new Color(0x9a6a3c).offsetHSL(
                (r() - 0.5) * 0.02,
                (r() - 0.5) * 0.1,
                (r() - 0.5) * 0.12,
              );
              g.fillStyle = `#${base.getHexString()}`;
              g.fillRect(k * plank, y, plank, len);
              // Grain.
              g.strokeStyle = 'rgba(60,35,15,0.18)';
              for (let l = 0; l < 6; l++) {
                g.beginPath();
                const x = k * plank + r() * plank;
                g.moveTo(x, y);
                g.bezierCurveTo(
                  x + (r() - 0.5) * 8,
                  y + len / 3,
                  x + (r() - 0.5) * 8,
                  y + (2 * len) / 3,
                  x,
                  y + len,
                );
                g.stroke();
              }
              g.fillStyle = 'rgba(40,22,10,0.55)';
              g.fillRect(k * plank, y, plank, 2);
              y += len;
            }
            g.fillStyle = 'rgba(40,22,10,0.6)';
            g.fillRect(k * plank, 0, 2, n);
          }
        }),
      };
    case 'tile':
      return {
        metres: 2.4,
        rough: 0.25,
        map: canvasTexture(512, (g, n) => {
          const t = n / 4;
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              const c = new Color(0xe9e7e2).offsetHSL(0, 0, (r() - 0.5) * 0.05);
              g.fillStyle = `#${c.getHexString()}`;
              g.fillRect(i * t, j * t, t, t);
            }
          g.fillStyle = '#b9b4ab';
          for (let i = 0; i <= 4; i++) {
            g.fillRect(i * t - 2, 0, 4, n);
            g.fillRect(0, i * t - 2, n, 4);
          }
        }),
      };
    case 'carpet':
      return {
        metres: 2,
        rough: 0.95,
        map: canvasTexture(256, (g, n) => {
          // The accent, muted towards grey.
          const base = new Color(accent).lerp(new Color(0x6f6a64), 0.55).multiplyScalar(0.55);
          g.fillStyle = `#${base.getHexString()}`;
          g.fillRect(0, 0, n, n);
          for (let k = 0; k < 4000; k++) {
            const c = base.clone().offsetHSL(0, 0, (r() - 0.5) * 0.12);
            g.fillStyle = `#${c.getHexString()}`;
            g.fillRect(r() * n, r() * n, 2, 2);
          }
          // A pattern: small diamonds.
          g.strokeStyle = `#${new Color(accent).multiplyScalar(0.6).getHexString()}`;
          g.lineWidth = 2;
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              const cx = (i + 0.5) * (n / 4);
              const cy = (j + 0.5) * (n / 4);
              g.beginPath();
              g.moveTo(cx, cy - 10);
              g.lineTo(cx + 10, cy);
              g.lineTo(cx, cy + 10);
              g.lineTo(cx - 10, cy);
              g.closePath();
              g.stroke();
            }
        }),
      };
    case 'stone':
      return {
        metres: 4,
        rough: 0.7,
        map: canvasTexture(512, (g, n) => {
          const t = n / 4;
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              const c = new Color(0xcfc6b4).offsetHSL(0, (r() - 0.5) * 0.05, (r() - 0.5) * 0.1);
              g.fillStyle = `#${c.getHexString()}`;
              g.fillRect(i * t, j * t, t, t);
              for (let k = 0; k < 200; k++) {
                g.fillStyle = `rgba(80,70,60,${r() * 0.12})`;
                g.fillRect(i * t + r() * t, j * t + r() * t, 3, 3);
              }
            }
          g.fillStyle = '#8c8475';
          for (let i = 0; i <= 4; i++) {
            g.fillRect(i * t - 2, 0, 4, n);
            g.fillRect(0, i * t - 2, n, 4);
          }
        }),
      };
    case 'dark':
      // A club's floor: near black, polished, flecked.
      return {
        metres: 3,
        rough: 0.22,
        map: canvasTexture(256, (g, n) => {
          g.fillStyle = '#16141c';
          g.fillRect(0, 0, n, n);
          for (let k = 0; k < 3000; k++) {
            const v = 20 + Math.floor(r() * 30);
            g.fillStyle = `rgba(${v},${v},${v + 8},0.6)`;
            g.fillRect(r() * n, r() * n, 2, 2);
          }
        }),
      };
    default:
      return {
        metres: 4,
        rough: 0.8,
        map: canvasTexture(256, (g, n) => {
          g.fillStyle = '#8d8f90';
          g.fillRect(0, 0, n, n);
          for (let k = 0; k < 6000; k++) {
            const v = 120 + Math.floor(r() * 40);
            g.fillStyle = `rgba(${v},${v},${v},0.35)`;
            g.fillRect(r() * n, r() * n, 2, 2);
          }
        }),
      };
  }
}

/** A painting: blocks and strokes of colour, different for each seed. */
function paintingTexture(seed: number): Texture {
  const r = noise(seed * 7 + 3);
  return canvasTexture(128, (g, n) => {
    const sky = new Color().setHSL(r(), 0.4, 0.6 + r() * 0.2);
    const land = new Color().setHSL(0.2 + r() * 0.2, 0.45, 0.35);
    g.fillStyle = `#${sky.getHexString()}`;
    g.fillRect(0, 0, n, n);
    g.fillStyle = `#${land.getHexString()}`;
    g.fillRect(0, n * (0.5 + r() * 0.2), n, n);
    for (let k = 0; k < 7; k++) {
      g.fillStyle = `#${new Color().setHSL(r(), 0.6, 0.45 + r() * 0.3).getHexString()}`;
      g.beginPath();
      g.arc(r() * n, r() * n, 4 + r() * 18, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Text on a sign (`EXIT`), lit. */
function signTexture(text: string, colour: string, ground: string): Texture {
  return canvasTexture(256, (g, n) => {
    g.fillStyle = ground;
    g.fillRect(0, 0, n, n);
    g.fillStyle = colour;
    g.font = `bold ${n * 0.42}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, n / 2, n / 2);
  });
}

/** The materials a room is made of. */
function materials(plan: InteriorPlan) {
  const std = (colour: number, rough = 0.7, metal = 0, extra: Partial<MeshStandardMaterial> = {}) =>
    Object.assign(
      new MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal }),
      extra,
    );
  const glow = (colour: number, strength = 1.6) =>
    new MeshStandardMaterial({
      color: 0x000000,
      emissive: colour,
      emissiveIntensity: strength,
      roughness: 0.4,
    });
  const accent = new Color(plan.accent);
  const fabric =
    plan.kind === 'theatre' || plan.kind === 'cinema'
      ? 0x8e1b2a
      : plan.kind === 'club'
        ? 0x3a1d4f
        : accent.clone().multiplyScalar(0.75).getHex();
  return {
    wall: std(plan.wall, 0.92),
    accent: std(plan.accent, 0.6),
    ceiling: std(plan.light === 'disco' || plan.light === 'dim' ? 0x18161f : 0xf4f2ee, 0.95),
    skirting: std(0x3b2f27, 0.6),
    wood: std(0x7a4e2d, 0.55),
    darkWood: std(0x4a2f1c, 0.5),
    lightWood: std(0xc49a6c, 0.6),
    fabric: std(fabric, 0.95),
    leather: std(0x2d2522, 0.55),
    white: std(0xf2f2f0, 0.5),
    linen: std(0xe9e4da, 0.95),
    metal: std(0xa7adb3, 0.35, 0.8),
    darkMetal: std(0x2a2d31, 0.45, 0.6),
    black: std(0x111214, 0.5),
    gold: std(0xc9a24a, 0.3, 1),
    green: std(0x1f6e3a, 0.95),
    leaf: std(0x2f7d32, 0.8),
    pot: std(0x9c5a3c, 0.8),
    marble: std(0xe8e4dc, 0.25),
    glass: new MeshStandardMaterial({
      color: 0xd6ecf5,
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.22,
    }),
    // Clear, lit water, so the fish swimming in it show (`tankFish.ts`).
    water: new MeshStandardMaterial({
      color: 0x3aa7d8,
      emissive: 0x0d5f8f,
      emissiveIntensity: 0.45,
      roughness: 0.05,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
    sand: std(0xd8c48e, 0.95),
    screen: glow(0xbfd8ff, 1.3),
    tv: glow(0x5aa0e6, 0.9),
    window: glow(0xcfe3f7, 1.1),
    lamp: glow(0xfff2d6, 2.2),
    candle: glow(0xffb347, 2.4),
    red: std(0xb3261e, 0.6),
    yellow: std(0xf2b705, 0.6),
    blue: std(0x2b5fb4, 0.6),
    rubber: std(0x1d1d1d, 0.9),
    felt: std(0x1d6b3a, 0.95),
    chalk: std(plan.kind === 'school' ? 0x24402f : 0xf6f6f6, plan.kind === 'school' ? 0.95 : 0.3),
    court: std(
      plan.kind === 'sport' && plan.floor === 'tile' ? 0xeaf6ff : 0xc98a4f,
      plan.floor === 'tile' ? 0.15 : 0.45,
    ),
    line: std(0xffffff, 0.6),
  };
}

export type Mats = ReturnType<typeof materials>;

/** Collects pieces by material and merges them into one mesh each. */
export class Kit {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);

  /** A piece: `geometry` (owned here) moved to (x, y, z) in the item's frame turned by `yaw`. */
  put(
    material: Material,
    geometry: BufferGeometry,
    frame: Matrix4,
    x: number,
    y: number,
    z: number,
    yaw = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ): void {
    this.q.setFromAxisAngle(this.up, yaw);
    this.m.compose(new Vector3(x, y, z), this.q, new Vector3(sx, sy, sz)).premultiply(frame);
    const g = geometry.clone().applyMatrix4(this.m);
    // Merged pieces must share attributes: positions, normals and uvs, indexed.
    if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    const list = this.parts.get(material) ?? [];
    list.push(g);
    this.parts.set(material, list);
  }

  build(into: Object3D): void {
    for (const [material, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new Mesh(merged, material);
      mesh.receiveShadow = true;
      into.add(mesh);
    }
    this.parts.clear();
  }
}

export const BOX = new BoxGeometry(1, 1, 1);
export const CYL = new CylinderGeometry(0.5, 0.5, 1, 16);
export const BALL = new SphereGeometry(0.5, 16, 12);
const LEAF = new IcosahedronGeometry(0.5, 1);
const GEM = new DodecahedronGeometry(0.5, 0);
const RING = new TorusGeometry(0.35, 0.08, 10, 24);
/** Lying flat, and a cylinder along x (a rail, a pipe). */
export const RING_FLAT = new TorusGeometry(0.35, 0.08, 10, 24).rotateX(Math.PI / 2);
export const ROD = new CylinderGeometry(0.5, 0.5, 1, 12).rotateZ(Math.PI / 2);

export interface InteriorRoom {
  readonly root: Group;
  /** Lights and screens move with the music and the time. */
  update(time: number, reduced: boolean): void;
  dispose(): void;
}

/** Builds the room for `plan`, its door's middle at (`origin.x` + door.x, `origin.z`). */
export function buildInterior(
  plan: InteriorPlan,
  origin: { x: number; z: number },
  seed: number,
  extras?: VenueExtras,
): InteriorRoom {
  const root = new Group();
  root.name = `interior:${plan.name}`;
  root.position.set(origin.x, 0, origin.z);
  const mats = materials(plan);
  const kit = new Kit();
  const own: Material[] = Object.values(mats);
  const textures: Texture[] = [];
  const { width: W, depth: D, height: H } = plan;
  const id = new Matrix4();
  const box = (m: Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
    kit.put(m, BOX, id, x, y, z, 0, w, h, d);

  // The floor.
  const floor = floorTexture(plan.floor, plan.accent, seed);
  textures.push(floor.map);
  floor.map.repeat.set(W / floor.metres, D / floor.metres);
  const floorMat = new MeshStandardMaterial({
    map: floor.map,
    roughness: floor.rough,
    metalness: 0,
  });
  own.push(floorMat);
  const floorMesh = new Mesh(new BoxGeometry(W, 0.1, D), floorMat);
  floorMesh.position.set(W / 2, -0.05, D / 2);
  floorMesh.receiveShadow = true;
  // A round room's floor is round (`venue.ts`).
  if (plan.round === undefined) root.add(floorMesh);

  // The big rooms (a tent, a stadium, a mill, a gallery) have walls of their own (`venue.ts`).
  const boxy = plan.round === undefined && !plan.open;
  const lamps: { x: number; z: number }[] = [];
  if (boxy) {
    // Walls (the back one in the accent where the room has a feature wall), skirting and a dado rail.
    const T = 0.2;
    const feature = plan.kind === 'home' || plan.kind === 'office' || plan.kind === 'shop';
    box(feature ? mats.accent : mats.wall, W / 2, H / 2, D + T / 2, W + 2 * T, H, T);
    box(mats.wall, -T / 2, H / 2, D / 2, T, H, D);
    box(mats.wall, W + T / 2, H / 2, D / 2, T, H, D);
    // The near wall, with the doorway.
    const side = (W - DOOR.width) / 2;
    box(mats.wall, side / 2, H / 2, -T / 2, side, H, T);
    box(mats.wall, W - side / 2, H / 2, -T / 2, side, H, T);
    box(mats.wall, W / 2, (H + DOOR.height) / 2, -T / 2, DOOR.width, H - DOOR.height, T);
    for (const [x, z, w, d] of [
      [W / 2, D - 0.01, W, 0.02],
      [0.01, D / 2, 0.02, D],
      [W - 0.01, D / 2, 0.02, D],
      [side / 2, 0.01, side, 0.02],
      [W - side / 2, 0.01, side, 0.02],
    ] as const) {
      box(mats.skirting, x, 0.07, z, w, 0.14, d);
      if (plan.kind !== 'club' && plan.kind !== 'works' && plan.kind !== 'garage')
        box(mats.accent, x, 1.0, z, w, 0.06, d);
    }
    // The doors (shut behind the Explorer), their frame, and an exit sign above.
    box(
      mats.darkWood,
      W / 2 - DOOR.width / 4,
      DOOR.height / 2,
      -0.05,
      DOOR.width / 2 - 0.04,
      DOOR.height,
      0.06,
    );
    box(
      mats.darkWood,
      W / 2 + DOOR.width / 4,
      DOOR.height / 2,
      -0.05,
      DOOR.width / 2 - 0.04,
      DOOR.height,
      0.06,
    );
    box(mats.metal, W / 2 - 0.12, 1.05, 0.0, 0.04, 0.3, 0.04);
    box(mats.metal, W / 2 + 0.12, 1.05, 0.0, 0.04, 0.3, 0.04);
    box(mats.skirting, W / 2 - DOOR.width / 2 - 0.05, DOOR.height / 2, 0.0, 0.1, DOOR.height, 0.08);
    box(mats.skirting, W / 2 + DOOR.width / 2 + 0.05, DOOR.height / 2, 0.0, 0.1, DOOR.height, 0.08);
    box(mats.skirting, W / 2, DOOR.height + 0.05, 0.0, DOOR.width + 0.2, 0.1, 0.08);
    const exitTex = signTexture('EXIT', '#ffffff', '#0b8a3c');
    textures.push(exitTex);
    const exitMat = new MeshStandardMaterial({
      map: exitTex,
      emissive: 0xffffff,
      emissiveMap: exitTex,
      emissiveIntensity: 1.2,
    });
    own.push(exitMat);
    const exit = new Mesh(new BoxGeometry(0.6, 0.25, 0.04), exitMat);
    exit.position.set(W / 2, Math.min(H - 0.25, DOOR.height + 0.3), 0.05);
    root.add(exit);
    // Windows down the side walls, daylight through them (not in a club, theatre or tank hall).
    if (plan.light === 'warm' || plan.light === 'cool') {
      const wy = Math.min(1.9, H / 2 + 0.2);
      const wh = Math.min(1.6, H - wy - 0.6);
      for (let z = 3; z < D - 1.5; z += 3.5)
        for (const x of [0.005, W - 0.005]) {
          box(mats.window, x, wy, z, 0.02, wh, 1.6);
          box(mats.white, x, wy - wh / 2 - 0.05, z, 0.12, 0.08, 1.75);
          box(mats.white, x, wy + wh / 2 + 0.03, z, 0.06, 0.06, 1.7);
          box(mats.white, x, wy, z, 0.06, wh, 0.05);
        }
    }

    // A club's walls have neon strips round them.
    if (plan.light === 'disco') {
      const neon = new MeshStandardMaterial({
        color: 0x000000,
        emissive: plan.accent,
        emissiveIntensity: 2.2,
      });
      own.push(neon);
      for (const y of [1.2, H - 0.4]) {
        box(neon, W / 2, y, D - 0.02, W, 0.05, 0.03);
        box(neon, 0.02, y, D / 2, 0.03, 0.05, D);
        box(neon, W - 0.02, y, D / 2, 0.03, 0.05, D);
      }
    }

    // The ceiling and its lights.
    box(mats.ceiling, W / 2, H + 0.05, D / 2, W + 2 * T, 0.1, D + 2 * T);
    for (let x = 2.5; x < W - 1; x += 4)
      for (let z = 2.5; z < D - 1; z += 4) {
        lamps.push({ x, z });
        if (plan.light === 'dim') kit.put(mats.lamp, CYL, id, x, H - 0.01, z, 0, 0.25, 0.02, 0.25);
        else if (plan.light !== 'disco') box(mats.lamp, x, H - 0.01, z, 1.2, 0.02, 0.6);
      }
  }

  // The furniture.
  const rand = noise(seed + 17);
  const paintings: Mesh[] = [];
  const tanks: TankWater[] = [];
  for (const it of plan.items) {
    const frame = new Matrix4().compose(
      new Vector3(it.x, 0, it.z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), it.yaw),
      new Vector3(1, 1, 1),
    );
    furnish(kit, mats, it, frame, rand, plan);
    // A fish tank's water has fish swimming in it (not the works' round vessels).
    if (it.type === 'tank' && it.w !== it.d)
      tanks.push({
        frame,
        y: 0.6 + (it.h - 0.6) / 2,
        w: it.w - 0.1,
        h: it.h - 0.75,
        d: it.d - 0.1,
      });
    if (it.type === 'frame') {
      const tex = paintingTexture(seed + paintings.length * 13);
      textures.push(tex);
      const m = new MeshStandardMaterial({ map: tex, roughness: 0.8 });
      own.push(m);
      const canvas = new Mesh(new BoxGeometry(it.w - 0.16, it.h - 0.16, 0.02), m);
      canvas.position.set(0, 1.6, 0.04);
      const holder = new Group();
      holder.applyMatrix4(frame);
      holder.add(canvas);
      root.add(holder);
      paintings.push(canvas);
    }
  }
  const fish = tanks.length > 0 ? new TankFish(tanks, seed) : null;
  if (fish) root.add(fish.root);
  const venue = buildVenue(plan, root, kit, mats, seed, extras);
  own.push(...venue.materials);
  textures.push(...venue.textures);
  kit.build(root);

  // Lights: a soft fill from all round and a few lamps (no shadows: the room is small and bright).
  const warm = plan.light === 'warm' || plan.light === 'dim';
  const fill = new HemisphereLight(
    warm ? 0xfff0dc : 0xeef4ff,
    0x3a3430,
    plan.light === 'dim' ? 0.45 : plan.light === 'disco' ? 0.3 : 0.62,
  );
  fill.position.set(W / 2, H, D / 2);
  root.add(fill);
  const points: PointLight[] = [];
  const reach = Math.max(W, D);
  const pick =
    lamps.length <= 4
      ? lamps
      : [
          lamps[0]!,
          lamps[lamps.length - 1]!,
          lamps[Math.floor(lamps.length / 3)]!,
          lamps[Math.floor((2 * lamps.length) / 3)]!,
        ];
  if (plan.light !== 'disco' && boxy)
    for (const l of pick) {
      const p = new PointLight(
        warm ? 0xffe2b8 : 0xf3f7ff,
        plan.light === 'dim' ? 5 : 8,
        reach,
        1.6,
      );
      p.position.set(l.x, H - 0.4, l.z);
      root.add(p);
      points.push(p);
    }
  // A stage or a screen gets its own light.
  const stage = plan.items.find(
    (i) => i.type === 'stage' || i.type === 'screen' || i.type === 'altar',
  );
  if (stage) {
    const p = new PointLight(stage.type === 'screen' ? 0xbfd8ff : 0xffe6c0, 18, 12, 1.4);
    p.position.set(stage.x, H - 0.8, stage.z - 2.5);
    root.add(p);
  }

  // The club: coloured lights sweeping round over a dance floor of lit tiles.
  const disco: PointLight[] = [];
  let tiles: InstancedMesh | null = null;
  const floorItem = plan.items.find((i) => i.type === 'dancefloor');
  if (plan.light === 'disco') {
    const colours = [0xff2bd6, 0x2bd9ff, 0xffd12b, 0x7c3cff];
    for (const c of colours) {
      const p = new PointLight(c, 16, reach, 1.4);
      p.position.set(W / 2, H - 0.5, D / 2);
      root.add(p);
      disco.push(p);
    }
    // A mirror ball.
    const ball = new Mesh(
      new SphereGeometry(0.35, 24, 16),
      new MeshStandardMaterial({
        color: 0xffffff,
        metalness: 1,
        roughness: 0.08,
        flatShading: true,
      }),
    );
    own.push(ball.material as Material);
    ball.position.set(floorItem?.x ?? W / 2, H - 0.6, floorItem?.z ?? D / 2);
    ball.name = 'mirror-ball';
    root.add(ball);
  }
  if (floorItem) {
    const n = Math.max(1, Math.floor(floorItem.w / 0.8));
    const m = Math.max(1, Math.floor(floorItem.d / 0.8));
    // Unlit, so each tile shows its own colour as a light would.
    const tileMat = new MeshBasicMaterial({ color: 0xffffff });
    own.push(tileMat);
    tiles = new InstancedMesh(new BoxGeometry(0.76, 0.04, 0.76), tileMat, n * m);
    const t = new Matrix4();
    let k = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        t.makeTranslation(
          floorItem.x - (n * 0.8) / 2 + 0.4 + i * 0.8,
          0.02,
          floorItem.z - (m * 0.8) / 2 + 0.4 + j * 0.8,
        );
        tiles.setMatrixAt(k, t);
        tiles.setColorAt(k, new Color(0x000000));
        k += 1;
      }
    tiles.userData['grid'] = [n, m];
    root.add(tiles);
  }

  const colour = new Color();
  return {
    root,
    update(time, reduced) {
      venue.update(time, reduced);
      fish?.update(time, reduced);
      const beat = reduced ? 0 : time;
      disco.forEach((p, k) => {
        const a = beat * (0.6 + k * 0.17) + (k * Math.PI) / 2;
        const r = Math.min(W, D) * 0.3;
        p.position.set(W / 2 + Math.cos(a) * r, H - 0.5, D / 2 + Math.sin(a) * r);
        p.intensity = 10 + 8 * (0.5 + 0.5 * Math.sin(beat * 4 + k));
      });
      if (tiles) {
        const [n, m] = tiles.userData['grid'] as [number, number];
        const step = Math.floor(beat * 2.2);
        let k = 0;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < m; j++) {
            const h = ((i * 7 + j * 13 + step * 5) % 12) / 12;
            const on = (i + j + step) % 3 !== 0;
            colour.setHSL(h, 0.9, on ? 0.5 : 0.08);
            tiles.setColorAt(k++, colour);
          }
        if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
      }
      const ball = root.getObjectByName('mirror-ball');
      if (ball) ball.rotation.y = beat * 0.8;
    },
    dispose() {
      venue.dispose();
      fish?.dispose();
      root.traverse((o) => {
        const mesh = o as Mesh;
        // An InstancedMesh's own dispose frees its instance matrix and colour buffers.
        if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      for (const m of own) m.dispose();
      for (const t of textures) t.dispose();
      root.removeFromParent();
    },
  };
}

/** Models one item into the kit, in its own frame (its front facing +z). */
function furnish(
  kit: Kit,
  m: Mats,
  it: Item,
  f: Matrix4,
  rand: () => number,
  plan: InteriorPlan,
): void {
  const { w, d, h } = it;
  const b = (mat: Material, x: number, y: number, z: number, sw: number, sh: number, sd: number) =>
    kit.put(mat, BOX, f, x, y, z, 0, sw, sh, sd);
  const c = (mat: Material, x: number, y: number, z: number, r: number, ch: number) =>
    kit.put(mat, CYL, f, x, y, z, 0, r * 2, ch, r * 2);
  const legs = (mat: Material, top: number, inset = 0.05, size = 0.04) => {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        b(mat, sx * (w / 2 - inset), top / 2, sz * (d / 2 - inset), size, top, size);
  };
  switch (it.type) {
    case 'bar':
    case 'counter': {
      const body = it.type === 'bar' ? m.darkWood : m.lightWood;
      b(body, 0, (h - 0.05) / 2, 0, w, h - 0.05, d);
      b(it.type === 'bar' ? m.marble : m.white, 0, h - 0.025, 0.02, w + 0.06, 0.05, d + 0.1);
      b(m.accent, 0, 0.25, d / 2 + 0.005, w, 0.05, 0.01);
      if (it.type === 'bar') {
        kit.put(m.metal, ROD, f, 0, 0.2, d / 2 + 0.18, 0, w, 0.05, 0.05);
        // Bottles on the back shelf.
        for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.16)
          c(rand() < 0.5 ? m.glass : m.green, x, h + 0.16, -d / 2 + 0.12, 0.035, 0.3);
      } else {
        // A till.
        b(m.darkMetal, w / 4, h + 0.12, -0.05, 0.35, 0.2, 0.3);
        b(m.tv, w / 4, h + 0.27, -0.12, 0.3, 0.16, 0.02);
      }
      break;
    }
    case 'stool':
      c(m.leather, 0, h - 0.04, 0, 0.2, 0.08);
      c(m.metal, 0, (h - 0.08) / 2, 0, 0.025, h - 0.08);
      c(m.metal, 0, 0.015, 0, 0.18, 0.03);
      kit.put(m.metal, RING_FLAT, f, 0, 0.26, 0, 0, 0.42, 0.5, 0.42);
      break;
    case 'chair': {
      const seat = 0.44;
      const audience = plan.kind === 'theatre' || plan.kind === 'cinema';
      const top = audience ? m.fabric : plan.kind === 'office' ? m.leather : m.wood;
      b(top, 0, seat, 0, w * 0.85, 0.06, d * 0.85);
      b(top, 0, (seat + h) / 2 + 0.03, -d * 0.4, w * 0.85, h - seat, 0.06);
      if (audience) {
        b(m.darkWood, -w / 2 + 0.02, seat * 0.9, 0, 0.04, seat * 1.4, d * 0.8);
        b(m.darkWood, w / 2 - 0.02, seat * 0.9, 0, 0.04, seat * 1.4, d * 0.8);
      } else {
        for (const sx of [-1, 1])
          for (const sz of [-1, 1])
            b(
              plan.kind === 'office' ? m.darkMetal : m.darkWood,
              sx * w * 0.36,
              seat / 2,
              sz * d * 0.36,
              0.035,
              seat,
              0.035,
            );
      }
      break;
    }
    case 'table': {
      const round = Math.abs(w - d) < 0.05 && w < 1;
      if (round) {
        c(m.wood, 0, h - 0.025, 0, w / 2, 0.05);
        c(m.darkMetal, 0, h / 2, 0, 0.04, h);
        c(m.darkMetal, 0, 0.02, 0, w / 4, 0.04);
      } else {
        b(plan.light === 'disco' ? m.black : m.wood, 0, h - 0.025, 0, w, 0.05, d);
        // A casino's gaming tables are baize.
        if (plan.name === 'Casino') b(m.felt, 0, h + 0.005, 0, w - 0.12, 0.012, d - 0.12);
        legs(m.darkWood, h - 0.05);
      }
      if (h > 0.6 && rand() < 0.6) c(m.glass, w * 0.2, h + 0.06, 0, 0.04, 0.12);
      break;
    }
    case 'sofa':
      b(m.fabric, 0, 0.22, 0.05, w, 0.3, d - 0.1);
      b(m.fabric, 0, 0.42, 0.08, w - 0.3, 0.12, d - 0.28);
      b(m.fabric, 0, 0.58, -d / 2 + 0.12, w, 0.6, 0.24);
      b(m.fabric, -w / 2 + 0.09, 0.4, 0.05, 0.18, 0.4, d - 0.1);
      b(m.fabric, w / 2 - 0.09, 0.4, 0.05, 0.18, 0.4, d - 0.1);
      b(m.accent, -w / 4, 0.62, -d / 2 + 0.32, 0.35, 0.3, 0.12);
      break;
    case 'bed':
      b(m.darkWood, 0, 0.2, 0, w, 0.25, d);
      b(m.linen, 0, 0.42, 0, w - 0.08, 0.2, d - 0.08);
      b(m.accent, 0, 0.54, 0.25, w - 0.04, 0.05, d * 0.6);
      b(m.white, 0, 0.58, -d / 2 + 0.3, w * 0.7, 0.12, 0.35);
      b(m.darkWood, 0, 0.55, -d / 2 + 0.03, w, 1.1, 0.06);
      break;
    case 'shelf': {
      b(m.wood, 0, h / 2, -d / 2 + 0.02, w, h, 0.04);
      b(m.wood, -w / 2 + 0.02, h / 2, 0, 0.04, h, d);
      b(m.wood, w / 2 - 0.02, h / 2, 0, 0.04, h, d);
      const shelves = Math.max(2, Math.round(h / 0.4));
      const shop = plan.kind === 'shop';
      // Double-sided where it stands in the middle of the room (aisles).
      const both = d > 0.6;
      for (let k = 0; k <= shelves; k++) {
        const y = 0.06 + (k * (h - 0.1)) / shelves;
        b(m.wood, 0, y, 0, w - 0.04, 0.03, d - 0.02);
        if (k === shelves) break;
        for (const zs of both ? [-1, 1] : [1]) {
          let x = -w / 2 + 0.06;
          while (x < w / 2 - 0.12) {
            const bw = shop ? 0.18 + rand() * 0.12 : 0.03 + rand() * 0.04;
            const bh = shop ? 0.15 + rand() * 0.15 : 0.2 + rand() * 0.1;
            const mat = [m.red, m.blue, m.yellow, m.green, m.accent, m.white][
              Math.floor(rand() * 6)
            ]!;
            b(
              mat,
              x + bw / 2,
              y + 0.015 + bh / 2,
              zs * (both ? d / 4 : 0.02),
              bw - 0.01,
              bh,
              both ? d / 2 - 0.06 : d - 0.08,
            );
            x += bw + (shop ? 0.03 : 0.005);
          }
        }
      }
      break;
    }
    case 'desk':
      b(plan.kind === 'theatre' ? m.darkWood : m.lightWood, 0, h - 0.02, 0, w, 0.04, d);
      if (plan.kind === 'theatre')
        b(m.darkWood, 0, (h - 0.04) / 2, d / 2 - 0.02, w, h - 0.04, 0.04);
      else {
        b(m.darkMetal, -w / 2 + 0.04, (h - 0.04) / 2, 0, 0.04, h - 0.04, d - 0.1);
        b(m.darkMetal, w / 2 - 0.04, (h - 0.04) / 2, 0, 0.04, h - 0.04, d - 0.1);
      }
      if (plan.kind === 'office' || plan.kind === 'works' || plan.kind === 'school') {
        // A monitor and a keyboard.
        b(m.black, 0, h + 0.27, -d / 4, 0.55, 0.34, 0.03);
        b(m.screen, 0, h + 0.27, -d / 4 + 0.017, 0.5, 0.3, 0.005);
        b(m.darkMetal, 0, h + 0.06, -d / 4 - 0.02, 0.05, 0.12, 0.05);
        b(m.darkMetal, 0, h + 0.01, d / 8, 0.42, 0.02, 0.14);
      } else if (plan.kind !== 'theatre') {
        b(m.white, 0.2, h + 0.01, 0, 0.3, 0.01, 0.22);
      }
      break;
    case 'screen':
      b(m.black, 0, h / 2 + (h > 2 ? 1 : 0.55), 0, w + 0.1, h + 0.1, d);
      b(it.h > 2 ? m.screen : m.tv, 0, h / 2 + (h > 2 ? 1 : 0.55), d / 2 + 0.002, w, h, 0.005);
      if (h <= 2) b(m.darkWood, 0, 0.25, 0, w + 0.2, 0.5, 0.45);
      break;
    case 'stage': {
      b(m.darkWood, 0, h / 2, 0, w, h, d);
      b(m.wood, 0, h - 0.02, 0, w, 0.04, d);
      // Curtains at either side and along the back.
      const curtain = plan.kind === 'theatre' ? m.fabric : m.accent;
      for (const sx of [-1, 1])
        b(curtain, sx * (w / 2 - 0.6), h + 2.2, d / 2 - 0.3, 1.2, 4.4, 0.15);
      b(curtain, 0, h + 2.6, -d / 2 + 0.1, w, 5.2 - h, 0.1);
      // Footlights.
      for (let x = -w / 2 + 1; x < w / 2 - 0.5; x += 1)
        b(m.lamp, x, h + 0.04, d / 2 - 0.1, 0.2, 0.05, 0.06);
      break;
    }
    case 'pew':
      b(m.wood, 0, 0.44, 0.05, w, 0.05, d - 0.15);
      b(m.wood, 0, 0.72, -d / 2 + 0.05, w, 0.55, 0.05);
      b(m.darkWood, -w / 2 + 0.03, 0.47, 0, 0.06, 0.94, d);
      b(m.darkWood, w / 2 - 0.03, 0.47, 0, 0.06, 0.94, d);
      b(m.darkWood, 0, 0.2, -d / 2 + 0.12, w, 0.4, 0.04);
      break;
    case 'altar':
      b(m.marble, 0, h / 2, 0, w, h, d);
      b(m.white, 0, h + 0.01, 0, w + 0.1, 0.02, d + 0.06);
      b(m.accent, 0, h - 0.25, d / 2 + 0.04, w * 0.35, 0.5, 0.01);
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) {
        c(m.gold, x, h + 0.06, 0, 0.06, 0.1);
        c(m.white, x, h + 0.25, 0, 0.025, 0.3);
        kit.put(m.candle, BALL, f, x, h + 0.44, 0, 0, 0.04, 0.07, 0.04);
      }
      kit.put(m.gold, RING, f, 0, h + 0.4, 0, 0, 0.7, 0.7, 0.7);
      break;
    case 'case':
      b(m.darkWood, 0, 0.45, 0, w, 0.9, d);
      b(m.glass, 0, 1.25, 0, w - 0.04, 0.7, d - 0.04);
      kit.put(rand() < 0.5 ? m.gold : m.pot, GEM, f, 0, 1.12, 0, rand() * 3, 0.32, 0.32, 0.32);
      break;
    case 'plinth':
      b(m.marble, 0, 0.5, 0, w * 0.6, 1, d * 0.6);
      b(m.marble, 0, 1.02, 0, w * 0.7, 0.04, d * 0.7);
      kit.put(
        rand() < 0.5 ? m.gold : m.metal,
        rand() < 0.5 ? GEM : LEAF,
        f,
        0,
        1.4,
        0,
        rand() * 3,
        0.45,
        0.7,
        0.45,
      );
      break;
    case 'frame':
      b(m.gold, 0, 1.6, 0.01, w, h, 0.04);
      break;
    case 'machine':
      if (h >= 2.5) {
        // Plant: a big housing, pipes, a hazard stripe and a lit panel.
        b(m.metal, 0, h / 2, 0, w, h, d);
        b(m.yellow, 0, 0.15, d / 2 + 0.005, w, 0.3, 0.01);
        b(m.darkMetal, 0, h * 0.65, d / 2 + 0.01, w * 0.4, h * 0.25, 0.02);
        b(m.screen, 0, h * 0.65, d / 2 + 0.025, w * 0.3, h * 0.15, 0.005);
        c(m.darkMetal, -w / 2 + 0.3, h + 0.8, 0, 0.15, 1.6);
        kit.put(m.metal, ROD, f, 0, h - 0.4, -d / 2 + 0.15, 0, w, 0.25, 0.25);
      } else if (plan.kind === 'arcade' && plan.name === 'Bowling alley') {
        b(m.darkMetal, 0, h / 2, 0, w, h, d);
        b(m.screen, 0, h * 0.7, d / 2 + 0.005, w * 0.8, h * 0.4, 0.005);
        for (let k = 0; k < 5; k++) c(m.white, (k - 2) * 0.22, 0.2, d / 2 + 0.3, 0.06, 0.38);
      } else {
        // An arcade or slot cabinet: body, a lit screen tilted back, buttons and a marquee.
        b(m.black, 0, h / 2, 0, w * 0.9, h, d);
        b(m.accent, -w * 0.45, h / 2, 0, 0.02, h, d);
        b(m.accent, w * 0.45, h / 2, 0, 0.02, h, d);
        kit.put(m.screen, BOX, f, 0, h * 0.68, d / 2 - 0.04, 0, w * 0.7, h * 0.28, 0.02);
        b(m.darkMetal, 0, h * 0.48, d / 2 + 0.08, w * 0.85, 0.05, 0.25);
        for (const x of [-0.18, 0, 0.18])
          c(rand() < 0.5 ? m.red : m.yellow, x, h * 0.5, d / 2 + 0.12, 0.03, 0.03);
        b(m.lamp, 0, h - 0.12, d / 2 + 0.01, w * 0.85, 0.18, 0.01);
      }
      break;
    case 'locker':
      b(m.metal, 0, h / 2, 0, w - 0.02, h, d);
      b(m.darkMetal, 0, h / 2, d / 2 + 0.003, 0.01, h - 0.1, 0.005);
      for (let y = 0.4; y < h; y += 0.6)
        b(m.darkMetal, w * 0.3, y, d / 2 + 0.005, 0.12, 0.02, 0.01);
      break;
    case 'bench':
      for (let k = 0; k < 3; k++)
        b(m.wood, 0, 0.44, -d / 2 + 0.08 + (k * (d - 0.16)) / 2, w, 0.04, 0.12);
      for (const sx of [-1, 1]) b(m.darkMetal, sx * (w / 2 - 0.1), 0.21, 0, 0.05, 0.42, d - 0.05);
      break;
    case 'plant':
      c(m.pot, 0, 0.2, 0, w * 0.35, 0.4);
      c(m.leather, 0, 0.39, 0, w * 0.32, 0.02);
      for (let k = 0; k < 5; k++)
        kit.put(
          m.leaf,
          LEAF,
          f,
          (rand() - 0.5) * w * 0.5,
          0.5 + (h - 0.5) * (0.35 + rand() * 0.55),
          (rand() - 0.5) * d * 0.5,
          rand() * 3,
          w * 0.6,
          w * 0.6,
          w * 0.6,
        );
      break;
    case 'rug':
      b(m.accent, 0, 0.008, 0, w, 0.016, d);
      b(m.linen, 0, 0.01, 0, w - 0.3, 0.016, d - 0.3);
      b(m.accent, 0, 0.012, 0, w - 0.5, 0.016, d - 0.5);
      break;
    case 'dancefloor':
      b(m.black, 0, 0.01, 0, w + 0.2, 0.02, d + 0.2);
      break;
    case 'booth':
      b(m.black, 0, h / 2, 0, w, h, d);
      b(m.accent, 0, h * 0.55, d / 2 + 0.005, w * 0.9, 0.06, 0.01);
      b(m.lamp, 0, h * 0.3, d / 2 + 0.005, w * 0.9, 0.03, 0.01);
      for (const x of [-w / 4, w / 4]) {
        b(m.darkMetal, x, h + 0.04, 0, 0.5, 0.08, 0.4);
        c(m.black, x, h + 0.09, 0, 0.15, 0.02);
      }
      b(m.metal, 0, h + 0.1, -0.05, 0.32, 0.02, 0.22);
      break;
    case 'speaker':
      b(m.black, 0, h / 2, 0, w, h, d);
      for (const [y, r] of [
        [h * 0.3, 0.3],
        [h * 0.65, 0.2],
        [h * 0.87, 0.08],
      ] as const)
        kit.put(m.darkMetal, CYL, f, 0, y, d / 2 + 0.01, 0, r * 2, 0.02, r * 2);
      break;
    case 'pooltable':
      b(m.darkWood, 0, h - 0.08, 0, w, 0.16, d);
      b(m.felt, 0, h + 0.005, 0, w - 0.2, 0.02, d - 0.2);
      legs(m.darkWood, h - 0.16, 0.15, 0.12);
      for (let k = 0; k < 8; k++)
        kit.put(
          [m.red, m.yellow, m.blue, m.white, m.black][k % 5]!,
          BALL,
          f,
          (rand() - 0.5) * (w - 0.5),
          h + 0.04,
          (rand() - 0.5) * (d - 0.5),
          0,
          0.06,
          0.06,
          0.06,
        );
      break;
    case 'tank':
      if (w === d) {
        // A round tank (the works' vessels).
        c(m.metal, 0, h / 2, 0, w / 2, h);
        c(m.darkMetal, 0, h + 0.05, 0, w / 2 + 0.05, 0.1);
        kit.put(m.yellow, RING_FLAT, f, 0, h * 0.3, 0, 0, w * 1.45, w * 1.45, w * 1.45);
      } else {
        b(m.darkWood, 0, 0.3, 0, w, 0.6, d);
        b(m.water, 0, 0.6 + (h - 0.6) / 2, 0, w - 0.06, h - 0.6, d - 0.06);
        b(m.sand, 0, 0.66, 0, w - 0.1, 0.1, d - 0.1);
        // Rocks on the sand (the fish swim round them: `tankFish.ts`).
        for (let k = 0; k < 3; k++)
          kit.put(
            m.white,
            BALL,
            f,
            (rand() - 0.5) * (w - 0.6),
            0.74,
            (rand() - 0.5) * (d - 0.3),
            0,
            0.22,
            0.14,
            0.16,
          );
        for (let k = 0; k < 4; k++)
          kit.put(
            m.leaf,
            LEAF,
            f,
            (rand() - 0.5) * (w - 0.4),
            0.85,
            (rand() - 0.5) * (d - 0.3),
            0,
            0.15,
            0.5,
            0.15,
          );
      }
      break;
    case 'board':
      b(m.metal, 0, 1.5, 0, w + 0.08, h + 0.08, 0.03);
      b(m.chalk, 0, 1.5, 0.02, w, h, 0.01);
      break;
    case 'crate':
      b(m.lightWood, 0, h / 2, 0, w, h, d);
      b(m.wood, 0, h / 2, d / 2 + 0.005, w, 0.08, 0.01);
      b(m.wood, 0, h / 2, -d / 2 - 0.005, w, 0.08, 0.01);
      break;
    case 'workbench':
      b(m.wood, 0, h - 0.03, 0, w, 0.06, d);
      legs(m.darkMetal, h - 0.06);
      b(m.darkMetal, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1);
      b(m.red, -w / 4, h + 0.1, 0, 0.45, 0.2, 0.22);
      b(m.metal, w / 5, h + 0.02, 0.1, 0.3, 0.03, 0.05);
      b(m.metal, 0, h + 0.6, -d / 2 + 0.02, w, 1.0, 0.02);
      break;
    case 'treadmill':
      b(m.darkMetal, 0, 0.08, 0, w, 0.16, d);
      b(m.rubber, 0, 0.165, 0.05, w - 0.15, 0.01, d - 0.3);
      for (const sx of [-1, 1])
        b(m.metal, sx * (w / 2 - 0.04), 0.65, -d / 2 + 0.15, 0.05, 1.1, 0.05);
      b(m.darkMetal, 0, h - 0.05, -d / 2 + 0.2, w, 0.2, 0.2);
      b(m.screen, 0, h - 0.02, -d / 2 + 0.31, w * 0.4, 0.12, 0.005);
      break;
    case 'cabinet':
      b(m.white, 0, h / 2, 0, w, h, d);
      b(m.metal, 0, h * 0.7, d / 2 + 0.01, 0.15, 0.02, 0.02);
      break;
    case 'court': {
      b(m.court, 0, 0.012, 0, w, 0.02, d);
      const line = 0.06;
      b(m.line, 0, 0.024, d / 2 - line / 2, w, 0.004, line);
      b(m.line, 0, 0.024, -d / 2 + line / 2, w, 0.004, line);
      b(m.line, -w / 2 + line / 2, 0.024, 0, line, 0.004, d);
      b(m.line, w / 2 - line / 2, 0.024, 0, line, 0.004, d);
      b(m.line, 0, 0.024, 0, w, 0.004, line);
      kit.put(
        m.line,
        RING_FLAT,
        f,
        0,
        0.026,
        0,
        0,
        Math.min(w, d) * 0.6,
        0.02,
        Math.min(w, d) * 0.6,
      );
      break;
    }
    default:
      furnishVenue(kit, m, it, f);
  }
}
