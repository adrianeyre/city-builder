/**
 * Real grass near the camera: tufts of curved, tapering blades that sway in the breeze, on open
 * land only (no roads, rail, Buildings, water, bridges or ramps). It is a fixed grid of tufts that
 * follows the camera, worked out entirely on the GPU: each tuft finds its place from the camera's
 * cell and its own offset, looks up the tile it lands on in a small per-tile texture (the
 * ground's height, and whether the tile is open land), and is flattened to nothing where it may
 * not grow or near the edge of the patch, so it fades into the textured ground beyond. Nothing is
 * rebuilt as the Explorer moves.
 */
import {
  BufferAttribute,
  Color,
  DataTexture,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  RGFormat,
  type Object3D,
  type Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Season } from '../../sim/tick';
import { BuildingKind, Terrain } from '../../sim/world';
import type { City3D } from '../city';
import { METRES_PER_TILE } from '../units';

const M = METRES_PER_TILE;

/** Grass settings for a quality tier: the patch's radius (m) and tuft spacing (m). */
export interface GrassSettings {
  readonly radius: number;
  readonly spacing: number;
}

/** Blade colours (sRGB) at the root and tip for each season; winter has none. */
const SEASON: Record<Season, { root: number; tip: number; height: number } | null> = {
  spring: { root: 0x3f7a2a, tip: 0x9ccd5e, height: 1 },
  summer: { root: 0x3a7027, tip: 0x93c255, height: 1 },
  autumn: { root: 0x5b6a2a, tip: 0xb7ad5a, height: 0.85 },
  winter: null,
};

const BLADES = 9;
const SEGMENTS = 3;

/** One tuft: BLADES blades round a small disc, each a tapering strip of SEGMENTS quads. */
function tuftGeometry(): { position: Float32Array; blade: Float32Array; index: Uint16Array } {
  const verts = BLADES * (SEGMENTS + 1) * 2;
  const position = new Float32Array(verts * 3);
  const blade = new Float32Array(verts * 4);
  const index: number[] = [];
  let v = 0;
  let seed = 7;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + rand() * 0.7;
    const r = 0.04 + rand() * 0.16;
    const x0 = Math.cos(a) * r;
    const z0 = Math.sin(a) * r;
    const face = rand() * Math.PI;
    const lean = a + (rand() - 0.5) * 0.8;
    const h = 0.11 + rand() * 0.13;
    const w = 0.012 + rand() * 0.008;
    const first = v;
    for (let s = 0; s <= SEGMENTS; s++) {
      const t = s / SEGMENTS;
      const half = w * (1 - t * 0.92);
      for (const side of [-1, 1]) {
        position[v * 3] = x0 + Math.cos(face) * half * side;
        position[v * 3 + 1] = t * h;
        position[v * 3 + 2] = z0 + Math.sin(face) * half * side;
        // Height fraction, lean direction (radians), how far it bends, and a per-blade phase.
        blade[v * 4] = t;
        blade[v * 4 + 1] = lean;
        blade[v * 4 + 2] = 0.25 + rand() * 0.45;
        blade[v * 4 + 3] = rand();
        v++;
      }
    }
    for (let s = 0; s < SEGMENTS; s++) {
      const k = first + s * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  return { position, blade, index: new Uint16Array(index) };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 blade;
attribute vec2 cell;
uniform vec2 gOrigin;
uniform float gSpacing;
uniform float gRadius;
uniform vec2 gCamera;
uniform float gTime;
uniform float gHeight;
uniform sampler2D gTiles;
uniform vec2 gTileCount;
varying float vBladeT;
varying float vBladeTone;
float gHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
`;

const VERTEX_BODY = /* glsl */ `
vec3 transformed = vec3( position );
{
  vec2 world = gOrigin + cell * gSpacing;
  vec2 key = floor( world / gSpacing + 0.5 );
  float h1 = gHash( key );
  float h2 = gHash( key + 17.3 );
  world += ( vec2( h1, h2 ) - 0.5 ) * gSpacing * 0.9;
  vec2 tileUv = world / ${M.toFixed(1)} / gTileCount;
  vec2 tile = texture2D( gTiles, tileUv ).rg;
  float inside = step( 0.0, tileUv.x ) * step( tileUv.x, 1.0 ) * step( 0.0, tileUv.y ) * step( tileUv.y, 1.0 );
  float d = length( world - gCamera );
  float fade = 1.0 - smoothstep( gRadius * 0.6, gRadius, d );
  float grow = tile.g * inside * fade * gHeight * ( 0.7 + 0.6 * gHash( key + 3.1 ) );
  // Turn the tuft about its own axis so the pattern never repeats.
  float spin = h1 * 6.2832;
  float cs = cos( spin );
  float sn = sin( spin );
  transformed.xz = mat2( cs, -sn, sn, cs ) * transformed.xz;
  float t = blade.x;
  transformed.y *= grow;
  // Lean and a breeze that rolls across the city in long waves.
  float lean = blade.y + spin;
  float wave = sin( gTime * 1.7 + world.x * 0.35 + world.y * 0.22 + blade.w * 6.2832 ) * 0.5 + 0.5;
  float bend = ( blade.z + 0.35 * wave ) * t * t * grow;
  transformed.x += cos( lean ) * bend * 0.6 + 0.05 * wave * t * t * grow;
  transformed.z += sin( lean ) * bend * 0.6;
  transformed.y -= bend * bend * 0.6;
  transformed.xz *= step( 0.001, grow );
  transformed += vec3( world.x, tile.r - 0.01, world.y );
  vBladeT = t;
  vBladeTone = gHash( key + blade.w );
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 gRoot;
uniform vec3 gTip;
varying float vBladeT;
varying float vBladeTone;
`;

/** A field of grass tufts round the camera; null when the season has no grass. */
export class GrassField {
  readonly mesh: Mesh;
  private readonly material: MeshStandardMaterial;
  private readonly tiles: DataTexture;
  private readonly uniforms: Record<string, { value: unknown }>;
  private settings: GrassSettings;

  private constructor(city: City3D, season: Season, settings: GrassSettings) {
    const look = SEASON[season]!;
    this.settings = settings;
    const { width, height } = city;
    const data = new Float32Array(width * height * 2);
    const t = city.tiles;
    for (let ty = 0; ty < height; ty++)
      for (let tx = 0; tx < width; tx++) {
        const i = ty * width + tx;
        const open =
          t.terrain[i] !== Terrain.Water &&
          !t.road[i] &&
          !t.rail[i] &&
          !t.motorway[i] &&
          !t.bridge[i] &&
          !t.floodWall[i] &&
          t.building[i] === BuildingKind.None &&
          !city.ramp(i) &&
          !city.approach(i) &&
          !city.deck(i);
        data[i * 2] = city.groundHeight((tx + 0.5) * M, (ty + 0.5) * M);
        data[i * 2 + 1] = open ? 1 : 0;
      }
    this.tiles = new DataTexture(data, width, height, RGFormat, FloatType);
    this.tiles.minFilter = this.tiles.magFilter = NearestFilter;
    this.tiles.needsUpdate = true;

    const tuft = tuftGeometry();
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(tuft.position, 3));
    geometry.setAttribute('blade', new BufferAttribute(tuft.blade, 4));
    // Blades face every way: an upward normal shades them like the lawn they stand on.
    const normal = new Float32Array(tuft.position.length);
    for (let k = 1; k < normal.length; k += 3) normal[k] = 1;
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setIndex(new BufferAttribute(tuft.index, 1));
    this.setCells(geometry, settings);

    this.uniforms = {
      gOrigin: { value: [0, 0] },
      gSpacing: { value: settings.spacing },
      gRadius: { value: settings.radius },
      gCamera: { value: [0, 0] },
      gTime: { value: 0 },
      gHeight: { value: look.height },
      gTiles: { value: this.tiles },
      gTileCount: { value: [width, height] },
      gRoot: { value: new Color(look.root).convertSRGBToLinear() },
      gTip: { value: new Color(look.tip).convertSRGBToLinear() },
    };
    const material = new MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: 2 });
    material.name = 'explore-grass';
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace(
        '#include <begin_vertex>',
        VERTEX_BODY,
      );
      shader.fragmentShader = (FRAGMENT_HEAD + shader.fragmentShader).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix( gRoot * 0.55, gTip, smoothstep( 0.0, 1.0, vBladeT ) ) * ( 0.82 + 0.36 * vBladeTone );`,
      );
    };
    material.customProgramCacheKey = () => 'explore-grass';
    this.material = material;
    const mesh = new Mesh(geometry, material);
    mesh.name = 'grass';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    this.mesh = mesh;
  }

  /** The grass for a city and season, or null in winter. */
  static create(city: City3D, season: Season, settings: GrassSettings): GrassField | null {
    return SEASON[season] ? new GrassField(city, season, settings) : null;
  }

  private setCells(geometry: InstancedBufferGeometry, settings: GrassSettings): void {
    const n = Math.ceil(settings.radius / settings.spacing);
    const cells: number[] = [];
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) if (i * i + j * j <= (n + 1) * (n + 1)) cells.push(i, j);
    geometry.setAttribute('cell', new InstancedBufferAttribute(new Float32Array(cells), 2));
    geometry.instanceCount = cells.length / 2;
  }

  /** A different patch size or density (quality tiers). */
  configure(settings: GrassSettings): void {
    if (settings.radius === this.settings.radius && settings.spacing === this.settings.spacing)
      return;
    this.settings = settings;
    const geometry = this.mesh.geometry as InstancedBufferGeometry;
    geometry.deleteAttribute('cell');
    this.setCells(geometry, settings);
    this.uniforms['gSpacing']!.value = settings.spacing;
    this.uniforms['gRadius']!.value = settings.radius;
  }

  /** Follows the camera and moves the breeze along. */
  update(camera: Vector3, time: number): void {
    const s = this.settings.spacing;
    this.uniforms['gOrigin']!.value = [Math.round(camera.x / s) * s, Math.round(camera.z / s) * s];
    this.uniforms['gCamera']!.value = [camera.x, camera.z];
    this.uniforms['gTime']!.value = time;
  }

  addTo(parent: Object3D): void {
    parent.add(this.mesh);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.tiles.dispose();
  }
}
