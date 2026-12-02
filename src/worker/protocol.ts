/**
 * The typed message protocol shared by the simulation worker and the main thread (PRD §6.3).
 * Commands go in; compact diffs (transferable `ArrayBuffer`s) and stats come out. There is no
 * `SharedArrayBuffer` (ADR-0003): the main thread never reads worker state directly.
 */
import type { MapSize } from '../sim/balance';
import { scenarioById } from '../data/scenarios';
import type { Advice } from '../sim/systems/advisors';
import type { GoalProgress } from '../sim/systems/scenario';
import { isCommand, type Command } from '../sim/commands';
import type { Seed } from '../sim/rng';
import { isSpeed, type Speed } from '../sim/tick';
import { isMapSize } from '../sim/systems/terrain';
import type { Notification } from '../sim/systems/notifications';
import type { NetworkStats } from '../sim/systems/utilities';
import {
  isGameMode,
  type Budget,
  type CityOptions,
  type Demand,
  type DisasterId,
  type DisasterPhase,
  type GameMode,
  type ScenarioStatus,
} from '../sim/world';
import type { SaveFile } from '../save/snapshot';

/** Main thread to worker. */
export type ToWorker =
  | {
      readonly type: 'init';
      readonly seed: Seed;
      readonly size: MapSize;
      readonly mode?: GameMode;
      readonly options?: CityOptions;
      /** A Scenario id: its own seed, size and funds are used instead. */
      readonly scenario?: string;
      /** "Create City": lay a Planned city out on the map (ignored for a Scenario). */
      readonly planned?: boolean;
    }
  /** Runs this many Ticks at once, whatever the speed (the reference city scene). */
  | { readonly type: 'advance'; readonly ticks: number }
  /**
   * Applies a Command. With an `id`, the diff that answers it carries a `commandResult` event
   * saying whether it changed anything.
   */
  | { readonly type: 'command'; readonly command: Command; readonly id?: number }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'setSpeed'; readonly speed: Speed }
  /** Asks for a snapshot of the whole world, answered with `snapshot` and the same id. */
  | { readonly type: 'requestSnapshot'; readonly id: number }
  /** Replaces the running city with a saved one; answered with `ready`, or `loadFailed`. */
  | { readonly type: 'load'; readonly save: SaveFile };

/** Simulation-wide numbers the UI shows. Sent with every diff. */
export interface SimStats {
  readonly tick: number;
  readonly speed: Speed;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Residents of every residential Building (as of the last Tick). */
  readonly population: number;
  /** Jobs in every commercial and industrial Building (as of the last Tick). */
  readonly jobs: number;
  readonly commercialJobs: number;
  readonly industrialJobs: number;
  /** Smoothed Demand per zone type, in `[-DEMAND.max, DEMAND.max]`. */
  readonly demand: Readonly<Demand>;
  readonly power: NetworkStats;
  readonly water: NetworkStats;
  /** City funds after the last Month's budget. */
  readonly funds: number;
  /** Every expense charged at the next Month boundary. */
  readonly upkeep: number;
  /** The tax rate, in percent. */
  readonly taxRate: number;
  /** What the next Month boundary will settle, at today's rates and map. */
  readonly projectedBudget: Budget;
  /** What the last Month boundary settled. */
  readonly lastBudget: Budget;
  /** Month boundaries in a row with negative funds (the bankruptcy warning stage). */
  readonly monthsInDebt: number;
  readonly bankrupt: boolean;
  readonly mode: GameMode;
  readonly options: CityOptions;
  /** Disasters under way, for the HUD and the renderer (the chaos monster's position). */
  readonly disasters: readonly DisasterInfo[];
  /** The Scenario being played, if any, and progress towards its goals. */
  readonly scenario: ScenarioInfo | null;
  /** The advisors' advice, most severe first. */
  readonly advice: readonly Advice[];
}

export interface DisasterInfo {
  readonly id: number;
  readonly type: DisasterId;
  readonly phase: DisasterPhase;
  readonly x: number;
  readonly y: number;
  readonly ticksLeft: number;
}

export interface ScenarioInfo {
  readonly id: string;
  readonly status: ScenarioStatus;
  /** Months left to meet the goals. */
  readonly monthsLeft: number;
  readonly goals: readonly GoalProgress[];
}

export type SimEvent =
  | { readonly type: 'monthEnded'; readonly tick: number }
  | { readonly type: 'notification'; readonly notification: Notification }
  | { readonly type: 'bankrupt'; readonly tick: number }
  /** Whether the Command sent with this id changed anything (a refused one changes nothing). */
  | { readonly type: 'commandResult'; readonly id: number; readonly changed: boolean };

/** Worker to main thread. Every `tiles` buffer is transferred, not copied. */
export type FromWorker =
  | {
      readonly type: 'ready';
      readonly width: number;
      readonly height: number;
      readonly seed: Seed;
      /** Every tile of the new world, encoded with `encodeTileDiff`. */
      readonly tiles: ArrayBuffer;
      readonly stats: SimStats;
    }
  | {
      readonly type: 'diff';
      /** Changed tiles, or null when only stats changed. */
      readonly tiles: ArrayBuffer | null;
      readonly stats: SimStats;
      readonly events: readonly SimEvent[];
    }
  | { readonly type: 'snapshot'; readonly id: number; readonly save: SaveFile }
  | { readonly type: 'loadFailed'; readonly reason: string }
  | { readonly type: 'rejected'; readonly reason: string };

/** A message plus the buffers to transfer with it. */
export interface Outgoing {
  readonly message: FromWorker;
  readonly transfer: ArrayBuffer[];
}

/** Most Ticks one `advance` message may run (ten years). */
export const MAX_ADVANCE_TICKS = 3600;

function isOptions(value: unknown): value is CityOptions {
  if (typeof value !== 'object' || value === null) return false;
  const options = value as Record<string, unknown>;
  return typeof options['disasters'] === 'boolean' && typeof options['monster'] === 'boolean';
}

/** Runtime validation for messages arriving at the worker. */
export function isToWorker(value: unknown): value is ToWorker {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Record<string, unknown>;
  switch (message['type']) {
    case 'init':
      return (
        Number.isSafeInteger(message['seed']) &&
        typeof message['size'] === 'number' &&
        isMapSize(message['size']) &&
        (message['mode'] === undefined || isGameMode(message['mode'])) &&
        (message['options'] === undefined || isOptions(message['options'])) &&
        (message['scenario'] === undefined ||
          (typeof message['scenario'] === 'string' &&
            scenarioById(message['scenario']) !== null)) &&
        (message['planned'] === undefined || typeof message['planned'] === 'boolean')
      );
    case 'advance':
      return (
        Number.isSafeInteger(message['ticks']) &&
        (message['ticks'] as number) > 0 &&
        (message['ticks'] as number) <= MAX_ADVANCE_TICKS
      );
    case 'command':
      return (
        isCommand(message['command']) &&
        (message['id'] === undefined || Number.isSafeInteger(message['id']))
      );
    case 'undo':
    case 'redo':
      return true;
    case 'setSpeed':
      return isSpeed(message['speed']);
    case 'requestSnapshot':
      return Number.isSafeInteger(message['id']);
    case 'load':
      // The save itself is validated in full when the worker loads it.
      return typeof message['save'] === 'object' && message['save'] !== null;
    default:
      return false;
  }
}
