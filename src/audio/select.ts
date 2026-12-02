/**
 * Which sound to make, and how loud (PRD §7). Pure and deterministic, with no Web Audio, so the
 * choices are unit-tested; `engine.ts` turns them into sound.
 */
import type { Command } from '../sim/commands';
import type { Notification } from '../sim/systems/notifications';
import type { DisasterId } from '../sim/world';

/** A short synthesised sound effect. */
export type SoundEffect =
  'build' | 'zone' | 'bulldoze' | 'notify' | 'warning' | 'disaster' | 'click' | 'error';

/** Every sound effect, for tests and previews. */
export const SOUND_EFFECTS: readonly SoundEffect[] = [
  'build',
  'zone',
  'bulldoze',
  'notify',
  'warning',
  'disaster',
  'click',
  'error',
];

/** The sound a Command makes when the player issues it, or null for a silent one. */
export function effectForCommand(command: Command): SoundEffect | null {
  switch (command.type) {
    case 'placeRoad':
    case 'placeRail':
    case 'placeMotorway':
    case 'placeJunction':
    case 'placePowerLine':
    case 'placeWaterPipe':
    case 'placePowerCable':
    case 'placeRoadTunnel':
    case 'placeRailTunnel':
    case 'placeTunnelPortal':
    case 'placeTrafficControl':
    case 'placeBuilding':
    case 'placeFloodWall':
    case 'repairPlant':
      return 'build';
    case 'paintZone':
      return 'zone';
    case 'bulldoze':
    case 'terraform':
      return 'bulldoze';
    case 'startDisaster':
      return 'disaster';
    case 'setTaxRate':
    case 'setOptions':
      return 'click';
    default: {
      const unknown: never = command;
      void unknown;
      return null;
    }
  }
}

/**
 * The sound a Notification makes when it is raised: a disaster striking (`disaster:<id>:impact`)
 * gets the disaster sting, other dangers a warning, and everything else a gentle chime.
 */
export function effectForNotification(n: Pick<Notification, 'severity' | 'key'>): SoundEffect {
  if (n.key.startsWith('disaster:') && n.key.endsWith(':impact')) return 'disaster';
  if (n.severity === 'danger') return 'warning';
  return 'notify';
}

/** How loud each continuous ambient bed plays, each from 0 (silent) to 1 (full). */
export interface AmbienceMix {
  /** Birdsong chirps: the sound of a village. */
  readonly birds: number;
  /** A low, filtered-noise city hum. */
  readonly hum: number;
  /** A swelling traffic rumble. */
  readonly traffic: number;
  /** A soft alarm pulse while a disaster strikes. */
  readonly alarm: number;
}

/** A silent mix, for a menu or an empty map before anything is built. */
export const SILENT_AMBIENCE: AmbienceMix = { birds: 0, hum: 0, traffic: 0, alarm: 0 };

/**
 * Population thresholds for the ambient beds. Birdsong is at full strength up to a village
 * (`birdsFull`) and thins to `birdsFloor` by a large town (`birdsFaded`), but never vanishes, so
 * parks still sound alive. The hum starts with a small town (`humStart`) and reaches full
 * strength at a city (`humFull`); traffic lags it, starting a little later (`trafficStart`) and
 * peaking at a metropolis (`trafficFull`).
 */
export const AMBIENCE_THRESHOLDS = {
  birdsFull: 500,
  birdsFaded: 25_000,
  birdsFloor: 0.15,
  humStart: 1_000,
  humFull: 50_000,
  trafficStart: 2_000,
  trafficFull: 100_000,
  /** How far birdsong is ducked while a disaster strikes. */
  birdsDuringImpact: 0.4,
} as const;

/** 0 below `from`, 1 above `to`, and a straight line between. */
function ramp(value: number, from: number, to: number): number {
  if (!(value > from)) return 0;
  if (value >= to) return 1;
  return (value - from) / (to - from);
}

/**
 * The ambient mix for a city of this population with these disasters under way. Birdsong
 * dominates small towns, a hum and traffic grow with the city (see `AMBIENCE_THRESHOLDS`), and a
 * soft alarm bed plays while any disaster is in its impact phase.
 */
export function ambienceFor(
  population: number,
  disasters: readonly { readonly type: DisasterId; readonly phase: string }[],
): AmbienceMix {
  const t = AMBIENCE_THRESHOLDS;
  const striking = disasters.some((d) => d.phase === 'impact');
  const birds =
    (1 - (1 - t.birdsFloor) * ramp(population, t.birdsFull, t.birdsFaded)) *
    (striking ? t.birdsDuringImpact : 1);
  return {
    birds,
    hum: ramp(population, t.humStart, t.humFull),
    traffic: ramp(population, t.trafficStart, t.trafficFull),
    alarm: striking ? 1 : 0,
  };
}

/** The player's volume sliders, each from 0 (silent) to 1 (full). */
export interface Volumes {
  readonly master: number;
  readonly ambient: number;
  readonly effects: number;
  /** Sound effects on or off (Settings); off, none play, whatever the effects slider says. */
  readonly effectsOn: boolean;
}

/** A volume slider that scales one kind of sound (the master slider scales both). */
export type VolumeChannel = 'ambient' | 'effects';

/** The volumes a new player starts with. */
export const DEFAULT_VOLUMES: Volumes = {
  master: 0.7,
  ambient: 0.5,
  effects: 0.8,
  effectsOn: true,
};

function clampLevel(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/**
 * Volumes clamped to 0 to 1, with any missing or non-numeric slider taken from
 * `DEFAULT_VOLUMES`, so stored or hand-edited settings can never break the mixer.
 */
export function clampVolumes(volumes: Partial<Record<keyof Volumes, unknown>>): Volumes {
  return {
    master: clampLevel(volumes.master, DEFAULT_VOLUMES.master),
    ambient: clampLevel(volumes.ambient, DEFAULT_VOLUMES.ambient),
    effects: clampLevel(volumes.effects, DEFAULT_VOLUMES.effects),
    effectsOn:
      typeof volumes.effectsOn === 'boolean' ? volumes.effectsOn : DEFAULT_VOLUMES.effectsOn,
  };
}

/** The level the effects bus plays at: its slider, or silence when effects are switched off. */
export function effectsLevel(volumes: Volumes): number {
  const clamped = clampVolumes(volumes);
  return clamped.effectsOn ? clamped.effects : 0;
}

/**
 * The gain one channel plays at: the master volume times the channel's own (nothing for the
 * effects when they are switched off).
 */
export function gainFor(volumes: Volumes, channel: VolumeChannel): number {
  const clamped = clampVolumes(volumes);
  return clamped.master * (channel === 'effects' ? effectsLevel(clamped) : clamped.ambient);
}
