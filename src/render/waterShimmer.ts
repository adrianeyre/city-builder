/**
 * The water shimmer (PRD §6.6 layer 4, decision 25: "real-time PixiJS particles and shaders"): a
 * small fragment shader over the ground layer that ripples the light on water (and on floods,
 * which are drawn as water) with three moving wave trains and adds small glints where they peak
 * together.
 * Land is untouched: the shader only lifts strongly blue pixels. It is switched off under reduced
 * motion, so the reference screenshots never see it.
 */
import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const VERTEX = `in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`;

const FRAGMENT = `in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
// The vertex shader declares it at high precision, and both stages must agree.
uniform highp vec4 uInputSize;
uniform float uTime;

void main(void)
{
    vec4 colour = texture(uTexture, vTextureCoord);
    // Water: clearly bluer than it is red or green (premultiplied, so compare against alpha).
    float blue = colour.b - max(colour.r, colour.g);
    float water = smoothstep(0.08 * colour.a, 0.2 * colour.a, blue) * step(0.45 * colour.a, colour.b);
    vec2 p = vTextureCoord * uInputSize.xy;
    // Three wave trains at unrelated angles and speeds, so the pattern never lines up into a grid:
    // two short chops and a long, slow swell.
    float chopA = sin(dot(p, vec2(0.043, 0.081)) + uTime * 1.4);
    float chopB = sin(dot(p, vec2(-0.067, 0.047)) - uTime * 1.1);
    float swell = sin(dot(p, vec2(0.011, -0.023)) + uTime * 0.5);
    float light = (chopA + chopB) * 0.5;
    // Glints only where every train peaks at once: small, scattered sparkles.
    float crest = max(0.0, (chopA + chopB + swell) / 3.0);
    float glint = pow(crest, 28.0);
    colour.rgb += water * (light * 0.022 + swell * 0.018 + glint * 0.45) * colour.a;
    finalColor = colour;
}
`;

export class WaterShimmer {
  readonly filter: Filter;
  private readonly uniforms: UniformGroup<{ uTime: { value: number; type: 'f32' } }>;

  constructor() {
    this.uniforms = new UniformGroup({ uTime: { value: 0, type: 'f32' } });
    this.filter = new Filter({
      glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'water-shimmer' }),
      resources: { shimmerUniforms: this.uniforms },
    });
  }

  /** Advances the waves to `nowMs`. */
  update(nowMs: number): void {
    this.uniforms.uniforms.uTime = (nowMs / 1000) % 10_000;
  }

  destroy(): void {
    this.filter.destroy();
  }
}
