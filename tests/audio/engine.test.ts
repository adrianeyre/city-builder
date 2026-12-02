/**
 * The audio engine stays silent until unlocked, then builds exactly one context (PRD §7). The
 * `AudioContext` is a minimal fake whose nodes are stubs, so no real audio is ever made.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine, type AudioContextConstructor } from '../../src/audio/engine';
import { SIREN_TONES } from '../../src/explore/beacons';
import { ambienceFor, SOUND_EFFECTS } from '../../src/audio/select';

function fakeParam(value = 0) {
  return {
    value,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

function fakeNode() {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as (() => void) | null,
    gain: fakeParam(1),
    frequency: fakeParam(440),
    Q: fakeParam(1),
    pan: fakeParam(0),
    type: '',
    buffer: null as unknown,
    loop: false,
  };
}

class FakeContext {
  static instances: FakeContext[] = [];
  currentTime = 0;
  sampleRate = 8000;
  state: 'running' | 'suspended' | 'closed' = 'suspended';
  destination = fakeNode();
  nodes: ReturnType<typeof fakeNode>[] = [];

  constructor() {
    FakeContext.instances.push(this);
  }

  private node() {
    const node = fakeNode();
    this.nodes.push(node);
    return node;
  }

  createGain = () => this.node();
  createOscillator = () => this.node();
  createBiquadFilter = () => this.node();
  createBufferSource = () => this.node();
  createStereoPanner = () => this.node();
  createBuffer = (_channels: number, length: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  };
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
}

const Fake = FakeContext as unknown as AudioContextConstructor;

beforeEach(() => {
  FakeContext.instances = [];
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AudioEngine', () => {
  it('does nothing before unlock()', () => {
    const engine = new AudioEngine({ AudioContext: Fake });
    for (const effect of SOUND_EFFECTS) engine.play(effect);
    engine.setAmbience(ambienceFor(20_000, [{ type: 'fire', phase: 'impact' }]));
    engine.setVolumes({ master: 1, ambient: 1, effects: 1, effectsOn: true });
    engine.resume();
    engine.suspend();
    engine.resume();
    vi.advanceTimersByTime(10_000);
    expect(engine.unlocked).toBe(false);
    expect(FakeContext.instances).toHaveLength(0);
    engine.dispose();
    expect(FakeContext.instances).toHaveLength(0);
  });

  it('creates exactly one context on unlock(), however often it is called', () => {
    const engine = new AudioEngine({ AudioContext: Fake });
    engine.unlock();
    engine.unlock();
    engine.unlock();
    expect(engine.unlocked).toBe(true);
    expect(FakeContext.instances).toHaveLength(1);
    expect(FakeContext.instances[0]!.resume).toHaveBeenCalled();
    engine.dispose();
  });

  it('wakes a context the browser suspended (or Safari interrupted) on the next interaction', () => {
    const engine = new AudioEngine({ AudioContext: Fake });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    for (const state of ['suspended', 'interrupted'] as const) {
      context.resume.mockClear();
      (context as unknown as { state: string }).state = state;
      engine.unlock();
      expect(context.resume).toHaveBeenCalledTimes(1);
    }
    context.resume.mockClear();
    engine.unlock();
    expect(context.resume).not.toHaveBeenCalled();
    engine.dispose();
  });

  it('plays no effects while sound effects are switched off', () => {
    const engine = new AudioEngine({
      AudioContext: Fake,
      volumes: { master: 1, ambient: 1, effects: 1, effectsOn: false },
    });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const before = context.nodes.length;
    for (const effect of SOUND_EFFECTS) {
      context.currentTime += 1;
      engine.play(effect);
    }
    expect(context.nodes.length).toBe(before);
    engine.setVolumes({ master: 1, ambient: 1, effects: 1, effectsOn: true });
    context.currentTime += 1;
    engine.play('build');
    expect(context.nodes.length).toBeGreaterThan(before);
    engine.dispose();
  });

  it('sings no birdsong while sound effects are switched off, and sings again when on', () => {
    const engine = new AudioEngine({
      AudioContext: Fake,
      volumes: { master: 1, ambient: 1, effects: 1, effectsOn: false },
    });
    // A village: full birdsong.
    engine.setAmbience({ birds: 1, hum: 0, traffic: 0, alarm: 0 });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const before = context.nodes.length;
    vi.advanceTimersByTime(30_000);
    expect(context.nodes.length).toBe(before);
    engine.setVolumes({ master: 1, ambient: 1, effects: 1, effectsOn: true });
    vi.advanceTimersByTime(30_000);
    expect(context.nodes.length).toBeGreaterThan(before);
    engine.dispose();
  });

  it('plays every effect and runs the ambience on the fake context without errors', () => {
    const engine = new AudioEngine({ AudioContext: Fake });
    engine.setAmbience(ambienceFor(0, []));
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const before = context.nodes.length;
    for (const effect of SOUND_EFFECTS) {
      context.currentTime += 1;
      engine.play(effect);
    }
    expect(context.nodes.length).toBeGreaterThan(before);
    engine.setAmbience(ambienceFor(60_000, [{ type: 'flood', phase: 'impact' }]));
    engine.setVolumes({ master: 0.1, ambient: 0.2, effects: 0.3, effectsOn: true });
    const nodesBeforeBirds = context.nodes.length;
    vi.advanceTimersByTime(30_000);
    expect(context.nodes.length).toBeGreaterThan(nodesBeforeBirds);
    engine.dispose();
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('suspends and resumes the context, and stays silent once disposed', () => {
    const engine = new AudioEngine({ AudioContext: Fake });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    engine.suspend();
    expect(context.suspend).toHaveBeenCalledTimes(1);
    engine.resume();
    expect(context.resume).toHaveBeenCalled();
    engine.dispose();
    const nodes = context.nodes.length;
    engine.play('build');
    engine.unlock();
    expect(context.nodes.length).toBe(nodes);
    expect(FakeContext.instances).toHaveLength(1);
  });

  it('stays silent when Web Audio is unavailable', () => {
    const Broken = class {
      constructor() {
        throw new Error('No Web Audio');
      }
    } as unknown as AudioContextConstructor;
    const engine = new AudioEngine({ AudioContext: Broken });
    engine.unlock();
    engine.play('click');
    expect(engine.unlocked).toBe(false);
  });
});

describe('AudioEngine in Explore (#116)', () => {
  const on = { master: 1, ambient: 1, effects: 1, effectsOn: true };

  it('plays a footstep for every surface, and none with effects off or before unlock', () => {
    const silent = new AudioEngine({ AudioContext: Fake, volumes: on });
    silent.footstep('road', 1);
    expect(FakeContext.instances).toHaveLength(0);

    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    for (const surface of ['road', 'grass', 'water', 'hard'] as const) {
      const before = context.nodes.length;
      engine.footstep(surface, 0.8);
      expect(context.nodes.length, surface).toBeGreaterThan(before);
    }
    engine.setVolumes({ ...on, effectsOn: false });
    const before = context.nodes.length;
    engine.footstep('grass', 1);
    expect(context.nodes.length).toBe(before);
    engine.dispose();
  });

  it('runs one engine voice that follows the revs, and stops it on null or when Explore closes', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const note = (rpm: number) => ({ kind: 'car' as const, rpm, load: 1, speed: 10 });
    engine.setEngine(note(0.2));
    expect(engine.engineRunning).toBe(true);
    const made = context.nodes.length;
    engine.setEngine(note(0.8));
    // The same voice, retuned: no new oscillators every frame.
    expect(context.nodes.length).toBe(made);
    engine.setEngine(null);
    expect(engine.engineRunning).toBe(false);
    engine.setEngine(note(0.5));
    expect(engine.engineRunning).toBe(true);
    engine.stopExplore();
    expect(engine.engineRunning).toBe(false);
    engine.dispose();
  });

  it('clacks over rail joints as a train rolls', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const train = { kind: 'train' as const, rpm: 0.5, load: 1, speed: 20 };
    engine.setEngine(train);
    const before = context.nodes.length;
    for (let k = 0; k < 20; k++) {
      context.currentTime += 0.1;
      engine.setEngine(train);
    }
    // 20 m/s for 2 s passes two rail joints, each two bogies' clacks.
    expect(context.nodes.length).toBeGreaterThan(before);
    engine.dispose();
  });

  it('sounds the horn while it is held, one voice, retuned for another vehicle', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    engine.setHorn('car');
    expect(engine.hornSounding).toBe(true);
    const made = context.nodes.length;
    // Held over many frames: the same voice, no new nodes.
    for (let k = 0; k < 10; k++) engine.setHorn('car');
    expect(context.nodes.length).toBe(made);
    engine.setHorn('bus');
    expect(engine.hornSounding).toBe(true);
    expect(context.nodes.length).toBeGreaterThan(made);
    engine.setHorn(null);
    expect(engine.hornSounding).toBe(false);
    engine.setHorn('train');
    engine.stopExplore();
    expect(engine.hornSounding).toBe(false);
    engine.dispose();
  });

  it('beeps for a moment even when the horn is only tapped', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    const before = context.nodes.length;
    engine.setHorn('car');
    const made = context.nodes.slice(before);
    engine.setHorn(null);
    const stops = made.flatMap((n) => n.stop.mock.calls.map((c) => c[0] as number));
    expect(stops.length).toBeGreaterThan(0);
    // Released at once (currentTime 0), it still sounds for about a fifth of a second.
    for (const t of stops) expect(t).toBeGreaterThanOrEqual(0.18);
    engine.dispose();
  });

  it('sounds the siren in each tone while it is on, and stops it when Explore closes', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    engine.setSiren('wail');
    expect(engine.sirenSounding).toBe(true);
    expect(engine.sirenTone).toBe('wail');
    const made = context.nodes.length;
    for (let k = 0; k < 10; k++) engine.setSiren('wail');
    expect(context.nodes.length).toBe(made);
    // Each tone takes over from the last; the rumbler adds its deep tone.
    for (const tone of SIREN_TONES.slice(1)) {
      const before = context.nodes.length;
      engine.setSiren(tone);
      expect(engine.sirenTone).toBe(tone);
      expect(context.nodes.length).toBeGreaterThan(before);
    }
    engine.setSiren(null);
    expect(engine.sirenSounding).toBe(false);
    engine.setSiren('yelp');
    engine.stopExplore();
    expect(engine.sirenSounding).toBe(false);
    engine.dispose();
  });

  it('keeps the horn and siren silent with sound effects off, and before unlock', () => {
    const silent = new AudioEngine({ AudioContext: Fake, volumes: on });
    silent.setHorn('car');
    silent.setSiren('wail');
    expect(silent.hornSounding).toBe(false);
    expect(silent.sirenSounding).toBe(false);
    silent.unlock();
    silent.setHorn('car');
    silent.setSiren('wail');
    silent.setVolumes({ ...on, effectsOn: false });
    silent.setHorn('car');
    silent.setSiren('wail');
    expect(silent.hornSounding).toBe(false);
    expect(silent.sirenSounding).toBe(false);
    silent.dispose();
  });

  it('crackles near a fire until Explore closes', () => {
    const engine = new AudioEngine({ AudioContext: Fake, volumes: on });
    engine.unlock();
    const context = FakeContext.instances[0]!;
    engine.setCrackle(1);
    const before = context.nodes.length;
    vi.advanceTimersByTime(2000);
    expect(context.nodes.length).toBeGreaterThan(before);
    engine.stopExplore();
    const after = context.nodes.length;
    vi.advanceTimersByTime(5000);
    expect(context.nodes.length).toBe(after);
    engine.dispose();
  });
});
