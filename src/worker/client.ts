/**
 * Main-thread side of the worker boundary: posts typed Commands and turns worker replies into
 * events. Everything the renderer and UI know about the simulation arrives through here.
 */
import type { MapSize } from '../sim/balance';
import type { Command } from '../sim/commands';
import type { Seed } from '../sim/rng';
import type { Speed } from '../sim/tick';
import type { SaveFile } from '../save/snapshot';
import type { CityOptions, GameMode } from '../sim/world';
import type { FromWorker, SimEvent, SimStats, ToWorker } from './protocol';

export interface SimClientHandlers {
  ready(info: {
    width: number;
    height: number;
    seed: Seed;
    tiles: ArrayBuffer;
    stats: SimStats;
  }): void;
  diff(tiles: ArrayBuffer | null, stats: SimStats, events: readonly SimEvent[]): void;
  /** A snapshot asked for with `requestSnapshot`. */
  snapshot?(id: number, save: SaveFile): void;
  /** A save sent with `load` could not be loaded; the running city is unchanged. */
  loadFailed?(reason: string): void;
  rejected?(reason: string): void;
}

/** Anything that behaves like a Worker; lets tests swap in an in-process fake. */
export interface WorkerLike {
  postMessage(message: ToWorker): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<FromWorker>) => void): void;
  terminate(): void;
}

export function createSimWorker(): WorkerLike {
  return new Worker(new URL('./sim.worker.ts', import.meta.url), {
    type: 'module',
    name: 'simulation',
  }) as unknown as WorkerLike;
}

export class SimClient {
  private readonly worker: WorkerLike;

  constructor(handlers: SimClientHandlers, worker: WorkerLike = createSimWorker()) {
    this.worker = worker;
    worker.addEventListener('message', ({ data }) => {
      switch (data.type) {
        case 'ready':
          handlers.ready(data);
          break;
        case 'diff':
          handlers.diff(data.tiles, data.stats, data.events);
          break;
        case 'snapshot':
          handlers.snapshot?.(data.id, data.save);
          break;
        case 'loadFailed':
          handlers.loadFailed?.(data.reason);
          break;
        case 'rejected':
          handlers.rejected?.(data.reason);
          break;
      }
    });
  }

  private post(message: ToWorker): void {
    this.worker.postMessage(message);
  }

  init(
    seed: Seed,
    size: MapSize,
    setup: { mode?: GameMode; options?: CityOptions; scenario?: string; planned?: boolean } = {},
  ): void {
    this.post({ type: 'init', seed, size, ...setup });
  }

  /** Runs this many Ticks at once (the reference city scene). */
  advance(ticks: number): void {
    this.post({ type: 'advance', ticks });
  }

  /** Applies a Command; with an `id`, a `commandResult` event says whether it changed anything. */
  execute(command: Command, id?: number): void {
    this.post({ type: 'command', command, ...(id !== undefined && { id }) });
  }

  undo(): void {
    this.post({ type: 'undo' });
  }

  redo(): void {
    this.post({ type: 'redo' });
  }

  setSpeed(speed: Speed): void {
    this.post({ type: 'setSpeed', speed });
  }

  requestSnapshot(id: number): void {
    this.post({ type: 'requestSnapshot', id });
  }

  load(save: SaveFile): void {
    this.post({ type: 'load', save });
  }

  dispose(): void {
    this.worker.terminate();
  }
}
