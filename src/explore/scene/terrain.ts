/**
 * The ground of the 3D city (#106): one mesh per 32 x 32 tiles, with every tile's top at its
 * Elevation (sloping on ramps and Approaches, shelving away under water) and plain cliff skirts
 * wherever a tile stands above its neighbour (the Rock face models stand just in front of them).
 * Grass is textured with the season's baked grass textures from the GLB export, blended between
 * the map's two variants tile by tile and broken up with large soft colour variation so it never
 * looks tiled. Where a Tunnel entrance is cut into a cliff, the cliff is left open behind the
 * entrance's headwall and arch (see `portal.ts`), which are part of the same mesh. The water is
 * one surface over the map and out to the horizon, coloured by depth like the map's water, with
 * moving ripples and sky reflections.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Object3D,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { City3D } from '../city';
import { buildPortal, portalCliffGap, portalOn } from '../portal';
import { METRES_PER_TILE, STEP_METRES, WATER_SURFACE } from '../units';
import { variantFor } from '../../render/variant';

const M = METRES_PER_TILE;
const CHUNK = 32;
/** How far the cliffs at the map's edge drop, down into the sea round it. */
const EDGE_DROP = 12;

/** The ground's look: textures from the GLBs when they loaded, else colours alone. */
export interface GroundLook {
  readonly grassA: Texture | null;
  readonly grassB: Texture | null;
  /** Average grass colour (for distant ground and when there is no texture). */
  readonly grassColour: Color;
  readonly rock: Texture | null;
  readonly waterNormal: Texture | null;
}

/** Kinds of ground vertex, in the `ground` attribute's first value. */
const GRASS = 0;
const BED = 1;
const CLIFF = 2;

interface Builder {
  pos: number[];
  nor: number[];
  uv: number[];
  ground: number[];
}

function quad(
  b: Builder,
  a: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
  e: readonly [number, number, number],
  kind: number,
  variant: number,
): void {
  // Two triangles a-c-d and a-d-e, with the face normal of each.
  const tri = (p: readonly number[], q: readonly number[], r: readonly number[]): void => {
    const ux = q[0]! - p[0]!;
    const uy = q[1]! - p[1]!;
    const uz = q[2]! - p[2]!;
    const vx = r[0]! - p[0]!;
    const vy = r[1]! - p[1]!;
    const vz = r[2]! - p[2]!;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const v of [p, q, r]) {
      b.pos.push(v[0]!, v[1]!, v[2]!);
      b.nor.push(nx, ny, nz);
      // Tops use world x and z; cliffs run along their edge and up.
      if (kind === CLIFF)
        b.uv.push((Math.abs(nx) > Math.abs(nz) ? v[2]! : v[0]!) / M, v[1]! / STEP_METRES);
      else b.uv.push(v[0]! / M, v[2]! / M);
      b.ground.push(kind, variant);
    }
  };
  tri(a, c, d);
  tri(a, d, e);
}

/** Height of tile `i`'s top at one of its corners, a hair inside the tile. */
function cornerHeight(city: City3D, tx: number, ty: number, cx: 0 | 1, cz: 0 | 1): number {
  const e = 1e-3;
  const x = (tx + cx) * M + (cx ? -e : e);
  const z = (ty + cz) * M + (cz ? -e : e);
  return city.groundHeight(x, z);
}

function buildChunk(city: City3D, c0: number, r0: number): BufferGeometry | null {
  const b: Builder = { pos: [], nor: [], uv: [], ground: [] };
  const { width, height } = city;
  for (let ty = r0; ty < Math.min(r0 + CHUNK, height); ty++)
    for (let tx = c0; tx < Math.min(c0 + CHUNK, width); tx++) {
      const i = ty * width + tx;
      const water = city.isWater(i);
      const h00 = cornerHeight(city, tx, ty, 0, 0);
      const h10 = cornerHeight(city, tx, ty, 1, 0);
      const h01 = cornerHeight(city, tx, ty, 0, 1);
      const h11 = cornerHeight(city, tx, ty, 1, 1);
      const x0 = tx * M;
      const z0 = ty * M;
      const x1 = x0 + M;
      const z1 = z0 + M;
      const variant = variantFor(tx, ty, 2);
      // Counter-clockwise seen from above (+y up): (x0,z0) -> (x0,z1) -> (x1,z1) -> (x1,z0).
      quad(
        b,
        [x0, h00, z0],
        [x0, h01, z1],
        [x1, h11, z1],
        [x1, h10, z0],
        water ? BED : GRASS,
        variant,
      );
      // Skirts down each edge to the neighbour's matching edge (or deep at the map's edge).
      const edges: [number, number, number, number, number, number, number, number][] = [
        // side, neighbour dx, dy, this edge's two corners (x, z) as start and end
        [0, 0, -1, x1, z0, x0, z0, 0],
        [1, 1, 0, x1, z1, x1, z0, 0],
        [2, 0, 1, x0, z1, x1, z1, 0],
        [3, -1, 0, x0, z0, x0, z1, 0],
      ];
      const heightAt = (x: number, z: number): number =>
        x === x0 ? (z === z0 ? h00 : h01) : z === z0 ? h10 : h11;
      for (const [side, dx, dy, ax, az, bx, bz] of edges) {
        const nx = tx + dx;
        const ny = ty + dy;
        const ha = heightAt(ax, az);
        const hb = heightAt(bx, bz);
        let la: number;
        let lb: number;
        if (!city.inBounds(nx, ny)) {
          la = lb = WATER_SURFACE - EDGE_DROP;
        } else {
          // The neighbour's own height at the same two points, a hair on its side and a hair in
          // from each end: exactly at a corner the point would fall in the diagonal tile, and a
          // raised diagonal would leave a triangular hole at the foot of the cliff.
          const ox = dx * 2e-3;
          const oz = dy * 2e-3;
          const sx = Math.sign(bx - ax) * 1e-3;
          const sz = Math.sign(bz - az) * 1e-3;
          la = city.groundHeight(ax + ox + sx, az + oz + sz);
          lb = city.groundHeight(bx + ox - sx, bz + oz - sz);
        }
        // A Tunnel entrance's headwall covers the cliff's foot, and the opening in it leads
        // into the tunnel: the cliff stops at the headwall's top.
        const portal = portalOn(city, i, side);
        if (portal) {
          buildPortal(portal, b, width);
          la = Math.max(la, portal.floor + portalCliffGap(portal));
          lb = Math.max(lb, portal.floor + portalCliffGap(portal));
        }
        if (ha - la < 0.02 && hb - lb < 0.02) continue;
        // Facing out of this tile: a, b run so the face's normal points to the neighbour.
        quad(
          b,
          [ax, ha, az],
          [ax, Math.min(la, ha), az],
          [bx, Math.min(lb, hb), bz],
          [bx, hb, bz],
          CLIFF,
          0,
        );
      }
    }
  if (b.pos.length === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
  g.setAttribute('ground', new BufferAttribute(new Float32Array(b.ground), 2));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const GROUND_HEAD = /* glsl */ `
varying vec2 vGround;
varying vec3 vGPos;
uniform sampler2D grassB;
uniform sampler2D rockMap;
uniform float hasGrass;
uniform float hasRock;
uniform vec3 grassTint;
float gHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float gNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( gHash( i ), gHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( gHash( i + vec2( 0.0, 1.0 ) ), gHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float gFbm( vec2 p ) {
  float a = 0.5;
  float s = 0.0;
  for ( int i = 0; i < 5; i++ ) { s += a * gNoise( p ); p *= 2.07; a *= 0.5; }
  return s;
}
// A thin dark line where a block's edge is near (distance d to it, in metres).
float gJoint( float d ) { return smoothstep( 0.012, 0.035, d ); }
// Tunnel entrance portals (see portal.ts): coursed stone, dressed stone, the arch ring of concrete
// voussoirs or brick, and the dark back of an unbored recess. uv is metres across the face (the
// ring's x counts its stones); shade varies each stone a little.
vec3 portalColour( float kind, float shade, vec2 uv, vec3 pos ) {
  float grain = 0.9 + 0.18 * gFbm( pos.xz * 0.9 + pos.y * 1.3 );
  if ( kind < 3.5 ) {
    float course = floor( uv.y / 0.62 );
    float bx = uv.x / 1.3 + 0.5 * mod( course, 2.0 );
    vec2 f = vec2( fract( bx ) * 1.3, fract( uv.y / 0.62 ) * 0.62 );
    float d = min( min( f.x, 1.3 - f.x ), min( f.y, 0.62 - f.y ) );
    float tone = 0.9 + 0.16 * gHash( vec2( floor( bx ), course ) );
    vec3 stone = vec3( 0.3, 0.275, 0.235 ) * tone * grain;
    // Weathered darker towards the foot, where the road's spray reaches.
    stone *= 0.82 + 0.18 * smoothstep( 0.0, 1.6, uv.y );
    return mix( stone * 0.58, stone, gJoint( d ) ) * shade;
  }
  if ( kind < 4.5 ) return vec3( 0.36, 0.345, 0.31 ) * grain * shade;
  if ( kind < 6.5 ) {
    float d = min( fract( uv.x ), 1.0 - fract( uv.x ) ) * 0.9;
    if ( kind < 5.5 ) {
      vec3 c = vec3( 0.25, 0.245, 0.23 ) * grain * shade;
      return mix( c * 0.6, c, gJoint( d ) );
    }
    // Brick: stretchers in courses across each ring stone.
    float rows = floor( uv.y / 0.075 );
    float dy = min( fract( uv.y / 0.075 ), 1.0 - fract( uv.y / 0.075 ) ) * 0.075;
    vec3 brick = vec3( 0.3, 0.1, 0.06 ) * ( 0.85 + 0.25 * gHash( vec2( floor( uv.x * 2.0 ), rows ) ) );
    return mix( vec3( 0.26, 0.25, 0.22 ) * 0.7, brick * grain * shade, gJoint( min( d, dy * 3.0 ) ) );
  }
  return vec3( 0.035, 0.035, 0.04 );
}
`;

const GROUND_COLOUR = /* glsl */ `
{
  float kind = vGround.x;
  vec2 uvw = vMapUv;
  vec3 grass;
  if ( hasGrass > 0.5 ) {
    vec3 a = texture2D( map, uvw ).rgb;
    vec3 b = texture2D( grassB, uvw ).rgb;
    grass = mix( a, b, vGround.y );
    // A second, rotated and larger sampling hides the texture's repeat.
    vec3 c = texture2D( map, mat2( 0.8, -0.6, 0.6, 0.8 ) * uvw * 0.37 + 0.13 ).rgb;
    grass = mix( grass, c, 0.35 );
  } else {
    grass = grassTint * ( 0.85 + 0.3 * gFbm( vGPos.xz * 0.35 ) );
  }
  // Large soft patches of lusher and drier grass, and fine blades of light and dark.
  float patches = gFbm( vGPos.xz * 0.012 );
  grass *= 0.86 + 0.28 * patches;
  grass *= 0.94 + 0.12 * gNoise( vGPos.xz * 3.1 );
  vec3 bed = mix( vec3( 0.3, 0.25, 0.16 ), vec3( 0.12, 0.16, 0.15 ), smoothstep( 0.0, -3.0, vGPos.y ) );
  bed *= 0.85 + 0.3 * gFbm( vGPos.xz * 0.4 );
  vec3 cliff;
  if ( hasRock > 0.5 ) cliff = texture2D( rockMap, vMapUv ).rgb;
  else {
    float strata = gFbm( vec2( vMapUv.x * 3.0, vGPos.y * 1.6 ) );
    cliff = mix( vec3( 0.42, 0.31, 0.2 ), vec3( 0.6, 0.47, 0.32 ), strata );
  }
  vec3 colour = kind < 0.5 ? grass : kind < 1.5 ? bed : cliff;
  if ( kind > 2.5 ) colour = portalColour( kind, vGround.y, vMapUv, vGPos );
  diffuseColor.rgb = colour;
}
`;

/** The ground material: the season's grass, water beds and cliffs. */
export function createGroundMaterial(look: GroundLook): MeshStandardMaterial {
  for (const t of [look.grassA, look.grassB, look.rock])
    if (t) {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
    }
  // A map is always bound, so the shader always has its UVs; without grass it is plain white.
  const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const material = new MeshStandardMaterial({
    map: look.grassA ?? white,
    roughness: 0.95,
    metalness: 0,
  });
  material.name = 'explore-ground';
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['grassB'] = { value: look.grassB ?? look.grassA };
    shader.uniforms['rockMap'] = { value: look.rock ?? look.grassA };
    shader.uniforms['hasGrass'] = { value: look.grassA ? 1 : 0 };
    shader.uniforms['hasRock'] = { value: look.rock ? 1 : 0 };
    shader.uniforms['grassTint'] = { value: look.grassColour };
    shader.vertexShader =
      'attribute vec2 ground;\nvarying vec2 vGround;\nvarying vec3 vGPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n vGround = ground;\n vGPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
      );
    shader.fragmentShader = (GROUND_HEAD + shader.fragmentShader).replace(
      '#include <map_fragment>',
      GROUND_COLOUR,
    );
  };
  material.customProgramCacheKey = () => 'explore-ground';
  material.userData['white'] = white;
  return material;
}

/** Adds the ground meshes to `parent` and returns them (for disposal). */
export function buildTerrain(
  city: City3D,
  material: MeshStandardMaterial,
  parent: Object3D,
): Mesh[] {
  const meshes: Mesh[] = [];
  for (let r = 0; r < city.height; r += CHUNK)
    for (let c = 0; c < city.width; c += CHUNK) {
      const g = buildChunk(city, c, r);
      if (!g) continue;
      const mesh = new Mesh(g, material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.name = `ground-${c}-${r}`;
      parent.add(mesh);
      meshes.push(mesh);
    }
  return meshes;
}

// Water ------------------------------------------------------------------------------------------

const SHALLOWS = new Color(0x7fe3d4);
const MID = new Color(0x1f74b3);
const DEEP = new Color(0x0c3566);

/** Water colour and opacity over ground `depth` metres down. */
export function waterColour(depth: number): { colour: Color; alpha: number } {
  const t = Math.min(Math.max(depth / 6, 0), 1);
  const colour =
    t < 0.35 ? SHALLOWS.clone().lerp(MID, t / 0.35) : MID.clone().lerp(DEEP, (t - 0.35) / 0.65);
  return { colour, alpha: 0.45 + 0.5 * Math.min(depth / 2.5, 1) };
}

/** The sea and every lake and river: a surface at `WATER_SURFACE` coloured by the depth below. */
export function buildWater(
  city: City3D,
  normalMap: Texture | null,
  parent: Object3D,
): { mesh: Mesh; material: MeshStandardMaterial; tick(t: number): void } {
  const { width, height } = city;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const vertex = (x: number, z: number, depth: number): void => {
    pos.push(x, WATER_SURFACE, z);
    const { colour, alpha } = waterColour(depth);
    col.push(colour.r, colour.g, colour.b, alpha);
    uv.push(x / 24, z / 24);
  };
  const square = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    d: [number, number, number, number],
  ): void => {
    vertex(x0, z0, d[0]);
    vertex(x0, z1, d[2]);
    vertex(x1, z1, d[3]);
    vertex(x0, z0, d[0]);
    vertex(x1, z1, d[3]);
    vertex(x1, z0, d[1]);
  };
  for (let ty = 0; ty < height; ty++)
    for (let tx = 0; tx < width; tx++) {
      const i = ty * width + tx;
      let near = city.isWater(i);
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1 && !near; dx++)
          if (city.inBounds(tx + dx, ty + dy) && city.isWater((ty + dy) * width + tx + dx))
            near = true;
      if (!near) continue;
      const d = (cx: number, cy: number): number => city.cornerWaterDepth(cx, cy) - WATER_SURFACE;
      square(tx * M, ty * M, (tx + 1) * M, (ty + 1) * M, [
        d(tx, ty),
        d(tx + 1, ty),
        d(tx, ty + 1),
        d(tx + 1, ty + 1),
      ]);
    }
  // The sea all round the map, out past the fog.
  const far = 8000;
  const W = width * M;
  const H = height * M;
  const deep: [number, number, number, number] = [8, 8, 8, 8];
  square(-far, -far, W + far, 0, deep);
  square(-far, H, W + far, H + far, deep);
  square(-far, 0, 0, H, deep);
  square(W, 0, W + far, H, deep);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute(
    'normal',
    new BufferAttribute(
      new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeBoundingSphere();
  if (normalMap) {
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.needsUpdate = true;
  }
  const { material, time } = rippledWater('explore-water', normalMap, 0.04);
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'water';
  parent.add(mesh);
  return {
    mesh,
    material,
    tick(t: number) {
      time.value = t;
    },
  };
}

/**
 * A water material with vertex colours and two layers of ripples drifting different ways (the
 * normal map read twice). `time.value` moves them.
 */
function rippledWater(
  name: string,
  normalMap: Texture | null,
  roughness: number,
): { material: MeshStandardMaterial; time: { value: number } } {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    roughness,
    metalness: 0.0,
    envMapIntensity: 1.1,
    ...(normalMap && { normalMap }),
    depthWrite: false,
  });
  material.name = name;
  const time = { value: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['waterTime'] = time;
    shader.fragmentShader = ('uniform float waterTime;\n' + shader.fragmentShader).replace(
      '#include <normal_fragment_maps>',
      normalMap
        ? `
  vec3 n1 = texture2D( normalMap, vNormalMapUv + vec2( waterTime * 0.012, waterTime * 0.007 ) ).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D( normalMap, vNormalMapUv * 1.7 + vec2( -waterTime * 0.009, waterTime * 0.011 ) ).xyz * 2.0 - 1.0;
  vec3 mapN = normalize( vec3( ( n1.xy + n2.xy ) * 0.35, 1.0 ) );
  normal = normalize( tbn * mapN );`
        : '#include <normal_fragment_maps>',
    );
  };
  material.customProgramCacheKey = () => `${name}-${normalMap ? 1 : 0}`;
  return { material, time };
}

// Floods -----------------------------------------------------------------------------------------

/** How deep flood water stands over the ground, in metres: over the kerbs, below the windows. */
export const FLOOD_DEPTH = 0.55;
/** Murky floodwater, brown with silt (linear RGB), and how opaque it is. */
const FLOOD_COLOUR = new Color(0x6b5f45);
const FLOOD_ALPHA = 0.9;
/** Sub-squares per tile side, so the sheet follows ramps and slopes. */
const FLOOD_STEPS = 4;

/**
 * Flood water over every flooded tile, as the map view covers them: a sheet `FLOOD_DEPTH` above
 * the ground that follows its slopes and thins out to nothing at the flood's edge. Null when
 * nothing is flooded.
 */
export function buildFlood(
  city: City3D,
  flooded: readonly number[],
  normalMap: Texture | null,
  parent: Object3D,
): { mesh: Mesh; material: MeshStandardMaterial; tick(t: number): void } | null {
  if (flooded.length === 0) return null;
  const { width } = city;
  const wet = new Set(flooded);
  const isWet = (tx: number, ty: number): boolean =>
    city.inBounds(tx, ty) && (wet.has(ty * width + tx) || city.isWater(ty * width + tx));
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const colour = FLOOD_COLOUR.clone().convertSRGBToLinear();
  const vertex = (x: number, z: number, alpha: number): void => {
    pos.push(x, city.groundHeight(x, z) + FLOOD_DEPTH, z);
    col.push(colour.r, colour.g, colour.b, alpha);
    uv.push(x / 24, z / 24);
  };
  for (const i of flooded) {
    const tx = i % width;
    const ty = (i - tx) / width;
    // Fades towards each side (and corner) that is dry.
    const dry = (dx: number, dy: number): boolean => !isWet(tx + dx, ty + dy);
    const alphaAt = (fx: number, fz: number): number => {
      let a = 1;
      const edge = (d: number): number => Math.min(1, d * 2.5);
      if (dry(-1, 0)) a = Math.min(a, edge(fx));
      if (dry(1, 0)) a = Math.min(a, edge(1 - fx));
      if (dry(0, -1)) a = Math.min(a, edge(fz));
      if (dry(0, 1)) a = Math.min(a, edge(1 - fz));
      if (dry(-1, -1)) a = Math.min(a, edge(Math.hypot(fx, fz)));
      if (dry(1, -1)) a = Math.min(a, edge(Math.hypot(1 - fx, fz)));
      if (dry(-1, 1)) a = Math.min(a, edge(Math.hypot(fx, 1 - fz)));
      if (dry(1, 1)) a = Math.min(a, edge(Math.hypot(1 - fx, 1 - fz)));
      return 0.35 + 0.65 * a;
    };
    for (let sy = 0; sy < FLOOD_STEPS; sy++)
      for (let sx = 0; sx < FLOOD_STEPS; sx++) {
        const f0 = sx / FLOOD_STEPS;
        const f1 = (sx + 1) / FLOOD_STEPS;
        const g0 = sy / FLOOD_STEPS;
        const g1 = (sy + 1) / FLOOD_STEPS;
        const v = (fx: number, fz: number): void =>
          vertex((tx + fx) * M, (ty + fz) * M, alphaAt(fx, fz) * FLOOD_ALPHA);
        v(f0, g0);
        v(f0, g1);
        v(f1, g1);
        v(f0, g0);
        v(f1, g1);
        v(f1, g0);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  if (normalMap) {
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.needsUpdate = true;
  }
  const { material, time } = rippledWater('explore-flood', normalMap, 0.12);
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.name = 'flood';
  parent.add(mesh);
  return {
    mesh,
    material,
    tick(t: number) {
      time.value = t;
    },
  };
}
