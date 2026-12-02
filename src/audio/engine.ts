/**
 * The game's sound (PRD §7): original, procedural audio built from Web Audio oscillators,
 * envelopes and filtered noise, so no recordings or third-party samples ship.
 *
 * Browsers only allow sound after a user gesture, so the engine is silent until `unlock()` is
 * called from the first pointer or key interaction; only then is the `AudioContext` created.
 * Before that every method is a silent no-op (the latest ambience and volumes are remembered and
 * applied on unlock).
 *
 * The graph is: effect voices → effects bus ┐
 *               ambient beds  → ambient bus ┴→ master → speakers
 *
 * Explore (#116) adds its own voices on the effects bus: footsteps by surface, the engine of the
 * vehicle being driven (or the train), its horn, a police car's siren, and the crackle of a nearby
 * fire. `stopExplore()` silences them all when Explore closes. Its ambience is the same beds, set from the Explorer's
 * surroundings instead of the city's population.
 *
 * Switching sound effects off silences the effect voices and also the two beds made of distinct,
 * effect-like sounds: birdsong (separate chirps) and the disaster alarm (a pulsing tone). Players
 * hear those as effects, not as background, so they go with the switch. The hum and traffic beds
 * stay under the Ambience slider.
 */
import type { SirenTone } from '../explore/beacons';
import type { EngineNote, FootSurface } from '../explore/sound';
import {
  DEFAULT_VOLUMES,
  SILENT_AMBIENCE,
  clampVolumes,
  effectsLevel,
  type AmbienceMix,
  type SoundEffect,
  type Volumes,
} from './select';

/** A constructor for an `AudioContext`, injectable so tests can pass a fake. */
export type AudioContextConstructor = new () => AudioContext;

/** Options for an `AudioEngine`. */
export interface AudioEngineOptions {
  /** The `AudioContext` constructor; the browser's own by default. */
  readonly AudioContext?: AudioContextConstructor;
  /** The starting volumes; `DEFAULT_VOLUMES` by default. */
  readonly volumes?: Volumes;
}

/** Each bed's level at a mix value of 1, so a full city stays a quiet backdrop. */
const BED_PEAK: Readonly<Record<keyof AmbienceMix, number>> = {
  birds: 0.35,
  hum: 0.22,
  traffic: 0.18,
  alarm: 0.06,
};

/** The beds that the sound effects switch silences along with the effects (see above). */
const EFFECT_LIKE_BEDS: ReadonlySet<keyof AmbienceMix> = new Set(['birds', 'alarm']);

/** Seconds for an ambient bed to settle on a new level (a time constant, so ~3x to finish). */
const AMBIENCE_FADE = 1.2;
/** Seconds for a volume slider change to take effect, short enough to feel immediate. */
const VOLUME_FADE = 0.03;
/** The same effect is not repeated within this many seconds (zone painting fires many). */
const EFFECT_MIN_GAP = 0.06;
/** The quietest gain an exponential ramp may reach (it cannot reach 0). */
const SILENCE = 0.0001;

/** Firing pitch (Hz) of each engine at idle and at the red line. */
const ENGINE_PITCH: Readonly<Record<EngineNote['kind'], readonly [number, number]>> = {
  car: [34, 170],
  van: [30, 140],
  bus: [24, 96],
  motorbike: [52, 280],
  train: [28, 78],
  /** A flat-four turning a propeller: a buzzing drone. */
  prop: [38, 92],
  /** Jet engines: a low rumble under the whine and rush (the noise, below). */
  jet: [40, 110],
  /** A helicopter: the rotor's blade slap, a pulse under 20 a second, under the turbine's whine. */
  rotor: [9, 18],
};
/**
 * The two notes (Hz) a horn sounds together, for each kind of vehicle: a car's bright pair, a
 * van's and a bus's deeper ones, a motorbike's high beep and a train's low air horn.
 */
const HORN_PITCH: Readonly<Record<EngineNote['kind'], readonly [number, number]>> = {
  car: [415, 523],
  van: [370, 466],
  bus: [262, 330],
  motorbike: [554, 698],
  train: [220, 277],
  prop: [440, 554],
  jet: [440, 554],
  rotor: [440, 554],
};
/** The horn's level: loud enough to hear over the engine at full throttle and the city round it. */
const HORN_LEVEL = 0.26;
/** Seconds the horn sounds for at least, so a quick tap of the key still beeps. */
const HORN_MIN = 0.18;

/**
 * The British siren tones (`SirenTone`): how each sweeps its pitch. A low-frequency oscillator of
 * `lfo` shape at `rate` Hz swings the note `depth` Hz either side of `centre`: a triangle rises and
 * falls (the wail), a sawtooth climbs and drops back (the yelp and the phaser), a square jumps
 * between two notes (the two-tone, hi-lo). The rumbler is a yelp with a deep tone (`low`) under
 * it, swept by the same oscillator.
 */
const SIREN_TONE_SHAPES: Readonly<
  Record<
    SirenTone,
    {
      readonly lfo: OscillatorType;
      readonly rate: number;
      readonly centre: number;
      readonly depth: number;
      readonly low?: { readonly centre: number; readonly depth: number };
    }
  >
> = {
  wail: { lfo: 'triangle', rate: 1 / 4.2, centre: 1060, depth: 440 },
  yelp: { lfo: 'sawtooth', rate: 3.4, centre: 1080, depth: 440 },
  'two-tone': { lfo: 'square', rate: 0.85, centre: 820, depth: 120 },
  phaser: { lfo: 'sawtooth', rate: 11, centre: 1150, depth: 380 },
  rumbler: {
    lfo: 'sawtooth',
    rate: 3.4,
    centre: 1080,
    depth: 440,
    low: { centre: 230, depth: 75 },
  },
};
/** The siren's level: well above the engine and the streets, louder than the horn. */
const SIREN_LEVEL = 0.22;

/** A held voice: the horn, or the siren. */
interface HeldVoice {
  readonly out: GainNode;
  readonly sources: AudioScheduledSourceNode[];
}

/** Metres between rail joints, for a train's clickety-clack. */
const RAIL_JOINT = 18;

/** The running engine voice of the vehicle being driven. */
interface EngineVoice {
  readonly kind: EngineNote['kind'];
  readonly out: GainNode;
  readonly roar: GainNode;
  readonly filter: BiquadFilterNode;
  readonly roarFilter: BiquadFilterNode;
  readonly oscillators: OscillatorNode[];
  readonly sources: AudioScheduledSourceNode[];
  /** Metres rolled since the last rail joint, and when it was last updated. */
  joint: number;
  last: number;
}

interface Bed {
  readonly gain: GainNode;
  readonly sources: AudioScheduledSourceNode[];
}

/** The browser's `AudioContext` constructor, or undefined without Web Audio. */
function browserAudioContext(): AudioContextConstructor | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  const g = globalThis as { AudioContext?: AudioContextConstructor };
  const legacy = globalThis as { webkitAudioContext?: AudioContextConstructor };
  return g.AudioContext ?? legacy.webkitAudioContext;
}

/** Procedural sound effects and ambient beds over the Web Audio API. */
export class AudioEngine {
  private readonly contextConstructor: AudioContextConstructor | undefined;
  private volumes: Volumes;
  private mix: AmbienceMix = SILENT_AMBIENCE;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private beds: Partial<Record<keyof AmbienceMix, Bed>> = {};
  private birdTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly lastPlayed = new Map<SoundEffect, number>();
  private suspended = false;
  private disposed = false;
  private engine: EngineVoice | null = null;
  private horn: (HeldVoice & { kind: EngineNote['kind']; started: number }) | null = null;
  private siren: (HeldVoice & { tone: SirenTone }) | null = null;
  private crackleLevel = 0;
  private crackleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: AudioEngineOptions = {}) {
    this.contextConstructor = options.AudioContext ?? browserAudioContext();
    this.volumes = clampVolumes(options.volumes ?? DEFAULT_VOLUMES);
  }

  /** True once `unlock()` has created the `AudioContext`. */
  get unlocked(): boolean {
    return this.context !== null;
  }

  /**
   * Creates the `AudioContext` and starts the ambient beds. Call it from the first pointer or
   * key interaction (browser autoplay rules); later calls only resume a context the browser
   * suspended. Stays silent if Web Audio is unavailable.
   */
  unlock(): void {
    if (this.disposed) return;
    if (this.context) {
      if (!this.suspended) this.resumeContext();
      return;
    }
    if (!this.contextConstructor) return;
    let context: AudioContext;
    try {
      context = new this.contextConstructor();
    } catch {
      return;
    }
    this.context = context;
    this.master = this.gain(this.volumes.master, context.destination);
    this.ambientBus = this.gain(this.volumes.ambient, this.master);
    this.effectsBus = this.gain(effectsLevel(this.volumes), this.master);
    this.noise = this.createNoise(context);
    this.createBeds(context);
    this.applyAmbience(0.3);
    if (!this.suspended) {
      this.resumeContext();
      this.scheduleBirds();
    }
  }

  /** Plays a short synthesised sound effect. */
  play(effect: SoundEffect): void {
    const context = this.context;
    const bus = this.effectsBus;
    if (!context || !bus || this.suspended || this.disposed || !this.volumes.effectsOn) return;
    const t = context.currentTime;
    const last = this.lastPlayed.get(effect);
    if (last !== undefined && t - last < EFFECT_MIN_GAP) return;
    this.lastPlayed.set(effect, t);
    switch (effect) {
      case 'click':
        this.tone(bus, t, 0.05, 0.08, 'sine', 1400, 1100);
        break;
      case 'build':
        this.tone(bus, t, 0.16, 0.18, 'triangle', 240, 120);
        this.noiseBurst(bus, t, 0.09, 0.12, 'lowpass', 1200, 400);
        this.tone(bus, t + 0.07, 0.12, 0.08, 'sine', 660, 640);
        break;
      case 'zone':
        this.tone(bus, t, 0.18, 0.09, 'sine', 520, 780);
        this.tone(bus, t + 0.02, 0.16, 0.04, 'triangle', 1040, 1560);
        break;
      case 'bulldoze':
        this.noiseBurst(bus, t, 0.4, 0.22, 'lowpass', 900, 150);
        this.tone(bus, t, 0.35, 0.1, 'sawtooth', 90, 45, 400);
        break;
      case 'notify':
        this.tone(bus, t, 0.45, 0.1, 'sine', 880, 880);
        this.tone(bus, t + 0.13, 0.55, 0.09, 'sine', 1320, 1320);
        break;
      case 'warning':
        this.tone(bus, t, 0.35, 0.12, 'triangle', 660, 660, 2400);
        this.tone(bus, t + 0.2, 0.5, 0.12, 'triangle', 494, 494, 2400);
        break;
      case 'disaster':
        this.noiseBurst(bus, t, 1.4, 0.3, 'lowpass', 260, 80);
        this.tone(bus, t, 1.2, 0.18, 'sine', 110, 52);
        this.tone(bus, t + 0.05, 0.9, 0.06, 'triangle', 330, 294, 1500);
        break;
      case 'error':
        this.tone(bus, t, 0.1, 0.08, 'square', 196, 185, 900);
        this.tone(bus, t + 0.12, 0.14, 0.08, 'square', 147, 139, 900);
        break;
    }
  }

  /** Crossfades the ambient beds to a new mix (each level from 0 to 1). */
  setAmbience(mix: AmbienceMix): void {
    if (this.disposed) return;
    this.mix = mix;
    this.applyAmbience(AMBIENCE_FADE);
  }

  /** Applies the player's volume sliders (clamped to 0 to 1). */
  setVolumes(volumes: Volumes): void {
    if (this.disposed) return;
    this.volumes = clampVolumes(volumes);
    const context = this.context;
    if (!context || !this.master || !this.ambientBus || !this.effectsBus) return;
    const t = context.currentTime;
    this.glide(this.master.gain, this.volumes.master, t, VOLUME_FADE);
    this.glide(this.ambientBus.gain, this.volumes.ambient, t, VOLUME_FADE);
    this.glide(this.effectsBus.gain, effectsLevel(this.volumes), t, VOLUME_FADE);
    this.applyAmbience(VOLUME_FADE);
  }

  /** Pauses all sound, for when the tab is hidden. */
  suspend(): void {
    if (this.disposed) return;
    this.suspended = true;
    this.stopBirds();
    this.stopCrackle();
    const context = this.context;
    if (!context || context.state === 'closed') return;
    context.suspend().catch(() => undefined);
  }

  /** Resumes sound after `suspend()`, for when the tab is shown again. */
  resume(): void {
    if (this.disposed) return;
    this.suspended = false;
    if (!this.context) return;
    this.resumeContext();
    this.scheduleBirds();
    this.scheduleCrackle();
  }

  /** Stops everything and closes the `AudioContext`; the engine stays silent afterwards. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopBirds();
    this.stopCrackle();
    this.stopEngine(0);
    // Closing the context below silences the horn and siren.
    this.horn = null;
    this.siren = null;
    for (const bed of Object.values(this.beds)) {
      for (const source of bed.sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
    }
    this.beds = {};
    const context = this.context;
    this.context = null;
    this.master = this.ambientBus = this.effectsBus = null;
    if (context && context.state !== 'closed') context.close().catch(() => undefined);
  }

  // --- Explore ------------------------------------------------------------------------------

  /** True while the engine voice runs (for tests). */
  get engineRunning(): boolean {
    return this.engine !== null;
  }

  /** True while the horn sounds (for tests). */
  get hornSounding(): boolean {
    return this.horn !== null;
  }

  /** True while the siren wails (for tests). */
  get sirenSounding(): boolean {
    return this.siren !== null;
  }

  /**
   * Sounds the horn of a vehicle of `kind` while it is held (call it every frame); null lets it
   * go. A new kind (another vehicle) retunes it.
   */
  setHorn(kind: EngineNote['kind'] | null): void {
    const context = this.context;
    if (!context || this.disposed) return;
    const want = kind !== null && this.volumes.effectsOn && !this.suspended ? kind : null;
    if (this.horn && this.horn.kind === want) return;
    if (this.horn) {
      // Even a tap of the key gives a short beep.
      this.release(this.horn, 0.06, this.horn.started + HORN_MIN);
      this.horn = null;
    }
    if (want === null) return;
    const t = context.currentTime;
    // Two square notes, a hard edge taken off by a lowpass, with a fast attack: a car's beep. A
    // peak round 2 kHz gives it the bite that cuts through the engine and the street.
    const out = this.gain(SILENCE, this.effectsBus!);
    out.gain.setValueAtTime(SILENCE, t);
    out.gain.linearRampToValueAtTime(want === 'train' ? HORN_LEVEL * 1.2 : HORN_LEVEL, t + 0.015);
    const filter = this.filter(context, 'lowpass', want === 'train' ? 1800 : 3600, 0.9);
    const bite = this.filter(context, 'peaking', want === 'train' ? 900 : 2000, 1);
    bite.gain.value = 6;
    bite.connect(filter);
    filter.connect(out);
    const sources: AudioScheduledSourceNode[] = [];
    for (const f of HORN_PITCH[want]) {
      const osc = context.createOscillator();
      osc.type = want === 'train' ? 'sawtooth' : 'square';
      osc.frequency.value = f;
      osc.connect(this.gain(0.5, bite));
      osc.start(t);
      sources.push(osc);
    }
    this.horn = { kind: want, out, sources, started: t };
  }

  /** The siren's tone while it sounds (for tests), else null. */
  get sirenTone(): SirenTone | null {
    return this.siren?.tone ?? null;
  }

  /**
   * Sounds an emergency vehicle's siren in `tone` (call it every frame); null lets it fade. A new
   * tone takes over at once, as on a real siren's control panel.
   */
  setSiren(tone: SirenTone | null): void {
    const context = this.context;
    if (!context || this.disposed) return;
    const want = tone !== null && this.volumes.effectsOn && !this.suspended ? tone : null;
    if ((this.siren?.tone ?? null) === want) return;
    if (this.siren) {
      this.release(this.siren, want === null ? 0.3 : 0.03);
      this.siren = null;
    }
    if (want === null) return;
    const shape = SIREN_TONE_SHAPES[want];
    const t = context.currentTime;
    const out = this.gain(SILENCE, this.effectsBus!);
    out.gain.setValueAtTime(SILENCE, t);
    out.gain.linearRampToValueAtTime(SIREN_LEVEL, t + 0.05);
    // An electronic siren drives its loudspeaker with a square-edged tone; the speaker's horn
    // passes the middle and loses the lowest and highest frequencies.
    const speaker = this.filter(context, 'peaking', 1600, 0.8);
    speaker.gain.value = 5;
    const lowpass = this.filter(context, 'lowpass', 4200, 0.7);
    const highpass = this.filter(context, 'highpass', want === 'rumbler' ? 120 : 380, 0.7);
    highpass.connect(speaker);
    speaker.connect(lowpass);
    lowpass.connect(out);
    const sweep = context.createOscillator();
    sweep.type = shape.lfo;
    sweep.frequency.value = shape.rate;
    const sources: AudioScheduledSourceNode[] = [sweep];
    const voice = (
      centre: number,
      depth: number,
      parts: readonly (readonly [OscillatorType, number, number])[],
      into: AudioNode,
    ): void => {
      for (const [type, detune, level] of parts) {
        const osc = context.createOscillator();
        osc.type = type;
        osc.frequency.value = centre * detune;
        const amount = context.createGain();
        amount.gain.value = depth * detune;
        sweep.connect(amount);
        amount.connect(osc.frequency);
        osc.connect(this.gain(level, into));
        sources.push(osc);
      }
    };
    // The note, with a slightly detuned partner for body.
    voice(
      shape.centre,
      shape.depth,
      [
        ['square', 1, 0.42],
        ['sawtooth', 1.004, 0.24],
      ],
      highpass,
    );
    if (shape.low) {
      // The rumbler's deep tone: a woofer's fat square, filtered soft.
      const woofer = this.filter(context, 'lowpass', 700, 0.9);
      woofer.connect(out);
      voice(
        shape.low.centre,
        shape.low.depth,
        [
          ['square', 1, 0.6],
          ['triangle', 0.5, 0.45],
        ],
        woofer,
      );
    }
    for (const s of sources) s.start(t);
    this.siren = { tone: want, out, sources };
  }

  /** Fades a held voice out over `fade` seconds (from `from`, or now if later) and stops it. */
  private release(voice: HeldVoice, fade: number, from = 0): void {
    const context = this.context;
    if (!context) return;
    const t = Math.max(context.currentTime, from);
    const g = voice.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + fade);
    for (const s of voice.sources) {
      try {
        s.stop(t + fade + 0.05);
      } catch {
        // Already stopped.
      }
    }
    voice.sources[0]!.onended = () => voice.out.disconnect();
  }

  /** One footstep on `surface`, `loudness` from 0 to 1. Each sounds a little different. */
  footstep(surface: FootSurface, loudness: number): void {
    const context = this.context;
    const bus = this.effectsBus;
    if (!context || !bus || this.suspended || this.disposed || !this.volumes.effectsOn) return;
    const t = context.currentTime + 0.005;
    const l = Math.min(1, Math.max(0, loudness));
    const v = 0.92 + Math.random() * 0.16;
    switch (surface) {
      case 'road':
        // A firm heel on asphalt and paving: a dull thump and a gritty scuff.
        this.tone(bus, t, 0.06, 0.16 * l, 'triangle', 150 * v, 80 * v, 700);
        this.noiseBurst(bus, t, 0.08, 0.2 * l, 'bandpass', 2000 * v, 900 * v);
        break;
      case 'hard':
        // A crisper click on stone, boards and concrete.
        this.tone(bus, t, 0.04, 0.12 * l, 'sine', 240 * v, 170 * v);
        this.noiseBurst(bus, t, 0.05, 0.18 * l, 'bandpass', 3200 * v, 1800 * v);
        break;
      case 'grass':
        // A soft brush and crunch of grass.
        this.noiseBurst(bus, t, 0.16, 0.16 * l, 'lowpass', 2600 * v, 500 * v);
        this.noiseBurst(bus, t + 0.04, 0.12, 0.08 * l, 'bandpass', 4200 * v, 2400 * v);
        break;
      case 'water':
        // A splash: a wet burst, a rising bloop and a spray of droplets.
        this.noiseBurst(bus, t, 0.28, 0.24 * l, 'bandpass', 1100 * v, 280 * v);
        this.tone(bus, t + 0.02, 0.1, 0.07 * l, 'sine', 360 * v, 880 * v);
        this.noiseBurst(bus, t + 0.05, 0.18, 0.1 * l, 'highpass', 3600 * v, 2200 * v);
        break;
    }
  }

  /**
   * The engine of the vehicle being driven, following `note` (call it every frame); null stops
   * it, fading out.
   */
  setEngine(note: EngineNote | null): void {
    const context = this.context;
    if (!context || this.disposed) return;
    if (!note || !this.volumes.effectsOn) {
      this.stopEngine(0.25);
      return;
    }
    if (this.engine && this.engine.kind !== note.kind) this.stopEngine(0.1);
    const voice = this.engine ?? (this.engine = this.startEngine(context, note.kind));
    const t = context.currentTime;
    const [lo, hi] = ENGINE_PITCH[note.kind];
    const pitch = lo + (hi - lo) * note.rpm;
    const fade = 0.06;
    voice.oscillators.forEach((osc, k) => {
      // A firing note, a sub-octave and a slightly detuned partner for body.
      const f = k === 0 ? pitch : k === 1 ? pitch / 2 : pitch * 1.012;
      osc.frequency.cancelScheduledValues(t);
      osc.frequency.setValueAtTime(osc.frequency.value, t);
      osc.frequency.setTargetAtTime(f, t, fade);
    });
    this.glide(voice.filter.frequency, 220 + 1600 * note.load + 900 * note.rpm, t, fade);
    const level = note.kind === 'train' ? 0.16 : note.kind === 'rotor' ? 0.2 : 0.12;
    this.glide(voice.out.gain, level * (0.55 + 0.45 * note.load + 0.2 * note.rpm), t, fade);
    // Tyres and wind (or steel wheels) grow with speed.
    const rush = Math.min(1, note.speed / 30);
    if (note.kind === 'jet' || note.kind === 'rotor') {
      // A jet's rush and whine, or a helicopter's turbine, follow the engine, not the road.
      const whine = note.kind === 'jet' ? 0.05 + 0.13 * note.rpm : 0.03 + 0.04 * note.rpm;
      this.glide(voice.roar.gain, whine * (0.4 + 0.6 * note.load), t, fade);
      this.glide(
        voice.roarFilter.frequency,
        (note.kind === 'jet' ? 900 : 2200) + 2200 * note.rpm,
        t,
        fade,
      );
    } else {
      this.glide(voice.roar.gain, rush * (note.kind === 'train' ? 0.16 : 0.1), t, fade);
      this.glide(voice.roarFilter.frequency, 300 + 900 * rush, t, fade);
    }
    // A train clacks over each rail joint, two bogies a car apart.
    if (note.kind === 'train') {
      const dt = Math.max(0, Math.min(0.25, t - voice.last));
      voice.joint += note.speed * dt;
      if (voice.joint >= RAIL_JOINT) {
        voice.joint %= RAIL_JOINT;
        const bus = this.effectsBus!;
        const gap = Math.min(0.35, 2.6 / Math.max(1, note.speed));
        for (const at of [0, gap]) {
          this.noiseBurst(bus, t + at, 0.07, 0.16, 'bandpass', 1400, 600);
          this.tone(bus, t + at, 0.08, 0.1, 'triangle', 120, 70, 600);
        }
      }
    }
    voice.last = t;
  }

  /** How loud a nearby fire crackles, from 0 (none in earshot) to 1 (right beside it). */
  setCrackle(level: number): void {
    if (this.disposed) return;
    const was = this.crackleLevel;
    this.crackleLevel = Math.min(1, Math.max(0, level));
    if (was <= 0.01 && this.crackleLevel > 0.01) this.scheduleCrackle();
  }

  /** Silences every Explore voice (Explore has closed). */
  stopExplore(): void {
    this.crackleLevel = 0;
    this.stopCrackle();
    this.stopEngine(0.2);
    this.setHorn(null);
    this.setSiren(null);
  }

  private startEngine(context: AudioContext, kind: EngineNote['kind']): EngineVoice {
    const bus = this.effectsBus!;
    const out = this.gain(0, bus);
    const filter = this.filter(context, 'lowpass', 400, 1.2);
    filter.connect(out);
    const oscillators: OscillatorNode[] = [];
    for (const [type, level] of [
      ['sawtooth', 0.5],
      ['square', 0.35],
      ['sawtooth', 0.3],
    ] as const) {
      const osc = context.createOscillator();
      osc.type = type;
      osc.frequency.value = ENGINE_PITCH[kind][0];
      const g = this.gain(level, filter);
      osc.connect(g);
      oscillators.push(osc);
    }
    const roar = this.gain(0, bus);
    const roarFilter = this.filter(context, 'bandpass', 500, 0.5);
    roarFilter.connect(roar);
    const noise = this.loopNoise(context);
    noise.connect(roarFilter);
    const t = context.currentTime;
    const sources: AudioScheduledSourceNode[] = [...oscillators, noise];
    for (const s of sources) s.start(t);
    return { kind, out, roar, filter, roarFilter, oscillators, sources, joint: 0, last: t };
  }

  private stopEngine(fade: number): void {
    const voice = this.engine;
    const context = this.context;
    this.engine = null;
    if (!voice || !context) return;
    const t = context.currentTime;
    for (const g of [voice.out, voice.roar]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
    }
    for (const s of voice.sources) {
      try {
        s.stop(t + fade + 0.05);
      } catch {
        // Already stopped.
      }
    }
    const end = (): void => {
      voice.out.disconnect();
      voice.roar.disconnect();
    };
    voice.sources[0]!.onended = end;
  }

  /** Schedules the next crackle and pop of a nearby fire, sooner when it is louder. */
  private scheduleCrackle(): void {
    this.stopCrackle();
    if (!this.context || this.suspended || this.disposed || this.crackleLevel <= 0.01) return;
    const wait = 30 + Math.random() * (260 - 180 * this.crackleLevel);
    this.crackleTimer = setTimeout(() => {
      this.crackleTimer = null;
      const context = this.context;
      const bus = this.effectsBus;
      if (context && bus && this.volumes.effectsOn && this.crackleLevel > 0.01) {
        const t = context.currentTime + 0.005;
        const l = this.crackleLevel;
        if (Math.random() < 0.18) {
          // A louder pop of burning wood.
          this.noiseBurst(bus, t, 0.05, 0.22 * l, 'highpass', 2600, 1400);
          this.tone(bus, t, 0.07, 0.08 * l, 'triangle', 200, 90, 900);
        } else {
          this.noiseBurst(
            bus,
            t,
            0.02 + Math.random() * 0.03,
            0.1 * l,
            'bandpass',
            3500 + Math.random() * 2500,
            1800,
          );
        }
        // Under the crackles, the low roar of the flames.
        if (Math.random() < 0.12) this.noiseBurst(bus, t, 0.9, 0.12 * l, 'lowpass', 320, 180);
      }
      this.scheduleCrackle();
    }, wait);
  }

  private stopCrackle(): void {
    if (this.crackleTimer !== null) clearTimeout(this.crackleTimer);
    this.crackleTimer = null;
  }

  // --- The graph ----------------------------------------------------------------------------

  private resumeContext(): void {
    const context = this.context;
    // Safari also has 'interrupted' (a call, another app taking the audio).
    if (context && context.state !== 'running' && context.state !== 'closed')
      context.resume().catch(() => undefined);
  }

  private gain(value: number, destination: AudioNode): GainNode {
    const node = this.context!.createGain();
    node.gain.value = value;
    node.connect(destination);
    return node;
  }

  /** Moves a parameter smoothly to `value`, settling with time constant `fade` seconds. */
  private glide(param: AudioParam, value: number, t: number, fade: number): void {
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.setTargetAtTime(value, t, fade);
  }

  /** Two seconds of white noise, looped by the beds and sliced by the effects. */
  private createNoise(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 2);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private loopNoise(context: AudioContext): AudioBufferSourceNode {
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    return source;
  }

  private filter(
    context: AudioContext,
    type: BiquadFilterType,
    frequency: number,
    q: number,
  ): BiquadFilterNode {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }

  /** A slow oscillator wobbling `param` by ±`depth`. */
  private lfo(
    context: AudioContext,
    rate: number,
    depth: number,
    param: AudioParam,
  ): OscillatorNode {
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = rate;
    const amount = context.createGain();
    amount.gain.value = depth;
    osc.connect(amount);
    amount.connect(param);
    return osc;
  }

  private createBeds(context: AudioContext): void {
    const bus = this.ambientBus!;
    const bed = (): GainNode => this.gain(0, bus);

    // City hum: deep lowpassed noise with a faint mains-like drone.
    const humGain = bed();
    const humNoise = this.loopNoise(context);
    const humFilter = this.filter(context, 'lowpass', 160, 0.8);
    humNoise.connect(humFilter);
    humFilter.connect(humGain);
    const drone = context.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 55;
    const droneGain = this.gain(0.08, humGain);
    drone.connect(droneGain);

    // Traffic: band-passed noise whose centre drifts slowly, like cars passing.
    const trafficGain = bed();
    const trafficNoise = this.loopNoise(context);
    const trafficFilter = this.filter(context, 'bandpass', 420, 0.6);
    trafficNoise.connect(trafficFilter);
    trafficFilter.connect(trafficGain);
    const trafficSwell = this.lfo(context, 0.09, 180, trafficFilter.frequency);

    // Alarm: a soft triangle tone pulsing slowly, more a hint of urgency than a siren.
    const alarmGain = bed();
    const alarmTone = context.createOscillator();
    alarmTone.type = 'triangle';
    alarmTone.frequency.value = 587;
    const alarmFilter = this.filter(context, 'lowpass', 1400, 0.7);
    const pulse = this.gain(0.5, alarmFilter);
    alarmTone.connect(pulse);
    alarmFilter.connect(alarmGain);
    const alarmPulse = this.lfo(context, 1.1, 0.5, pulse.gain);
    const alarmWail = this.lfo(context, 0.55, 40, alarmTone.frequency);

    // Birds: chirps are scheduled one by one into this bed (see `scheduleBirds`).
    const birdsGain = bed();

    const t = context.currentTime;
    const started = [humNoise, drone, trafficNoise, trafficSwell, alarmTone, alarmPulse, alarmWail];
    for (const source of started) source.start(t);

    this.beds = {
      hum: { gain: humGain, sources: [humNoise, drone] },
      traffic: { gain: trafficGain, sources: [trafficNoise, trafficSwell] },
      alarm: { gain: alarmGain, sources: [alarmTone, alarmPulse, alarmWail] },
      birds: { gain: birdsGain, sources: [] },
    };
  }

  private applyAmbience(fade: number): void {
    const context = this.context;
    if (!context) return;
    const t = context.currentTime;
    for (const key of Object.keys(BED_PEAK) as (keyof AmbienceMix)[]) {
      const bed = this.beds[key];
      if (!bed) continue;
      const muted = !this.volumes.effectsOn && EFFECT_LIKE_BEDS.has(key);
      const level = muted ? 0 : Math.min(1, Math.max(0, this.mix[key] || 0));
      this.glide(bed.gain.gain, level * BED_PEAK[key], t, fade);
    }
  }

  // --- Birdsong -----------------------------------------------------------------------------

  /** Schedules the next birdsong phrase at a random interval, sooner when birds are louder. */
  private scheduleBirds(): void {
    this.stopBirds();
    if (!this.context || this.suspended || this.disposed) return;
    const level = Math.min(1, Math.max(0, this.mix.birds || 0));
    // Quiet beds still tick over so a rising mix brings the birds back promptly.
    const wait = level > 0.01 ? 600 + Math.random() * (3600 - 2200 * level) : 2000;
    this.birdTimer = setTimeout(() => {
      this.birdTimer = null;
      if ((this.mix.birds || 0) > 0.01 && this.volumes.effectsOn) this.chirp();
      this.scheduleBirds();
    }, wait);
  }

  private stopBirds(): void {
    if (this.birdTimer !== null) clearTimeout(this.birdTimer);
    this.birdTimer = null;
  }

  /** One phrase of two to five quick rising whistles, with a little random variety. */
  private chirp(): void {
    const context = this.context;
    const bed = this.beds.birds;
    if (!context || !bed) return;
    const notes = 2 + Math.floor(Math.random() * 4);
    const base = 2200 + Math.random() * 1600;
    const pan = context.createStereoPanner ? context.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(bed.gain);
    }
    const out: AudioNode = pan ?? bed.gain;
    let t = context.currentTime + 0.02;
    for (let i = 0; i < notes; i++) {
      const from = base * (0.9 + Math.random() * 0.2);
      const length = 0.05 + Math.random() * 0.07;
      this.tone(out, t, length, 0.5, 'sine', from, from * (1.2 + Math.random() * 0.4));
      t += length + 0.02 + Math.random() * 0.08;
    }
  }

  // --- Voices -------------------------------------------------------------------------------

  /** An enveloped gain stage that disconnects itself when its voice ends. */
  private envelope(destination: AudioNode, t: number, duration: number, peak: number): GainNode {
    const env = this.context!.createGain();
    const attack = Math.min(0.01, duration / 4);
    env.gain.setValueAtTime(SILENCE, t);
    env.gain.linearRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(SILENCE, t + duration);
    env.connect(destination);
    return env;
  }

  /** A pitched voice gliding from `from` to `to` Hz, optionally softened by a lowpass filter. */
  private tone(
    destination: AudioNode,
    t: number,
    duration: number,
    peak: number,
    type: OscillatorType,
    from: number,
    to: number,
    lowpass?: number,
  ): void {
    const context = this.context!;
    const env = this.envelope(destination, t, duration, peak);
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    let input: AudioNode = env;
    if (lowpass !== undefined) {
      const filter = this.filter(context, 'lowpass', lowpass, 0.7);
      filter.connect(env);
      input = filter;
    }
    osc.connect(input);
    osc.onended = () => env.disconnect();
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** A burst of filtered noise whose cutoff sweeps from `from` to `to` Hz. */
  private noiseBurst(
    destination: AudioNode,
    t: number,
    duration: number,
    peak: number,
    type: BiquadFilterType,
    from: number,
    to: number,
  ): void {
    const context = this.context!;
    const env = this.envelope(destination, t, duration, peak);
    const filter = this.filter(context, type, from, 0.8);
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    filter.connect(env);
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.connect(filter);
    source.onended = () => env.disconnect();
    source.start(t, Math.random());
    source.stop(t + duration + 0.05);
  }
}
