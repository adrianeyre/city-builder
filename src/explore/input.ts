/**
 * Explore's controls (#108, #111, #113): keyboard, mouse (looking round under pointer lock) and
 * gamepad (standard mapping), read into one set of intents each frame. Listed for players in
 * `docs/controls.md`.
 *
 * Keyboard: W A S D move (or drive), the up and down arrows move too and the left and right arrows
 * turn the view (or steer), Shift runs (R keeps running on until pressed again), Space is the
 * handbrake, H sounds the horn while held, L and N switch the blue lights and siren of a police
 * car, ambulance or fire engine on and off, E gets in and out of vehicles and trains, V switches between the third- and first-person camera, Q and Z
 * pick the left and right branch at the next points when driving a train, O opens the Explorer
 * panel, Esc goes back to the map (the first press only frees the mouse when it is captured).
 *
 * Gamepad: left stick moves or steers, right stick looks, right and left triggers accelerate and
 * brake, A (bottom button) gets in and out, Y (top) switches the camera, B (right) sprints or is the
 * handbrake, clicking the right stick sounds the horn, the d-pad's up and down switch the blue
 * lights and the siren, the bumpers pick a branch at points, Start opens the Explorer panel and Back returns
 * to the map. Clicking the left stick keeps running on, as R does.
 *
 * Flying: W and S move a plane's throttle and fly a helicopter forwards and back, the up and down
 * arrows raise and lower a plane's nose and climb and descend in a helicopter, A and D (or the left
 * and right arrows) bank or turn, Space holds a plane's wheel brakes. On a gamepad the left stick
 * pitches (or flies a helicopter forwards) and banks, and the triggers work the throttle (or climb
 * and descend).
 *
 * Touch (#117): the on-screen controls (`ExploreTouch.svelte`) drive a `TouchPad`: a stick on the
 * left moves (or drives: up is the throttle, down the brake, sideways steers), dragging on the
 * right looks round, and buttons get in and out, switch the camera, run, hold the handbrake or the
 * horn, switch an emergency vehicle's lights and siren, and pick a branch at the points.
 */

/** A button on the touch controls that is held down. */
export type TouchHold = 'run' | 'handbrake' | 'horn' | 'branchLeft' | 'branchRight' | 'up' | 'down';
/** A button on the touch controls that acts once when tapped. */
export type TouchTap = 'use' | 'camera' | 'panel' | 'exit' | 'runLock' | 'lights' | 'siren';

/** What the on-screen touch controls feed into Explore's input. */
export interface TouchPad {
  /** The move stick: x right, y forward, each -1 to 1 (0, 0 when let go). */
  move(x: number, y: number): void;
  /** A look drag, in CSS pixels since the last call. */
  look(dx: number, dy: number): void;
  hold(button: TouchHold, down: boolean): void;
  tap(button: TouchTap): void;
  /** Lets go of everything (the controls were hidden, or the page lost focus). */
  release(): void;
}

export interface Intents {
  /** Walking: forward/back and right/left, -1 to 1. */
  readonly forward: number;
  readonly right: number;
  readonly run: boolean;
  /** Looking: radians to turn the camera this frame (yaw right, pitch up), from mouse, stick or touch. */
  readonly lookYaw: number;
  readonly lookPitch: number;
  /**
   * Radians the left and right arrow keys turn the view this frame. Kept apart from `lookYaw`
   * because when driving those keys steer instead, and must not also swing the camera round.
   */
  readonly keyYaw: number;
  /** Camera distance change (mouse wheel), in steps. */
  readonly zoom: number;
  /** Driving: throttle and brake 0 to 1, steering -1 (left) to 1 (right). */
  readonly throttle: number;
  readonly brake: number;
  readonly steer: number;
  readonly handbrake: boolean;
  /** The horn, while held. */
  readonly horn: boolean;
  /** Train: -1 left, 0 straight on, +1 right at the next points (held). */
  readonly branch: -1 | 0 | 1;
  /** Pressed this frame. */
  readonly use: boolean;
  readonly camera: boolean;
  readonly panel: boolean;
  readonly exit: boolean;
  /** An emergency vehicle's blue lights and siren switched (pressed this frame). */
  readonly lights: boolean;
  readonly siren: boolean;
  /**
   * Flying, -1 to 1 each. A plane's throttle lever (W and S, the triggers, or the touch Up and
   * Down buttons) and its nose (the up and down arrows, or the stick); a helicopter flies forwards
   * on W and S (or the stick) and climbs on the up and down arrows (or the triggers, or Up and
   * Down). Banking or turning is `steer`.
   */
  readonly lever: number;
  readonly pitch: number;
  readonly heliForward: number;
  readonly heliLift: number;
}

const MOUSE_SENSITIVITY = 0.0022;
const STICK_LOOK = 2.6;
const DEAD_ZONE = 0.18;
/** Radians a second the arrow keys turn the view. */
const KEY_TURN = 1.9;
/** Radians a touch look drag turns the view per CSS pixel. */
const TOUCH_LOOK = 0.0062;

function dead(v: number): number {
  return Math.abs(v) < DEAD_ZONE ? 0 : (v - Math.sign(v) * DEAD_ZONE) / (1 - DEAD_ZONE);
}

/** The keys Explore handles itself (so the map's shortcuts never see them while exploring). */
const KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
  'KeyE',
  'KeyV',
  'KeyQ',
  'KeyZ',
  'KeyO',
  'KeyR',
  'KeyH',
  'KeyL',
  'KeyN',
  'Escape',
]);

export class ExploreInput {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private wheel = 0;
  private padPressed = new Set<number>();
  private padHeld = new Set<number>();
  /** True while the mouse is captured for looking round. */
  locked = false;
  /** Running stays on (R, a click of the left stick, or the touch Run button) until switched off. */
  runLock = false;
  private touchMove = { x: 0, y: 0 };
  private touchLook = { x: 0, y: 0 };
  private readonly touchHeld = new Set<TouchHold>();
  private readonly touchTapped = new Set<TouchTap>();
  /** The touch controls' way in. */
  readonly touch: TouchPad = {
    move: (x, y) => {
      const len = Math.hypot(x, y);
      const k = len > 1 ? 1 / len : 1;
      this.touchMove = { x: x * k, y: y * k };
    },
    look: (dx, dy) => {
      this.touchLook.x += dx;
      this.touchLook.y += dy;
    },
    hold: (button, down) => {
      if (down) this.touchHeld.add(button);
      else this.touchHeld.delete(button);
    },
    tap: (button) => {
      this.touchTapped.add(button);
    },
    release: () => {
      this.touchMove = { x: 0, y: 0 };
      this.touchLook = { x: 0, y: 0 };
      this.touchHeld.clear();
    },
  };
  private readonly element: HTMLElement;
  private readonly cleanups: (() => void)[] = [];

  constructor(element: HTMLElement) {
    this.element = element;
    type Events = WindowEventMap & DocumentEventMap;
    const on = <K extends keyof Events>(
      target: Window | Document | HTMLElement,
      type: K,
      fn: (e: Events[K]) => void,
      options?: AddEventListenerOptions,
    ): void => {
      target.addEventListener(type, fn as EventListener, options);
      this.cleanups.push(() => target.removeEventListener(type, fn as EventListener, options));
    };
    on(
      window,
      'keydown',
      (e) => {
        if (!KEYS.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
        // Keys in the Explorer panel (a modal dialog) and in form fields belong to them.
        const t = e.target as HTMLElement | null;
        if (t && (t.closest('dialog') || t.tagName === 'INPUT' || t.tagName === 'SELECT')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) this.pressed.add(e.code);
        this.held.add(e.code);
      },
      { capture: true },
    );
    on(
      window,
      'keyup',
      (e) => {
        if (!KEYS.has(e.code)) return;
        this.held.delete(e.code);
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
    on(window, 'blur', () => {
      this.held.clear();
      this.touch.release();
    });
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.element;
    });
    on(window, 'mousemove', (e) => {
      if (!this.locked) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
    on(
      element,
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheel += Math.sign(e.deltaY);
      },
      { passive: false },
    );
    // A click on the 3D view captures the mouse for looking round.
    on(element, 'click', () => this.capture());
  }

  capture(): void {
    if (this.locked || !this.element.requestPointerLock) return;
    try {
      const result = this.element.requestPointerLock() as unknown;
      if (result instanceof Promise) result.catch(() => undefined);
    } catch {
      // Pointer lock is not available (tests, some browsers): keyboard looking still works.
    }
  }

  release(): void {
    if (this.locked && document.exitPointerLock) document.exitPointerLock();
  }

  private readPad(): Gamepad | null {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected && p.mapping === 'standard') return p;
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  /** The intents for a frame of `dt` seconds; presses are consumed. */
  read(dt: number): Intents {
    const k = (code: string): number => (this.held.has(code) ? 1 : 0);
    const was = (code: string): boolean => this.pressed.has(code);
    let forward = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
    const ws = k('KeyW') - k('KeyS');
    const arrows = k('ArrowUp') - k('ArrowDown');
    let lever = ws;
    let pitch = arrows;
    let heliForward = ws;
    let heliLift = arrows;
    let right = k('KeyD') - k('KeyA');
    const turn = k('ArrowRight') - k('ArrowLeft');
    forward = Math.max(-1, Math.min(1, forward));
    right = Math.max(-1, Math.min(1, right));
    // The left and right arrows turn the view (the keyboard's way to look round without a mouse),
    // or steer when driving.
    const keyYaw = turn * KEY_TURN * dt;
    let lookYaw = this.mouseX * MOUSE_SENSITIVITY;
    let lookPitch = -this.mouseY * MOUSE_SENSITIVITY;
    this.mouseX = 0;
    this.mouseY = 0;
    if (was('KeyR')) this.runLock = !this.runLock;
    if (this.touchTapped.has('runLock')) this.runLock = !this.runLock;
    let run = this.held.has('ShiftLeft') || this.held.has('ShiftRight') || this.runLock;
    let throttle = forward > 0 ? forward : 0;
    let brake = forward < 0 ? -forward : 0;
    let steer = Math.max(-1, Math.min(1, right + turn));
    let handbrake = this.held.has('Space');
    // Held, or tapped between two frames (still a short beep).
    let horn = this.held.has('KeyH') || was('KeyH');
    let lights = was('KeyL');
    let siren = was('KeyN');
    let branch: -1 | 0 | 1 = this.held.has('KeyQ') ? -1 : this.held.has('KeyZ') ? 1 : 0;
    let use = was('KeyE');
    let camera = was('KeyV');
    let panel = was('KeyO');
    let exit = was('Escape');
    this.pressed.clear();

    // Touch: the stick moves, steers and drives; a drag on the right looks round.
    const tm = this.touchMove;
    if (tm.x !== 0 || tm.y !== 0) {
      forward = tm.y;
      right = tm.x;
      steer = tm.x;
      throttle = Math.max(0, tm.y);
      brake = Math.max(0, -tm.y);
    }
    lookYaw += this.touchLook.x * TOUCH_LOOK;
    lookPitch -= this.touchLook.y * TOUCH_LOOK;
    this.touchLook = { x: 0, y: 0 };
    const th = this.touchHeld;
    if (tm.x !== 0 || tm.y !== 0) {
      pitch = tm.y;
      heliForward = tm.y;
    }
    const upDown = (th.has('up') ? 1 : 0) - (th.has('down') ? 1 : 0);
    if (upDown !== 0) {
      lever = upDown;
      heliLift = upDown;
    }
    run = run || th.has('run');
    handbrake = handbrake || th.has('handbrake');
    horn = horn || th.has('horn');
    if (th.has('branchLeft')) branch = -1;
    else if (th.has('branchRight')) branch = 1;
    const tt = this.touchTapped;
    use = use || tt.has('use');
    camera = camera || tt.has('camera');
    panel = panel || tt.has('panel');
    exit = exit || tt.has('exit');
    lights = lights || tt.has('lights');
    siren = siren || tt.has('siren');
    tt.clear();
    const zoom = this.wheel;
    this.wheel = 0;

    const pad = this.readPad();
    if (pad) {
      const b = (i: number): boolean => !!pad.buttons[i]?.pressed;
      const value = (i: number): number => pad.buttons[i]?.value ?? 0;
      const now = new Set<number>();
      for (let i = 0; i < pad.buttons.length; i++) if (b(i)) now.add(i);
      const edge = (i: number): boolean => now.has(i) && !this.padHeld.has(i);
      this.padPressed = new Set([...now].filter((i) => !this.padHeld.has(i)));
      this.padHeld = now;
      const lx = dead(pad.axes[0] ?? 0);
      const ly = dead(pad.axes[1] ?? 0);
      const rx = dead(pad.axes[2] ?? 0);
      const ry = dead(pad.axes[3] ?? 0);
      if (lx !== 0 || ly !== 0) {
        forward = -ly;
        right = lx;
        steer = lx;
      }
      lookYaw += rx * STICK_LOOK * dt;
      lookPitch -= ry * STICK_LOOK * dt;
      const rt = value(7);
      const lt = value(6);
      if (ly !== 0) {
        pitch = -ly;
        heliForward = -ly;
      }
      if (rt > 0.05 || lt > 0.05) {
        lever = rt - lt;
        heliLift = rt - lt;
      }
      if (rt > 0.05) throttle = rt;
      if (lt > 0.05) brake = lt;
      // Walking with the stick: forward on the stick is also the throttle.
      if (rt <= 0.05 && lt <= 0.05 && ly !== 0) {
        throttle = Math.max(0, -ly);
        brake = Math.max(0, ly);
      }
      if (edge(10)) this.runLock = !this.runLock;
      run = run || b(1) || this.runLock;
      handbrake = handbrake || b(1);
      horn = horn || b(11);
      lights = lights || edge(12);
      siren = siren || edge(13);
      if (b(4)) branch = -1;
      else if (b(5)) branch = 1;
      use = use || edge(0);
      camera = camera || edge(3);
      panel = panel || edge(9);
      exit = exit || edge(8);
    }
    return {
      forward,
      right,
      run,
      lookYaw,
      lookPitch,
      keyYaw,
      zoom,
      throttle,
      brake,
      steer,
      handbrake,
      horn,
      branch,
      use,
      camera,
      panel,
      exit,
      lights,
      siren,
      lever: Math.max(-1, Math.min(1, lever)),
      pitch: Math.max(-1, Math.min(1, pitch)),
      heliForward: Math.max(-1, Math.min(1, heliForward)),
      heliLift: Math.max(-1, Math.min(1, heliLift)),
    };
  }

  /** Forgets every key held (when the panel opens, say). */
  reset(): void {
    this.held.clear();
    this.pressed.clear();
    this.touch.release();
    this.touchTapped.clear();
    this.padPressed.clear();
    this.mouseX = 0;
    this.mouseY = 0;
  }

  dispose(): void {
    this.release();
    for (const c of this.cleanups) c();
    this.cleanups.length = 0;
  }
}
