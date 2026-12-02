/**
 * Explore's finishing passes on capable devices: the city is drawn into a multisampled,
 * half-float target with a depth texture; ground-truth ambient occlusion (GTAO) is worked out from
 * that depth at three-quarter resolution, so creases, corners, the feet of walls and the gaps under
 * vehicles darken the way they do in daylight; then one last pass lays the occlusion over the
 * picture (fading it out into the fog), tone maps it, grades it a little and writes it to the
 * screen. No second geometry pass: the occlusion reads the depth the city already wrote.
 *
 * On lower quality tiers (and in tests) Explore renders straight to the screen as before.
 */
import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const FINISH_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const FINISH_FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D tColour;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform float aoStrength;
uniform float hasAO;
uniform float fogDensity;
uniform float cameraNear;
uniform float cameraFar;
uniform float exposure;
uniform vec2 aoTexel;
varying vec2 vUv;

vec3 neutral( vec3 color ) {
  // Khronos PBR Neutral, as three's NeutralToneMapping.
  const float StartCompression = 0.8 - 0.04;
  const float Desaturation = 0.15;
  color *= exposure;
  float x = min( color.r, min( color.g, color.b ) );
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < StartCompression ) return color;
  float d = 1. - StartCompression;
  float newPeak = 1. - d * d / ( peak + d - StartCompression );
  color *= newPeak / peak;
  float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
  return mix( color, vec3( newPeak ), g );
}

vec3 toSRGB( vec3 c ) {
  return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
}

void main() {
  vec3 colour = texture2D( tColour, vUv ).rgb;
  float depth = texture2D( tDepth, vUv ).r;
  if ( hasAO > 0.5 && depth < 1.0 ) {
    // A depth-aware blur over the denoised occlusion takes out the last of its grain.
    float viewZ = -perspectiveDepthToViewZ( depth, cameraNear, cameraFar );
    float sum = 0.0;
    float wsum = 0.0;
    for ( int j = -2; j <= 2; j++ ) {
      for ( int i = -2; i <= 2; i++ ) {
        vec2 o = vec2( float( i ), float( j ) ) * aoTexel * 1.5;
        float d = texture2D( tDepth, vUv + o ).r;
        float z = -perspectiveDepthToViewZ( d, cameraNear, cameraFar );
        float w = exp( -float( i * i + j * j ) / 4.5 ) * exp( -abs( z - viewZ ) / ( 0.04 * viewZ + 0.05 ) );
        sum += texture2D( tAO, vUv + o ).r * w;
        wsum += w;
      }
    }
    float ao = pow( sum / max( wsum, 1e-4 ), 1.35 );
    // Occlusion fades out with the fog: far away it would only grey the haze.
    float fog = 1.0 - exp( -fogDensity * fogDensity * viewZ * viewZ );
    colour *= mix( 1.0, ao, aoStrength * ( 1.0 - fog ) );
  }
  colour = neutral( colour );
  // A light grade: a touch more contrast in the mid-tones, slightly calmer colour, cooler shadows.
  float luma = dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) );
  colour = mix( vec3( luma ), colour, 0.96 );
  colour = clamp( colour, 0.0, 1.0 );
  colour = mix( colour, colour * colour * ( 3.0 - 2.0 * colour ), 0.14 );
  colour += vec3( -0.006, -0.002, 0.008 ) * ( 1.0 - smoothstep( 0.0, 0.45, luma ) );
  // A soft vignette.
  vec2 c = vUv - 0.5;
  colour *= 1.0 - 0.16 * smoothstep( 0.32, 0.85, dot( c, c ) * 2.0 );
  gl_FragColor = vec4( toSRGB( clamp( colour, 0.0, 1.0 ) ), 1.0 );
}
`;

/** Finishing passes: multisampled scene, ambient occlusion, tone mapping and grade. */
export class PostPipeline {
  private readonly target: WebGLRenderTarget;
  private readonly gtao: GTAOPass;
  private readonly finish: ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly size = new Vector2();
  private ao = true;
  /** Draw calls and triangles of the last scene render (the passes after it don't count). */
  readonly sceneStats = { calls: 0, triangles: 0 };

  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    const depthTexture = new DepthTexture(1, 1, UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    this.target = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      samples: 4,
      depthTexture,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.target.texture.name = 'explore-scene';
    this.gtao = new GTAOPass(scene, camera, 1, 1, { depthTexture });
    this.gtao.output = GTAOPass.OUTPUT.Off;
    this.gtao.updateGtaoMaterial({
      radius: 2.2,
      distanceExponent: 1.4,
      thickness: 1.6,
      scale: 1.5,
      samples: 16,
      distanceFallOff: 1,
      screenSpaceRadius: false,
    });
    this.gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 4,
      radius: 9,
      radiusExponent: 1.5,
      rings: 3,
      samples: 24,
    } as Parameters<GTAOPass['updatePdMaterial']>[0]);
    this.finish = new ShaderMaterial({
      name: 'explore-finish',
      uniforms: {
        tColour: { value: this.target.texture },
        tDepth: { value: depthTexture },
        tAO: { value: this.gtao.pdRenderTarget.texture },
        aoStrength: { value: 1 },
        hasAO: { value: 1 },
        fogDensity: { value: 0 },
        cameraNear: { value: camera.near },
        cameraFar: { value: camera.far },
        exposure: { value: renderer.toneMappingExposure },
        aoTexel: { value: new Vector2(1, 1) },
      },
      vertexShader: FINISH_VERTEX,
      fragmentShader: FINISH_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.finish);
  }

  /** Drawing-buffer size in pixels (CSS size times the pixel ratio). */
  setSize(width: number, height: number): void {
    if (this.size.x === width && this.size.y === height) return;
    this.size.set(width, height);
    this.target.setSize(width, height);
    // Occlusion is soft: three-quarter resolution is plenty.
    const aw = Math.max(1, Math.ceil(width * 0.75));
    const ah = Math.max(1, Math.ceil(height * 0.75));
    this.gtao.setSize(aw, ah);
    (this.finish.uniforms['aoTexel']!.value as Vector2).set(1 / aw, 1 / ah);
  }

  /** Ambient occlusion on or off (the finish still runs). */
  setOcclusion(on: boolean): void {
    this.ao = on;
    this.finish.uniforms['hasAO']!.value = on ? 1 : 0;
  }

  render(): void {
    const { renderer, scene, camera } = this;
    const buffer = renderer.getDrawingBufferSize(new Vector2());
    this.setSize(buffer.x, buffer.y);
    const fog = scene.fog as { density?: number } | null;
    const u = this.finish.uniforms;
    u['fogDensity']!.value = fog?.density ?? 0;
    u['cameraNear']!.value = camera.near;
    u['cameraFar']!.value = camera.far;
    u['exposure']!.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.target);
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    this.sceneStats.calls = renderer.info.render.calls;
    this.sceneStats.triangles = renderer.info.render.triangles;
    renderer.info.autoReset = true;
    if (this.ao) this.gtao.render(renderer, this.target, this.target, 0, false);
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.gtao.dispose();
    this.finish.dispose();
    this.quad.dispose();
  }
}
