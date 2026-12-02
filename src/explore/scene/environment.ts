/**
 * Daylight for the 3D city (#106): a physically based sky, the sun from the same direction as the
 * sprites' key light (from the map's top-left: -x and a little +z, 45 degrees up), a soft sky
 * fill, reflections of the sky on glass and water, real-time shadows near the camera, and fog that
 * hides the draw distance. The light is fixed: Explore's city is paused.
 */
import {
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  PMREMGenerator,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/** Unit vector towards the sun: the sprites' key light (art repo `cbart/scene.py`). */
export const SUN_DIRECTION = (() => {
  // Blender's (u, -v) direction (-1, -0.55): towards -x and +z in Explore's axes, 45 degrees up.
  const h = new Vector3(-1, 0, 0.55).normalize();
  const el = Math.PI / 4;
  return new Vector3(h.x * Math.cos(el), Math.sin(el), h.z * Math.cos(el)).normalize();
})();

export const FOG_COLOUR = new Color(0xc4d8ea);

export interface Daylight {
  readonly sun: DirectionalLight;
  readonly fill: HemisphereLight;
  readonly sky: Mesh;
  readonly environment: Texture;
  /** Moves the shadow-casting area to follow a point, snapped to its texels so edges hold still. */
  follow(point: Vector3): void;
  dispose(): void;
}

/** Shadow quality by how capable the device looks. */
export interface ShadowSettings {
  readonly size: number;
  /** Half the width of the area round the camera that gets shadows (metres). */
  readonly extent: number;
}

export function createDaylight(
  scene: Scene,
  renderer: WebGLRenderer,
  shadows: ShadowSettings,
  drawDistance: number,
): Daylight {
  const sky = new Sky();
  sky.scale.setScalar(20000);
  const u = sky.material.uniforms;
  u['turbidity']!.value = 4.5;
  u['rayleigh']!.value = 1.35;
  u['mieCoefficient']!.value = 0.004;
  u['mieDirectionalG']!.value = 0.82;
  u['sunPosition']!.value.copy(SUN_DIRECTION).multiplyScalar(1000);
  sky.name = 'sky';
  scene.add(sky);

  // Reflections and image-based fill from the same sky.
  const pmrem = new PMREMGenerator(renderer);
  const skyScene = new Scene();
  const skyCopy = new Sky();
  skyCopy.scale.setScalar(20000);
  for (const key of Object.keys(u)) skyCopy.material.uniforms[key]!.value = u[key]!.value;
  skyScene.add(skyCopy);
  const envTarget = pmrem.fromScene(skyScene, 0, 1, 30000);
  const environment = envTarget.texture;
  skyCopy.geometry.dispose();
  skyCopy.material.dispose();
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.42;

  const sun = new DirectionalLight(0xfff1dc, 3.4);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadows.size, shadows.size);
  const cam = sun.shadow.camera;
  cam.left = -shadows.extent;
  cam.right = shadows.extent;
  cam.top = shadows.extent;
  cam.bottom = -shadows.extent;
  cam.near = 1;
  cam.far = 900;
  cam.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new HemisphereLight(0xbcd6f2, 0x4f5d3a, 0.16);
  fill.name = 'sky-fill';
  scene.add(fill);

  scene.fog = new FogExp2(FOG_COLOUR, 1.75 / drawDistance);
  scene.background = FOG_COLOUR;

  const texel = (2 * shadows.extent) / shadows.size;
  const lightSpace = new Vector3();
  return {
    sun,
    fill,
    sky,
    environment,
    follow(point: Vector3) {
      // Snap the shadow camera's centre to whole texels in light space, so shadows don't crawl.
      const right = new Vector3().crossVectors(SUN_DIRECTION, new Vector3(0, 1, 0)).normalize();
      const up = new Vector3().crossVectors(right, SUN_DIRECTION).normalize();
      lightSpace.set(point.dot(right), point.dot(up), point.dot(SUN_DIRECTION));
      lightSpace.x = Math.round(lightSpace.x / texel) * texel;
      lightSpace.y = Math.round(lightSpace.y / texel) * texel;
      const centre = right
        .multiplyScalar(lightSpace.x)
        .add(up.multiplyScalar(lightSpace.y))
        .add(SUN_DIRECTION.clone().multiplyScalar(lightSpace.z));
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(SUN_DIRECTION, 400);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
    },
    dispose() {
      scene.remove(sky, sun, sun.target, fill);
      sky.geometry.dispose();
      sky.material.dispose();
      // A shadow map has a depth texture of its own, which its render target does not free.
      sun.shadow.map?.depthTexture?.dispose();
      sun.shadow.map?.dispose();
      sun.dispose();
      fill.dispose();
      environment.dispose();
      envTarget.dispose();
      scene.environment = null;
      scene.fog = null;
      scene.background = null;
    },
  };
}
