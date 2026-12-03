/**
 * The material every city model is drawn with: a physically based standard material whose colour,
 * roughness, metalness and glow come from vertex attributes (baked from the art palette by
 * `models.ts`), with fine procedural detail for each surface class in world space: brick courses
 * and mortar, roof tiles and slates, paving joints, asphalt grain, wood grain, foliage and gentle
 * weathering. The detail fades out with distance before it could shimmer. One material serves
 * every instanced model, so a Building is one draw.
 */
import {
  BackSide,
  Color,
  DoubleSide,
  MeshStandardMaterial,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from 'three';

const VERTEX_HEAD = /* glsl */ `
attribute vec4 surface;
varying vec4 vSurface;
varying vec3 vWPos;
varying vec3 vWNormal;
`;

const VERTEX_BODY = /* glsl */ `
#include <worldpos_vertex>
{
  vec4 cbPos = vec4( transformed, 1.0 );
  vec3 cbNormal = objectNormal;
  #ifdef USE_INSTANCING
    cbPos = instanceMatrix * cbPos;
    cbNormal = mat3( instanceMatrix ) * cbNormal;
  #endif
  cbPos = modelMatrix * cbPos;
  vWPos = cbPos.xyz;
  vWNormal = normalize( mat3( modelMatrix ) * cbNormal );
  vSurface = surface;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 tintA;
uniform vec3 tintB;
uniform vec3 skinScale;
uniform vec3 hairScale;
uniform vec3 irisScale;
uniform vec4 lawnSeason;
varying vec4 vSurface;
varying vec3 vWPos;
varying vec3 vWNormal;

float cbHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float cbNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( cbHash( i ), cbHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( cbHash( i + vec2( 0.0, 1.0 ) ), cbHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float cbFbm( vec2 p ) {
  float a = 0.5;
  float s = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    s += a * cbNoise( p );
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}
// 1 on a joint line of half-width w (in cell units) at whole numbers of x, anti-aliased.
float cbLine( float x, float w ) {
  float d = abs( fract( x + 0.5 ) - 0.5 );
  float fw = fwidth( x );
  return 1.0 - smoothstep( w - fw, w + fw, d );
}
// Bump mapping from a height's screen derivatives (Mikkelsen), with unnormalised position
// derivatives so the relief keeps its size in metres at any distance.
vec3 cbBump( vec3 pos, vec3 n, vec2 dH, float faceDir ) {
  vec3 dpdx = dFdx( pos );
  vec3 dpdy = dFdy( pos );
  vec3 r1 = cross( dpdy, n );
  vec3 r2 = cross( n, dpdx );
  float det = dot( dpdx, r1 ) * faceDir;
  vec3 grad = sign( det ) * ( dH.x * r1 + dH.y * r2 );
  return normalize( abs( det ) * n - grad );
}
// How much fine detail to show: none once a cell is smaller than a few pixels.
float cbFade( vec2 p ) {
  vec2 fw = fwidth( p );
  return 1.0 - smoothstep( 0.12, 0.35, max( fw.x, fw.y ) );
}
`;

/** Applied after the vertex colour: sets `cbRough` and darkens or varies `diffuseColor`. */
const FRAGMENT_DETAIL = /* glsl */ `
#include <color_fragment>
float cbRough = vSurface.x;
float cbMetal = vSurface.y;
// Relief in metres (joints and laps sit below the face), turned into a bumped normal below.
float cbH = 0.0;
{
  int cls = int( vSurface.w + 0.5 );
  vec3 n = normalize( vWNormal );
  bool top = abs( n.y ) > 0.75;
  float h = abs( n.x ) > abs( n.z ) ? vWPos.z : vWPos.x;
  vec2 p = top ? vWPos.xz : vec2( h, vWPos.y );
  // Gentle weathering everywhere: large soft blotches.
  float macro = cbFbm( vWPos.xz * 0.045 + vWPos.y * 0.02 );
  if ( cls != 6 && cls != 27 ) diffuseColor.rgb *= 0.93 + 0.12 * macro;

  if ( cls == 1 ) {
    // Brick: 225 x 75 mm courses in stretcher bond, lighter mortar, each brick a little different.
    vec2 q = vec2( p.x / 0.225, p.y / 0.075 );
    if ( top ) q = p / vec2( 0.225, 0.11 );
    float row = floor( q.y );
    q.x += mod( row, 2.0 ) * 0.5;
    float f = cbFade( q );
    float mortar = max( cbLine( q.y, 0.09 ), cbLine( q.x, 0.035 ) );
    float tone = cbHash( floor( q ) ) - 0.5;
    diffuseColor.rgb *= 1.0 + f * ( tone * 0.16 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.6, 0.56 ) * ( 0.8 + 0.2 * macro ), mortar * f * 0.75 );
    cbRough = mix( cbRough, 0.95, mortar * f );
    cbH = f * ( -0.01 * mortar + 0.0015 * cbNoise( q * 5.0 ) );
  } else if ( cls == 2 || cls == 3 ) {
    // Roof tiles (clay) or slates: overlapping courses with a shadow line under each, staggered.
    float course = cls == 2 ? 0.16 : 0.11;
    float width = cls == 2 ? 0.27 : 0.3;
    vec2 q = top ? p / vec2( width, course ) : vec2( p.x / width, p.y / course );
    float row = floor( q.y );
    q.x += mod( row, 2.0 ) * 0.5;
    float f = cbFade( q );
    float lip = smoothstep( 0.0, 0.35, fract( q.y ) );
    float tone = cbHash( floor( q ) ) - 0.5;
    diffuseColor.rgb *= 1.0 + f * ( tone * ( cls == 2 ? 0.2 : 0.12 ) - 0.22 * ( 1.0 - lip ) - 0.12 * cbLine( q.x, 0.03 ) );
    cbH = f * ( 0.016 * fract( q.y ) - 0.006 * cbLine( q.x, 0.03 ) );
  } else if ( cls == 4 ) {
    // Masonry and render: large blocks with faint joints, and stains.
    vec2 q = top ? p / vec2( 0.9, 0.9 ) : vec2( p.x / 0.9, p.y / 0.45 );
    q.x += mod( floor( q.y ), 2.0 ) * 0.5;
    float f = cbFade( q );
    diffuseColor.rgb *= 1.0 - f * 0.09 * max( cbLine( q.y, 0.025 ), cbLine( q.x, 0.012 ) );
    diffuseColor.rgb *= 0.96 + 0.08 * cbFbm( p * 1.7 );
    cbH = f * ( -0.008 * max( cbLine( q.y, 0.025 ), cbLine( q.x, 0.012 ) ) ) + 0.002 * cbFbm( p * 6.0 ) * cbFade( p * 6.0 );
  } else if ( cls == 5 ) {
    // Asphalt: fine aggregate, darker patches.
    float f = cbFade( p * 8.0 );
    diffuseColor.rgb *= 0.92 + 0.16 * mix( 0.5, cbNoise( p * 14.0 ), f ) + 0.06 * ( cbFbm( p * 0.6 ) - 0.5 );
    cbH = 0.004 * f * cbNoise( p * 14.0 );
    cbRough = mix( cbRough, 0.97, 0.5 );
  } else if ( cls == 6 ) {
    // Glass: very smooth; a little darker and varied pane to pane.
    cbRough = min( cbRough, 0.06 );
    vec2 q = top ? p / 1.6 : vec2( p.x / 1.4, p.y / 2.8 );
    float f = cbFade( q );
    diffuseColor.rgb *= 0.82 + f * 0.12 * ( cbHash( floor( q ) ) - 0.5 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.1, 0.12, 0.14 ), f * 0.6 * max( cbLine( q.x, 0.02 ), cbLine( q.y, 0.012 ) ) );
  } else if ( cls == 27 ) {
    // Vehicle glazing: smooth, with no panes (they would slide over glass that moves).
    cbRough = min( cbRough, 0.05 );
  } else if ( cls == 7 ) {
    // Wood: grain running up boards, boards 150 mm wide.
    vec2 q = top ? vec2( p.x / 0.15, p.y * 0.6 ) : vec2( p.x / 0.15, p.y * 0.6 );
    float f = cbFade( q );
    float grain = cbNoise( vec2( q.x * 4.0, q.y * 0.6 + cbNoise( q * 2.0 ) ) );
    diffuseColor.rgb *= 1.0 + f * ( ( grain - 0.5 ) * 0.22 - 0.12 * cbLine( q.x, 0.04 ) + ( cbHash( vec2( floor( q.x ), 1.0 ) ) - 0.5 ) * 0.1 );
    cbH = f * ( -0.005 * cbLine( q.x, 0.04 ) + 0.0008 * grain );
  } else if ( cls == 8 ) {
    // Foliage and grass: dappled colour.
    diffuseColor.rgb *= 0.86 + 0.28 * cbFbm( vWPos.xz * 0.9 + vWPos.y * 0.7 );
    cbRough = max( cbRough, 0.85 );
    vec2 lq = vWPos.xz * 7.0 + vWPos.y * 5.0;
    cbH = 0.025 * cbNoise( lq ) * cbFade( lq );
  } else if ( cls == 9 ) {
    // Paving: 600 mm slabs with joints.
    vec2 q = top ? p / 0.6 : vec2( p.x / 0.6, p.y / 0.15 );
    q.x += mod( floor( q.y ), 2.0 ) * 0.5;
    float f = cbFade( q );
    float tone = cbHash( floor( q ) ) - 0.5;
    diffuseColor.rgb *= 1.0 + f * ( tone * 0.08 - 0.2 * max( cbLine( q.x, 0.02 ), cbLine( q.y, 0.02 ) ) );
    cbH = f * ( -0.008 * max( cbLine( q.x, 0.02 ), cbLine( q.y, 0.02 ) ) + 0.002 * tone );
  } else if ( cls == 10 ) {
    // Metal: faint brushing.
    float f = cbFade( p * 4.0 );
    diffuseColor.rgb *= 1.0 + f * 0.06 * ( cbNoise( vec2( p.x * 40.0, p.y * 2.0 ) ) - 0.5 );
  } else if ( cls == 23 ) {
    // Lawns and verges take the season: lawnSeason.rgb is the colour, .a how much of it.
    diffuseColor.rgb = mix( diffuseColor.rgb, lawnSeason.rgb * ( 0.9 + 0.2 * cbFbm( vWPos.xz * 0.7 ) ), lawnSeason.a );
    diffuseColor.rgb *= 0.88 + 0.24 * cbFbm( vWPos.xz * 0.9 );
    cbRough = max( cbRough, 0.88 );
    vec2 gq = vWPos.xz * 9.0;
    cbH = 0.01 * cbNoise( gq ) * cbFade( gq );
  } else if ( cls == 20 || cls == 21 ) {
    // Clothing: the chosen colour, with a fine weave.
    diffuseColor.rgb *= cls == 20 ? tintA : tintB;
    vec2 q = vec2( p.x * 260.0, p.y * 260.0 );
    diffuseColor.rgb *= 0.95 + 0.08 * cbNoise( q ) * cbFade( q * 0.02 );
    cbH = 0.0004 * cbNoise( q * 0.08 ) * cbFade( q * 0.08 );
    cbRough = max( cbRough, 0.7 );
  } else if ( cls == 22 || cls == 24 ) {
    // Skin (and lips, which follow it): soft, with a little warmth variation. skinScale turns the
    // Figure's own tone into the chosen one.
    diffuseColor.rgb *= skinScale * ( 0.97 + 0.05 * cbNoise( vWPos.xy * 40.0 ) );
    cbRough = max( cbRough, cls == 22 ? 0.55 : 0.45 );
  } else if ( cls == 25 ) {
    // Hair, brows and beards in the chosen colour; the strands are in the vertex colour.
    diffuseColor.rgb *= hairScale * ( 0.97 + 0.06 * cbFbm( p * 1.3 ) );
  } else if ( cls == 26 ) {
    diffuseColor.rgb *= irisScale;
  } else {
    diffuseColor.rgb *= 0.97 + 0.06 * cbFbm( p * 1.3 );
  }
}
vec2 cbDH = vec2( dFdx( cbH ), dFdy( cbH ) );
`;

/** Options for a city material. */
export interface CityMaterialOptions {
  /** See-through parts: their opacity is in the surface attribute's third value. */
  readonly clear?: boolean;
  /** Scales see-through parts' opacity (zone tints are a faint wash on the ground in 3D). */
  readonly alpha?: number;
}

/** The tint colours of a city material (Outfit pieces use their own material). */
export function tintsOf(material: MeshStandardMaterial): {
  tintA: { value: Color };
  tintB: { value: Color };
  lawnSeason: { value: Vector4 };
  /** Multiply the Explorer's baked skin, hair and iris colours into the chosen ones. */
  skinScale: { value: Color };
  hairScale: { value: Color };
  irisScale: { value: Color };
} {
  return material.userData['tints'] as ReturnType<typeof tintsOf>;
}

/** How lawns and verges look in each season: a colour (linear) and how much of it. */
export const LAWN_SEASON = {
  spring: [0.2, 0.46, 0.11, 0.35],
  summer: [0, 0, 0, 0],
  autumn: [0.33, 0.34, 0.12, 0.45],
  winter: [0.86, 0.9, 0.97, 0.82],
} as const;

/** A standard material reading its look from the model's vertex attributes. */
export function createCityMaterial(options: CityMaterialOptions = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    transparent: !!options.clear,
    depthWrite: !options.clear,
    // Both faces: the art models walls, tents and track banking as single sheets, which vanished
    // from behind (from inside a tent, or once the camera slipped through a wall).
    side: DoubleSide,
    // Shadows are cast as before, from the faces turned away from the sun.
    shadowSide: BackSide,
  });
  material.name = options.clear ? 'explore-city-clear' : 'explore-city';
  const tints = {
    tintA: { value: new Color(1, 1, 1) },
    tintB: { value: new Color(1, 1, 1) },
    lawnSeason: { value: new Vector4(1, 1, 1, 0) },
    skinScale: { value: new Color(1, 1, 1) },
    hairScale: { value: new Color(1, 1, 1) },
    irisScale: { value: new Color(1, 1, 1) },
  };
  material.userData['tints'] = tints;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['tintA'] = tints.tintA;
    shader.uniforms['tintB'] = tints.tintB;
    shader.uniforms['lawnSeason'] = tints.lawnSeason;
    shader.uniforms['skinScale'] = tints.skinScale;
    shader.uniforms['hairScale'] = tints.hairScale;
    shader.uniforms['irisScale'] = tints.irisScale;
    shader.vertexShader =
      VERTEX_HEAD + shader.vertexShader.replace('#include <worldpos_vertex>', VERTEX_BODY);
    let fragment = FRAGMENT_HEAD + shader.fragmentShader;
    fragment = fragment.replace('#include <color_fragment>', FRAGMENT_DETAIL);
    fragment = fragment.replace(
      '#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n normal = cbBump( -vViewPosition, normal, cbDH, faceDirection );',
    );
    fragment = fragment.replace(
      '#include <roughnessmap_fragment>',
      'float roughnessFactor = clamp( cbRough, 0.04, 1.0 );',
    );
    fragment = fragment.replace(
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = clamp( cbMetal, 0.0, 1.0 );',
    );
    if (options.clear) {
      fragment = fragment.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n diffuseColor.a *= vSurface.z * ${(options.alpha ?? 1).toFixed(3)};`,
      );
    } else {
      fragment = fragment.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vSurface.z;',
      );
    }
    shader.fragmentShader = fragment;
  };
  // Every city material compiles the same program (per instancing and shadow variant).
  material.customProgramCacheKey = () =>
    options.clear ? `explore-city-clear-${options.alpha ?? 1}` : 'explore-city';
  return material;
}
