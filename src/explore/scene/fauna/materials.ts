/**
 * Materials for the fauna. Every part carries its colour in vertex colours (a coat's darker back,
 * paler belly and markings are painted per vertex), so most materials differ only in how they
 * catch the light: matte fur and wool, satin hooves and horn, glossy beaks, wet skin and feathers,
 * and eyes with a clear-coat that keeps a highlight.
 *
 * Coats with a pattern (giraffe, Holstein, Dalmatian, mottled feathers) use a small shader
 * addition: the pattern mask is projected onto the body from three sides in the body's rest pose,
 * so it is sharp at any distance, sticks to the skin as the animal moves, and needs no uvs on the
 * sculpted meshes. Each vertex's `pat` says how much pattern it shows (none on a muzzle or hoof).
 */
import {
  Color,
  DoubleSide,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Texture,
} from 'three';

export interface CoatPattern {
  /** Greyscale mask, 1 where the pattern shows; null without a DOM (the coat is plain). */
  readonly mask: Texture | null;
  /** Repeats per metre. */
  readonly scale: number;
  /** Colour multiplier where the mask is 1. */
  readonly tint: Color;
}

/** Matte fur, hair or feathers in vertex colours, optionally patterned. */
export function coatMaterial(roughness: number, pattern?: CoatPattern, sheen = 0): Material {
  const mat =
    sheen > 0
      ? new MeshPhysicalMaterial({
          vertexColors: true,
          roughness,
          metalness: 0,
          sheen,
          sheenRoughness: 0.6,
          sheenColor: new Color(0xffffff),
        })
      : new MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  const mask = pattern?.mask;
  if (pattern && mask) {
    const scale = pattern.scale;
    const tint = pattern.tint;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms['uPatTex'] = { value: mask };
      shader.uniforms['uPatScale'] = { value: scale };
      shader.uniforms['uPatTint'] = { value: tint };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float pat;\nvarying float vPat;\nvarying vec3 vRestP;\nvarying vec3 vRestN;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvPat = pat;\nvRestP = position;\nvRestN = normal;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          [
            '#include <common>',
            'uniform sampler2D uPatTex;',
            'uniform float uPatScale;',
            'uniform vec3 uPatTint;',
            'varying float vPat;',
            'varying vec3 vRestP;',
            'varying vec3 vRestN;',
          ].join('\n'),
        )
        .replace(
          '#include <color_fragment>',
          [
            '#include <color_fragment>',
            '{',
            '  vec3 bw = pow(abs(normalize(vRestN)), vec3(8.0));',
            '  bw /= (bw.x + bw.y + bw.z + 1e-5);',
            '  vec3 q = vRestP * uPatScale;',
            '  float m = texture2D(uPatTex, q.zy).r * bw.x + texture2D(uPatTex, q.xz + 0.37).r * bw.y',
            '    + texture2D(uPatTex, q.xy + 0.61).r * bw.z;',
            '  diffuseColor.rgb *= mix(vec3(1.0), uPatTint, clamp(m * vPat, 0.0, 1.0));',
            '}',
          ].join('\n'),
        );
    };
    mat.customProgramCacheKey = () => 'fauna-coat-pattern';
  }
  return mat;
}

/** Hooves, horns, claws, beaks: satin keratin. */
export function hornMaterial(roughness = 0.45): Material {
  return new MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
}

/** Wet or oily skin and feathers (seal, penguin, a swimming duck), with a light clear-coat. */
export function wetMaterial(roughness = 0.35): Material {
  return new MeshPhysicalMaterial({
    vertexColors: true,
    roughness,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
  });
}

/** Eyes: dark and glassy, so they catch the sun and the sky. */
export function eyeMaterial(): Material {
  return new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    specularIntensity: 1,
  });
}

/** The tiny bright catchlight in each eye, which reads as life even in flat light. */
export function catchlightMaterial(): Material {
  return new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveIntensity: 0.9,
    roughness: 1,
    vertexColors: false,
  });
}

/** Fish skin: a uv-mapped colour map with a satin, slightly iridescent sheen. */
export function fishMaterial(
  map: Texture | null,
  iridescence: number,
  metalness: number,
): Material {
  return new MeshPhysicalMaterial({
    vertexColors: true,
    map,
    roughness: 0.32,
    metalness,
    iridescence,
    iridescenceIOR: 1.6,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
  });
}

/** Thin, see-through membranes (fins, butterfly wings): alpha-tested and two-sided. */
export function membraneMaterial(map: Texture | null, opacity = 1, roughness = 0.6): Material {
  return new MeshStandardMaterial({
    vertexColors: true,
    map,
    roughness,
    metalness: 0,
    side: DoubleSide,
    transparent: opacity < 1,
    opacity,
    alphaTest: map ? 0.35 : 0,
    depthWrite: true,
  });
}

/** Linear colour from an sRGB hex. */
export function srgb(hex: number): Color {
  return new Color().setHex(hex);
}

/** `a` → `b` by `t`, in linear space, as a new colour. */
export function mix(a: Color, b: Color, t: number): Color {
  return a.clone().lerp(b, Math.max(0, Math.min(1, t)));
}
