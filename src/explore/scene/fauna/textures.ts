/**
 * Coat, plumage, scale and wing patterns for the fauna, painted in code onto canvases (there are
 * no image files). Coat masks (giraffe patches, Holstein patches, Dalmatian spots, mottled and
 * vermiculated feathers) tile in both directions, because the coat shader projects them onto the
 * body from three sides. Fish and butterfly maps are painted in the uv space of their parts.
 *
 * Without a DOM (the unit tests run in node) there is no canvas, and every painter returns null;
 * the animals then show their plain vertex colours.
 */
import {
  CanvasTexture,
  LinearSRGBColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { makeRng, range, type Rng } from './rng';

type Ctx = CanvasRenderingContext2D;

/** A canvas of the given size, or null where there is no DOM. */
function canvas(w: number, h: number): { c: HTMLCanvasElement; g: Ctx } | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  return { c, g };
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function toTexture(c: HTMLCanvasElement, colour: boolean, repeat = true): Texture {
  const t = new CanvasTexture(c);
  t.colorSpace = colour ? SRGBColorSpace : LinearSRGBColorSpace;
  if (repeat) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
  }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Writes a greyscale mask computed per pixel. */
function maskTexture(size: number, f: (u: number, v: number) => number): Texture | null {
  const cv = canvas(size, size);
  if (!cv) return null;
  const img = cv.g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const m = Math.max(0, Math.min(1, f(x / size, y / size)));
      const o = (y * size + x) * 4;
      const b = Math.round(m * 255);
      img.data[o] = b;
      img.data[o + 1] = b;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  cv.g.putImageData(img, 0, 0);
  return toTexture(cv.c, false);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Distances to the nearest and second-nearest of `points`, wrapping round the unit square. */
function nearest2(
  points: ReadonlyArray<readonly [number, number]>,
  u: number,
  v: number,
): [number, number] {
  let d1 = 9;
  let d2 = 9;
  for (const [px, py] of points) {
    let dx = Math.abs(u - px);
    let dy = Math.abs(v - py);
    if (dx > 0.5) dx = 1 - dx;
    if (dy > 0.5) dy = 1 - dy;
    const d = Math.hypot(dx, dy);
    if (d < d1) {
      d2 = d1;
      d1 = d;
    } else if (d < d2) d2 = d;
  }
  return [d1, d2];
}

/** Periodic value noise on the unit square, `cells` lattice cells across. */
function tileNoise(rng: Rng, cells: number): (u: number, v: number) => number {
  const grid = Array.from({ length: cells * cells }, () => rng());
  const g = (i: number, j: number): number =>
    grid[(((i % cells) + cells) % cells) + cells * (((j % cells) + cells) % cells)]!;
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = g(i, j) + (g(i + 1, j) - g(i, j)) * sx;
    const b = g(i, j + 1) + (g(i + 1, j + 1) - g(i, j + 1)) * sx;
    return a + (b - a) * sy;
  };
}

function fbm(rng: Rng, base: number, octaves: number): (u: number, v: number) => number {
  const layers = Array.from({ length: octaves }, (_, o) => tileNoise(rng, base * 2 ** o));
  return (u, v) => {
    let s = 0;
    let a = 0.5;
    let total = 0;
    for (const l of layers) {
      s += l(u, v) * a;
      total += a;
      a *= 0.5;
    }
    return s / total;
  };
}

/** Reticulated giraffe: large polygonal patches parted by narrow cream lines. 1 = patch. */
export function giraffeMask(seed: number): Texture | null {
  const rng = makeRng(seed);
  const pts: Array<[number, number]> = [];
  // Jittered grid, so the patches are even in size like a real reticulated giraffe's.
  const n = 5;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      pts.push([(i + range(rng, 0.2, 0.8)) / n, (j + range(rng, 0.2, 0.8)) / n]);
    }
  }
  const wobble = fbm(makeRng(seed + 7), 8, 3);
  return maskTexture(512, (u, v) => {
    const w = (wobble(u, v) - 0.5) * 0.03;
    const [d1, d2] = nearest2(pts, u + w, v - w);
    const edge = d2 - d1;
    return smoothstep(0.012, 0.02, edge) * (0.86 + 0.14 * wobble(v, u));
  });
}

/** Holstein: big irregular black patches. 1 = patch. */
export function holsteinMask(seed: number): Texture | null {
  const f = fbm(makeRng(seed), 3, 4);
  return maskTexture(256, (u, v) => smoothstep(0.5, 0.53, f(u, v)));
}

/** Dalmatian: round, slightly irregular spots of mixed sizes. 1 = spot. */
export function spotMask(seed: number): Texture | null {
  const rng = makeRng(seed);
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < 70; i++) spots.push([rng(), rng(), range(rng, 0.018, 0.04)]);
  const wob = fbm(makeRng(seed + 3), 16, 2);
  return maskTexture(256, (u, v) => {
    let m = 0;
    const k = 0.85 + 0.3 * wob(u, v);
    for (const [x, y, r] of spots) {
      let dx = Math.abs(u - x);
      let dy = Math.abs(v - y);
      if (dx > 0.5) dx = 1 - dx;
      if (dy > 0.5) dy = 1 - dy;
      if (dx > 0.06 || dy > 0.06) continue;
      const d = Math.hypot(dx, dy) / (r * k);
      m = Math.max(m, smoothstep(1.05, 0.9, d));
    }
    return m;
  });
}

/**
 * Mottled feathers (a mallard duck, a brown hen): rows of overlapping feathers, each with a dark
 * centre along its shaft and a pale fringe, irregular in size, strength and placement so that the
 * rows do not read as a grid of dots.
 */
export function mottleMask(seed: number): Texture | null {
  const rng = makeRng(seed);
  const rows = 12;
  const jitter = Array.from({ length: rows * rows * 3 }, () => rng());
  const n = fbm(makeRng(seed + 1), 6, 3);
  return maskTexture(256, (u, v) => {
    const warp = n(u, v);
    const y = v * rows + warp * 0.6;
    const j = Math.floor(y);
    const jj = ((j % rows) + rows) % rows;
    const x = u * rows + (jj % 2) * 0.5 + warp * 0.4;
    const i = Math.floor(x);
    const ii = ((i % rows) + rows) % rows;
    const k = (ii + rows * jj) * 3;
    const r0 = jitter[k]!;
    const r1 = jitter[k + 1]!;
    const r2 = jitter[k + 2]!;
    const fx = x - i - 0.5 + (r1 - 0.5) * 0.25;
    const fy = y - j;
    // A dark arrowhead along the shaft, widest two-thirds of the way down the feather.
    const width = (0.12 + 0.22 * r2) * Math.sin(Math.PI * Math.min(1, fy * 1.1));
    const shaft = smoothstep(width, width * 0.4, Math.abs(fx)) * smoothstep(0.05, 0.3, fy);
    // A paler fringe at the feather's edge.
    const fringe = smoothstep(0.38, 0.5, Math.abs(fx)) * 0.15;
    const strength = r0 < 0.15 ? 0.25 : 0.55 + 0.45 * r0;
    return clamp01(shaft * strength * (0.75 + 0.5 * warp) - fringe);
  });
}

/** Fine wavy grey lines, like a drake mallard's vermiculated flanks. 1 = dark line. */
export function vermiculateMask(seed: number): Texture | null {
  const n = fbm(makeRng(seed), 8, 2);
  return maskTexture(256, (u, v) => {
    const s = Math.sin((v * 48 + n(u, v) * 6) * Math.PI * 2);
    return smoothstep(0.55, 0.95, s) * 0.8;
  });
}

/** Overlapping scale arcs for fish, as a mild light/dark multiplier (grey 0.5 = none). */
export function scaleMask(): Texture | null {
  return maskTexture(256, (u, v) => {
    const rows = 16;
    const y = v * rows;
    const j = Math.floor(y);
    const x = u * rows * 2 + (j % 2) * 0.5;
    const fx = x - Math.floor(x) - 0.5;
    const fy = y - j;
    const d = Math.hypot(fx, fy * 0.9);
    return 0.5 + 0.5 * smoothstep(0.42, 0.5, d) - 0.25 * smoothstep(0.5, 0.2, d) * fy;
  });
}

// --- Fish colour maps (u along nose → tail, v around, 0 = top) -----------------------------------

export type KoiPattern = 'kohaku' | 'sanke' | 'showa' | 'ogon';

/** A koi's skin: white, orange-red and black patches over the back, a pale belly. */
export function koiMap(pattern: KoiPattern, seed: number): Texture | null {
  const cv = canvas(256, 256);
  if (!cv) return null;
  const { g } = cv;
  const rng = makeRng(seed);
  const base = pattern === 'ogon' ? '#e0a83a' : pattern === 'showa' ? '#1c1a1a' : '#f4f1ea';
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  const blobs = (fill: string, count: number, min: number, max: number, belly: boolean): void => {
    g.fillStyle = fill;
    for (let i = 0; i < count; i++) {
      const x = range(rng, 20, 220);
      // Keep to the back (v near 0 or 1) unless allowed onto the flanks.
      const back = range(rng, -0.22, 0.22) * (belly ? 1.6 : 1);
      const y = ((back + 1) % 1) * 256;
      const rx = range(rng, min, max);
      const ry = rx * range(rng, 0.6, 1.1);
      for (const dy of [-256, 0, 256]) {
        g.beginPath();
        g.ellipse(x, y + dy, rx, ry, range(rng, 0, Math.PI), 0, Math.PI * 2);
        g.fill();
      }
    }
  };
  if (pattern === 'kohaku') blobs('#d8401c', 5, 18, 34, false);
  if (pattern === 'sanke') {
    blobs('#d8401c', 4, 16, 30, false);
    blobs('#141212', 7, 5, 11, false);
  }
  if (pattern === 'showa') {
    blobs('#f4f1ea', 5, 14, 26, true);
    blobs('#d8401c', 4, 14, 26, false);
  }
  if (pattern === 'ogon') {
    // A metallic gold koi: a brighter stripe down the back.
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(255,230,150,0.6)');
    grad.addColorStop(0.25, 'rgba(255,230,150,0)');
    grad.addColorStop(0.75, 'rgba(255,230,150,0)');
    grad.addColorStop(1, 'rgba(255,230,150,0.6)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  // Pale belly band for all.
  const belly = g.createLinearGradient(0, 0, 0, 256);
  belly.addColorStop(0.3, 'rgba(245,240,230,0)');
  belly.addColorStop(0.5, pattern === 'showa' ? 'rgba(235,230,220,0.85)' : 'rgba(250,246,238,0.7)');
  belly.addColorStop(0.7, 'rgba(245,240,230,0)');
  g.fillStyle = belly;
  g.fillRect(0, 0, 256, 256);
  // The head of a kohaku is usually white at the nose and red on the crown; leave the nose clean.
  g.fillStyle = base;
  g.globalAlpha = pattern === 'showa' ? 0 : 0.9;
  g.fillRect(0, 0, 12, 256);
  g.globalAlpha = 1;
  return toTexture(cv.c, true, false);
}

export type TropicalKind = 'clownfish' | 'bluetang' | 'yellowtang' | 'angelfish';

/** Reef fish skins. */
export function tropicalMap(kind: TropicalKind): Texture | null {
  const cv = canvas(256, 128);
  if (!cv) return null;
  const { g } = cv;
  const band = (x: number, w: number, fill: string, edge: string): void => {
    g.fillStyle = edge;
    g.beginPath();
    g.ellipse(x, 64, w + 5, 80, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, 64, w, 80, 0, 0, Math.PI * 2);
    g.fill();
  };
  if (kind === 'clownfish') {
    g.fillStyle = '#f06a12';
    g.fillRect(0, 0, 256, 128);
    band(52, 12, '#fbfbf7', '#151515');
    band(128, 15, '#fbfbf7', '#151515');
    band(222, 7, '#fbfbf7', '#151515');
  } else if (kind === 'bluetang') {
    g.fillStyle = '#1f55d8';
    g.fillRect(0, 0, 256, 128);
    // The black "palette" sweep along the upper flank.
    g.fillStyle = '#0c0f24';
    for (const y of [26, 102]) {
      g.beginPath();
      g.ellipse(120, y, 92, 14, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#1f55d8';
    for (const y of [26, 102]) {
      g.beginPath();
      g.ellipse(150, y, 30, 7, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffd21e';
    g.fillRect(222, 0, 34, 128);
  } else if (kind === 'yellowtang') {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffd81a');
    grad.addColorStop(0.5, '#ffe55a');
    grad.addColorStop(1, '#ffd81a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#fffbe0';
    g.fillRect(200, 0, 3, 128);
  } else {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#c8c8bc');
    grad.addColorStop(0.5, '#f2f2ea');
    grad.addColorStop(1, '#c8c8bc');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#1a1a1a';
    for (const x of [44, 110, 176]) {
      g.fillRect(x, 0, 12, 128);
    }
  }
  return toTexture(cv.c, true, false);
}

/** Translucent fin membrane with darker rays; alpha fades towards the edge. */
export function finMap(tint: string, edge: string): Texture | null {
  const cv = canvas(128, 128);
  if (!cv) return null;
  const { g } = cv;
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, tint);
  grad.addColorStop(1, edge);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.globalAlpha = 0.35;
  g.strokeStyle = '#000';
  g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const y = (i + 0.5) * (128 / 14);
    g.beginPath();
    g.moveTo(0, 64 + (y - 64) * 0.3);
    g.lineTo(128, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  // Fade the outer edge.
  const img = g.getImageData(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const o = (y * 128 + x) * 4 + 3;
      img.data[o] = Math.round(255 * (0.92 - 0.4 * (x / 128) ** 2));
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(cv.c, true, false);
}

// --- Butterfly wings ----------------------------------------------------------------------------

export type ButterflyKind = 'redadmiral' | 'peacock' | 'morpho' | 'brimstone' | 'cabbagewhite';

/**
 * One butterfly wing pair side (forewing above hindwing), with transparency around the outline.
 * The canvas maps x 0 → 1 from the body out to the wing tip and y 0 → 1 from the front edge back.
 */
export function wingMap(kind: ButterflyKind): Texture | null {
  const cv = canvas(256, 256);
  if (!cv) return null;
  const { g } = cv;
  const fore = new Path2D();
  // Forewing: from the shoulder (0, 70) out to the apex and back along the outer margin.
  fore.moveTo(4, 64);
  fore.bezierCurveTo(70, 18, 180, 6, 246, 22);
  fore.bezierCurveTo(250, 60, 228, 108, 196, 132);
  fore.bezierCurveTo(140, 150, 60, 140, 4, 118);
  fore.closePath();
  const hind = new Path2D();
  const brim = kind === 'brimstone';
  hind.moveTo(4, 112);
  hind.bezierCurveTo(70, 112, 150, 124, 178, 150);
  if (brim) hind.bezierCurveTo(200, 190, 160, 230, 120, 236);
  else hind.bezierCurveTo(196, 186, 168, 232, 116, 244);
  hind.bezierCurveTo(70, 252, 26, 214, 4, 160);
  hind.closePath();
  const paint = (path: Path2D, fill: string | CanvasGradient): void => {
    g.fillStyle = fill;
    g.fill(path);
  };
  const clip = (path: Path2D, draw: () => void): void => {
    g.save();
    g.clip(path);
    draw();
    g.restore();
  };
  const disc = (x: number, y: number, r: number, fill: string): void => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const body = (fill: string): void => {
    // Darker, hairy wing roots.
    const grad = g.createLinearGradient(0, 0, 60, 0);
    grad.addColorStop(0, fill);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 60, 256);
  };
  if (kind === 'redadmiral') {
    paint(fore, '#17130f');
    paint(hind, '#1b1611');
    clip(fore, () => {
      g.strokeStyle = '#e2401c';
      g.lineWidth = 22;
      g.beginPath();
      g.moveTo(70, 118);
      g.quadraticCurveTo(140, 70, 168, 120);
      g.stroke();
      for (const [x, y, r] of [
        [205, 40, 9],
        [222, 58, 7],
        [190, 58, 6],
        [228, 32, 5],
      ] as const)
        disc(x, y, r, '#f4f1ea');
    });
    clip(hind, () => {
      g.strokeStyle = '#e2401c';
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(170, 150);
      g.quadraticCurveTo(170, 230, 100, 238);
      g.stroke();
      for (const [x, y] of [
        [150, 210],
        [128, 224],
      ] as const)
        disc(x, y, 3, '#111');
    });
  } else if (kind === 'peacock') {
    paint(fore, '#8e1f16');
    paint(hind, '#7d1b14');
    clip(fore, () => {
      const eye = g.createRadialGradient(196, 52, 2, 196, 52, 38);
      eye.addColorStop(0, '#1c2a5a');
      eye.addColorStop(0.35, '#3b6bc4');
      eye.addColorStop(0.55, '#e9d9a6');
      eye.addColorStop(0.75, '#d0a030');
      eye.addColorStop(1, 'rgba(60,20,10,0)');
      g.fillStyle = eye;
      g.fillRect(150, 10, 100, 90);
      g.fillStyle = '#211310';
      g.fillRect(100, 0, 30, 40);
    });
    clip(hind, () => {
      const eye = g.createRadialGradient(126, 196, 3, 126, 196, 40);
      eye.addColorStop(0, '#0b0b16');
      eye.addColorStop(0.4, '#26344f');
      eye.addColorStop(0.6, '#7d95b0');
      eye.addColorStop(0.8, '#cfc6b0');
      eye.addColorStop(1, 'rgba(40,20,20,0)');
      g.fillStyle = eye;
      g.fillRect(80, 150, 100, 100);
    });
  } else if (kind === 'morpho') {
    const blue = g.createLinearGradient(0, 0, 220, 200);
    blue.addColorStop(0, '#0e3fb8');
    blue.addColorStop(0.6, '#2f8cff');
    blue.addColorStop(1, '#68c8ff');
    paint(fore, blue);
    paint(hind, blue);
    for (const path of [fore, hind]) {
      g.strokeStyle = '#0a0c1a';
      g.lineWidth = 14;
      g.stroke(path);
    }
    clip(fore, () => {
      for (const [x, y] of [
        [210, 36],
        [224, 66],
        [206, 96],
      ] as const)
        disc(x, y, 4, '#f2f2f2');
    });
  } else if (kind === 'brimstone') {
    paint(fore, '#efe24a');
    paint(hind, '#ebdf4a');
    disc(150, 82, 5, '#d4801c');
    disc(110, 180, 6, '#d4801c');
    for (const path of [fore, hind]) {
      g.strokeStyle = 'rgba(150,140,30,0.5)';
      g.lineWidth = 3;
      g.stroke(path);
    }
  } else {
    paint(fore, '#f6f4ea');
    paint(hind, '#f3f1e2');
    clip(fore, () => {
      g.fillStyle = '#2a2a2a';
      g.beginPath();
      g.ellipse(236, 24, 40, 26, 0.3, 0, Math.PI * 2);
      g.fill();
      disc(170, 84, 9, '#2a2a2a');
    });
  }
  // Fine veins.
  g.globalAlpha = 0.18;
  g.strokeStyle = '#000';
  g.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.moveTo(4, 100);
    g.lineTo(240 - i * 8, 20 + i * 28);
    g.stroke();
  }
  g.globalAlpha = 1;
  body(kind === 'cabbagewhite' || kind === 'brimstone' ? '#6a6450' : '#1a1410');
  // Everything outside the wings is transparent.
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = '#fff';
  const both = new Path2D();
  both.addPath(fore);
  both.addPath(hind);
  g.fill(both);
  g.globalCompositeOperation = 'source-over';
  return toTexture(cv.c, true, false);
}
