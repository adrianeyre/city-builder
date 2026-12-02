/**
 * Draws Explore's effect particles (#115): camera-facing quads, instanced, in two passes: smoke and
 * dust blended over the scene (sorted back to front), and flames, embers, sparks and glows adding
 * light. Their textures are made here in code (fractal noise for billowing smoke, a licking flame
 * shape, a soft glow) at 256 pixels a frame, so no image files ship, and they fade into the
 * scene's fog like everything else.
 */
import {
  AdditiveBlending,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  type Camera,
  type Color,
  type Object3D,
} from 'three';
import { ADDITIVE, lookOf, type Particle, type ParticleKind } from '../effects';

/** Pixels across one frame of the effects texture (2 x 2 frames). */
export const FRAME_SIZE = 256;

/** Texture frames: 0 and 1 are smoke puffs, 2 a flame, 3 a soft glow. */
const FRAME_OF: Record<ParticleKind, (variant: number) => number> = {
  smoke: (v) => v,
  soot: (v) => v,
  dust: (v) => v,
  flame: () => 2,
  ember: () => 3,
  spark: () => 3,
  glow: () => 3,
};

// Noise ------------------------------------------------------------------------------------------

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise that tiles every `period` cells. */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const w = (n: number): number => ((n % period) + period) % period;
  const a = hash2(w(x0), w(y0), seed);
  const b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed);
  const d = hash2(w(x0 + 1), w(y0 + 1), seed);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

/** Fractal noise, 0 to about 1. */
function fbm(x: number, y: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * f, y * f, 64 * f, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * The effects texture: RGBA, `2 * FRAME_SIZE` square. Smoke frames carry density in alpha and a
 * baked top light in RGB (lit from above, darker underneath, as a real puff in sunlight); the
 * flame and glow frames are white with their shape in alpha, coloured per particle.
 */
export function effectsTexturePixels(size = FRAME_SIZE): Uint8Array {
  const full = size * 2;
  const data = new Uint8Array(full * full * 4);
  const put = (fx: number, fy: number, x: number, y: number, rgb: number, a: number): void => {
    // Frame (fx, fy), pixel (x, y). Rows run bottom-up in WebGL: flip so frames read upright.
    const px = fx * size + x;
    const py = (1 - fy) * size + (size - 1 - y);
    const k = (py * full + px) * 4;
    const v = Math.round(Math.min(1, Math.max(0, rgb)) * 255);
    data[k] = v;
    data[k + 1] = v;
    data[k + 2] = v;
    data[k + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const dx = u - 0.5;
      const dy = v - 0.5;
      const r = Math.hypot(dx, dy) * 2;

      // Smoke puffs: a lumpy cauliflower edge and a billowing inside.
      for (const [frame, seed] of [
        [0, 11],
        [1, 47],
      ] as const) {
        const angle = Math.atan2(dy, dx);
        const lump = fbm(Math.cos(angle) * 2 + 4, Math.sin(angle) * 2 + 4, seed + 3, 3);
        const edge = 0.72 + 0.26 * lump;
        const body = fbm(u * 6, v * 6, seed, 5);
        const density = smoothstep(edge, edge - 0.42, r) * (0.55 + 0.6 * body);
        // Lit from above (v = 0 is the top): brighter on top, a soft core shadow below.
        const light = 0.72 + 0.32 * (1 - v) - 0.2 * smoothstep(0.1, 0.9, body) * v;
        put(frame, 0, x, y, light, density);
      }

      // Flame: a tapering tongue (wide at the bottom), with flickering noise and a hot core.
      {
        const yUp = 1 - v;
        const width = 0.36 * Math.pow(1 - yUp, 0.85) + 0.02;
        const sway = (fbm(yUp * 3, 1.7, 91, 3) - 0.5) * 0.18 * yUp;
        const across = Math.abs(dx - sway) / Math.max(0.02, width);
        const noise = fbm(u * 5, v * 3.5, 73, 5);
        const shape = smoothstep(1, 0.35, across + (noise - 0.5) * 0.7) * smoothstep(0, 0.12, yUp);
        const tip = smoothstep(1, 0.55, yUp + (noise - 0.5) * 0.35);
        put(0, 1, x, y, 1, shape * tip);
      }

      // Glow: a soft round falloff with a bright centre.
      {
        const g = Math.exp(-r * r * 5.5) * 0.85 + Math.exp(-r * r * 40) * 0.15;
        put(1, 1, x, y, 1, g * smoothstep(1, 0.85, r));
      }
    }
  return data;
}

export function createEffectsTexture(): DataTexture {
  const full = FRAME_SIZE * 2;
  const texture = new DataTexture(effectsTexturePixels(), full, full, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  texture.name = 'explore-effects';
  return texture;
}

// Drawing ----------------------------------------------------------------------------------------

const VERTEX = /* glsl */ `
attribute vec3 iPosition;
attribute vec2 iSizeRot;
attribute vec4 iColour;
attribute float iFrame;
varying vec2 vUv;
varying vec4 vColour;
varying float vFogDepth;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPosition, 1.0);
  float c = cos(iSizeRot.y);
  float s = sin(iSizeRot.y);
  vec2 corner = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  // Flames stand upright (they do not turn) and are a little taller than wide.
  mv.xy += corner * iSizeRot.x;
  gl_Position = projectionMatrix * mv;
  vec2 frame = vec2(mod(iFrame, 2.0), floor(iFrame / 2.0));
  vUv = (uv + frame) * 0.5;
  vColour = iColour;
  vFogDepth = -mv.z;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec3 fogColour;
uniform float fogDensity;
uniform float additive;
varying vec2 vUv;
varying vec4 vColour;
varying float vFogDepth;
void main() {
  vec4 tex = texture2D(map, vUv);
  float alpha = tex.a * vColour.a;
  if (alpha < 0.004) discard;
  vec3 colour = tex.rgb * vColour.rgb;
  float fog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  if (additive > 0.5) {
    gl_FragColor = vec4(colour * alpha * (1.0 - fog), 1.0);
  } else {
    gl_FragColor = vec4(mix(colour, fogColour, fog), alpha);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

class Batch {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly position: InstancedBufferAttribute;
  private readonly sizeRot: InstancedBufferAttribute;
  private readonly colour: InstancedBufferAttribute;
  private readonly frame: InstancedBufferAttribute;

  constructor(capacity: number, map: DataTexture, additive: boolean) {
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    const attr = (n: number): InstancedBufferAttribute =>
      new InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(DynamicDrawUsage);
    this.position = attr(3);
    this.sizeRot = attr(2);
    this.colour = attr(4);
    this.frame = attr(1);
    g.setAttribute('iPosition', this.position);
    g.setAttribute('iSizeRot', this.sizeRot);
    g.setAttribute('iColour', this.colour);
    g.setAttribute('iFrame', this.frame);
    g.instanceCount = 0;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        map: { value: map },
        fogColour: { value: null },
        fogDensity: { value: 0 },
        additive: { value: additive ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    material.name = additive ? 'explore-effects-light' : 'explore-effects-smoke';
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = material.name;
    // After the city and water; light on top of smoke.
    this.mesh.renderOrder = additive ? 4 : 3;
  }

  fill(list: readonly Particle[]): void {
    const g = this.mesh.geometry;
    const capacity = this.position.count;
    const n = Math.min(list.length, capacity);
    const pos = this.position.array as Float32Array;
    const sr = this.sizeRot.array as Float32Array;
    const col = this.colour.array as Float32Array;
    const fr = this.frame.array as Float32Array;
    for (let k = 0; k < n; k++) {
      const p = list[k]!;
      const look = lookOf(p);
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = p.y;
      pos[k * 3 + 2] = p.z;
      sr[k * 2] = look.size;
      sr[k * 2 + 1] = p.kind === 'flame' ? p.rot * 0.3 : p.rot;
      col[k * 4] = look.r;
      col[k * 4 + 1] = look.g;
      col[k * 4 + 2] = look.b;
      col[k * 4 + 3] = look.a;
      fr[k] = FRAME_OF[p.kind](p.variant);
    }
    g.instanceCount = n;
    for (const a of [this.position, this.sizeRot, this.colour, this.frame]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  setFog(colour: Color, density: number): void {
    const u = this.mesh.material.uniforms;
    u['fogColour']!.value = colour;
    u['fogDensity']!.value = density;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** The two particle draws, filled from a `ParticleSim` each frame. */
export class ParticleLayer {
  private readonly texture = createEffectsTexture();
  private readonly blended: Batch;
  private readonly light: Batch;
  private readonly sortBuffer: { p: Particle; d: number }[] = [];
  private readonly lights: Particle[] = [];
  private readonly smoke: Particle[] = [];

  constructor(parent: Object3D, capacity: number) {
    this.blended = new Batch(capacity, this.texture, false);
    this.light = new Batch(capacity, this.texture, true);
    parent.add(this.blended.mesh, this.light.mesh);
  }

  set visible(on: boolean) {
    this.blended.mesh.visible = on;
    this.light.mesh.visible = on;
  }

  /** Copies the particles into the draws: smoke sorted far to near, light in any order. */
  update(
    particles: readonly Particle[],
    camera: Camera,
    fog: { colour: Color; density: number },
  ): void {
    const eye = camera.position;
    this.smoke.length = 0;
    this.lights.length = 0;
    const buffer = this.sortBuffer;
    let n = 0;
    for (const p of particles) {
      if (ADDITIVE.has(p.kind)) {
        this.lights.push(p);
        continue;
      }
      const dx = p.x - eye.x;
      const dy = p.y - eye.y;
      const dz = p.z - eye.z;
      const slot = buffer[n] ?? (buffer[n] = { p, d: 0 });
      slot.p = p;
      slot.d = dx * dx + dy * dy + dz * dz;
      n += 1;
    }
    const sorted = buffer.slice(0, n).sort((a, b) => b.d - a.d);
    for (const s of sorted) this.smoke.push(s.p);
    this.blended.fill(this.smoke);
    this.light.fill(this.lights);
    this.blended.setFog(fog.colour, fog.density);
    this.light.setFog(fog.colour, fog.density);
  }

  dispose(): void {
    this.blended.dispose();
    this.light.dispose();
    this.texture.dispose();
  }
}
