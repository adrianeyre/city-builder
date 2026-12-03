/**
 * The Explorer panel's 3D preview (#110): the Explorer in the chosen Figure and Outfit, turning
 * slowly on a plinth under soft studio light. A small renderer of its own, loaded with the panel
 * and freed when it closes.
 */
import {
  Box3,
  MathUtils,
  NeutralToneMapping,
  CircleGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { resolveLook, type ExplorerLook } from './look';
import { parseManifest, type ExplorerManifest } from './manifest';
import { ExplorerFigure, loadLook } from './scene/figure';
import { ModelLibrary } from './scene/models';

export class ExplorerPreview {
  readonly canvas: HTMLCanvasElement;
  art: ExplorerManifest | null = null;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 0.1, 50);
  private readonly library: ModelLibrary;
  private readonly figure = new ExplorerFigure();
  private readonly plinth: Mesh;
  private readonly base: string;
  private running = false;
  private angle = 0.5;
  private last = 0;
  private disposed = false;
  private pending = 0;
  private readonly reduceMotion: boolean;
  /** Where the camera is looking: 0 the whole Explorer, 1 the face close up. */
  private zoom = 0;
  /** The top of the Explorer and anything held, in metres: the whole-body view frames up to it. */
  private top = 1.9;
  private zoomTarget = 0;
  private time = 0;

  constructor(base: string, reduceMotion: boolean) {
    this.base = base;
    this.reduceMotion = reduceMotion;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('data-testid', 'explorer-preview');
    this.library = new ModelLibrary(base, this.renderer);
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environmentIntensity = 0.6;
    const key = new DirectionalLight(0xfff2e0, 2.2);
    key.position.set(-2, 4, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -1.5;
    cam.right = cam.top = 1.5;
    key.shadow.radius = 4;
    key.shadow.bias = -0.0005;
    this.scene.add(key, new HemisphereLight(0xdce8f5, 0x8a8073, 0.7));
    this.plinth = new Mesh(
      new CircleGeometry(0.75, 64).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ color: new Color(0xd9d4cb), roughness: 0.85 }),
    );
    this.plinth.receiveShadow = true;
    this.scene.add(this.plinth, this.figure.root);
    this.camera.position.set(0, 1.1, 4.3);
    this.camera.lookAt(0, 0.92, 0);
  }

  /** Loads the art list (Figures, styles, palette). False when the art is missing. */
  async init(): Promise<boolean> {
    try {
      const response = await fetch(`${this.base}manifest.json`);
      if (!response.ok) return false;
      this.art = parseManifest(await response.json()).explorer;
      return this.art.figures.length > 0;
    } catch {
      return false;
    }
  }

  /** Shows a look (loading its pieces first; a newer call wins). */
  async setLook(look: ExplorerLook): Promise<void> {
    const art = this.art;
    if (!art) return;
    const ticket = ++this.pending;
    const resolved = resolveLook(look, art);
    await loadLook(art, resolved, this.library);
    if (this.disposed || ticket !== this.pending) return;
    this.figure.dress(art, resolved, this.library);
    // Frame a tall held item (an open umbrella, a balloon) as well as the Explorer.
    this.top = Math.max(1.9, new Box3().setFromObject(this.figure.root).max.y);
    this.draw();
  }

  /**
   * Frames the whole Explorer, the head and shoulders (for choosing hair and earrings), or the
   * face close up (for choosing the face's features).
   */
  focus(target: 'body' | 'head' | 'face'): void {
    this.zoomTarget = target === 'face' ? 1 : target === 'head' ? 0.8 : 0;
    if (this.reduceMotion) this.zoom = this.zoomTarget;
    this.draw();
  }

  /** Sizes the canvas to its box, and starts turning. */
  start(): void {
    this.resize();
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.loop);
  }

  resize(): void {
    const box = this.canvas.parentElement;
    const w = Math.max(1, box?.clientWidth ?? 280);
    const h = Math.max(1, box?.clientHeight ?? 320);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  private readonly loop = (now: number): void => {
    if (!this.running || this.disposed) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    // A slow turn (a full one in about 14 seconds); still for reduced motion, when nothing changes
    // between frames (a new look, framing or size draws it). Close up on the face it sways gently
    // from side to side instead, so the face stays in view.
    if (this.reduceMotion) return;
    this.time += dt;
    this.angle += dt * 0.45 * (1 - this.zoom);
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 5);
    this.draw();
  };

  private draw(): void {
    if (this.disposed) return;
    const z = this.zoom * this.zoom * (3 - 2 * this.zoom);
    const sway = this.reduceMotion ? 0 : 0.45 * Math.sin(this.time * 0.5);
    // Close up, the turn eases back to facing the camera, with the sway.
    const facing = Math.round(this.angle / (2 * Math.PI)) * 2 * Math.PI;
    this.figure.root.rotation.y = this.angle + (facing + sway - this.angle) * z;
    const eye = this.figure.eyeHeight;
    // The whole body (and anything held) from the plinth up to `top`, with a little room.
    const half = (this.top + 0.15) / 2 + 0.08;
    const far = half / Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    const lookY = (this.top - 0.15) / 2 + 0.02;
    this.camera.position.set(
      0,
      lookY + 0.18 + (eye - 0.02 - lookY - 0.18) * z,
      far + (1.15 - far) * z,
    );
    this.camera.lookAt(0, lookY + (eye - 0.06 - lookY) * z, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.running = false;
    this.figure.dispose();
    this.plinth.geometry.dispose();
    (this.plinth.material as MeshStandardMaterial).dispose();
    this.scene.environment?.dispose();
    this.library.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
