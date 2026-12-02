/**
 * The worker-side message handler, kept free of worker globals so the whole protocol is tested
 * headless in Vitest. `sim.worker.ts` only wires it to `postMessage` and a timer.
 */
import { toSeed } from '../sim/rng';
import { Simulation } from '../sim/simulation';
import { MONTHLY_SYSTEMS } from '../sim/systems/monthly';
import { loadWorld, saveWorld } from '../save/snapshot';
import { foundCity } from '../sim/city';
import { cityTotals } from '../sim/systems/buildings';
import { goalProgress, monthsLeft } from '../sim/systems/scenario';
import { TICKS_PER_MONTH } from '../sim/balance';
import { TickClock, type Speed } from '../sim/tick';
import { encodeFullWorld, encodeTileDiff } from './diff';
import { isToWorker, type Outgoing, type SimEvent, type SimStats } from './protocol';

export class SimHost {
  private sim: Simulation | null = null;
  private readonly clock: TickClock;

  constructor(initialSpeed: Speed = 'paused') {
    this.clock = new TickClock(initialSpeed);
  }

  get running(): boolean {
    return this.sim !== null && this.clock.running;
  }

  /** Real milliseconds between Ticks at the current speed. */
  get tickIntervalMs(): number {
    return this.clock.tickIntervalMs;
  }

  /** Read-only access for tests and benchmarks; the main thread never sees this. */
  get simulation(): Simulation | null {
    return this.sim;
  }

  private stats(sim: Simulation): SimStats {
    const city = sim.stats;
    return {
      tick: sim.world.tick,
      speed: this.clock.speed,
      canUndo: sim.canUndo,
      canRedo: sim.canRedo,
      population: city.population,
      jobs: city.jobs,
      commercialJobs: city.commercialJobs,
      industrialJobs: city.industrialJobs,
      demand: city.demand,
      power: city.utilities.power,
      water: city.utilities.water,
      funds: sim.world.funds,
      upkeep: city.upkeep,
      taxRate: sim.world.taxRate,
      projectedBudget: city.budget,
      lastBudget: sim.world.lastBudget,
      monthsInDebt: sim.world.monthsInDebt,
      bankrupt: sim.bankrupt,
      mode: sim.world.mode,
      options: { ...sim.world.options },
      disasters: sim.world.disasters.map(({ id, type, phase, x, y, ticksLeft }) => ({
        id,
        type,
        phase,
        x,
        y,
        ticksLeft,
      })),
      scenario: this.scenarioInfo(sim),
      advice: sim.advice,
    };
  }

  private scenarioInfo(sim: Simulation): SimStats['scenario'] {
    const state = sim.world.scenario;
    if (!state) return null;
    const month = Math.floor(sim.world.tick / TICKS_PER_MONTH);
    return {
      id: state.id,
      status: state.status,
      monthsLeft: monthsLeft(sim.world, month) ?? 0,
      goals: goalProgress(sim.world, cityTotals(sim.world)),
    };
  }

  private ready(sim: Simulation): Outgoing {
    const tiles = encodeFullWorld(sim.world);
    return {
      message: {
        type: 'ready',
        width: sim.world.width,
        height: sim.world.height,
        seed: sim.world.seed,
        tiles,
        stats: this.stats(sim),
      },
      transfer: [tiles],
    };
  }

  private diff(sim: Simulation, changed: readonly number[], events: SimEvent[] = []): Outgoing {
    const tiles = changed.length > 0 ? encodeTileDiff(sim.world, changed) : null;
    return {
      message: { type: 'diff', tiles, stats: this.stats(sim), events },
      transfer: tiles ? [tiles] : [],
    };
  }

  private rejected(reason: string): Outgoing[] {
    return [{ message: { type: 'rejected', reason }, transfer: [] }];
  }

  handle(raw: unknown): Outgoing[] {
    if (!isToWorker(raw)) return this.rejected('Malformed message');
    const message = raw;

    if (message.type === 'init') {
      const sim = new Simulation(
        foundCity({
          seed: toSeed(message.seed),
          size: message.size,
          ...(message.mode !== undefined && { mode: message.mode }),
          ...(message.options !== undefined && { options: message.options }),
          ...(message.scenario !== undefined && { scenario: message.scenario }),
          ...(message.planned !== undefined && { planned: message.planned }),
        }),
      );
      this.sim = sim;
      return [this.ready(sim)];
    }

    if (message.type === 'load') {
      let sim: Simulation;
      try {
        sim = new Simulation(loadWorld(message.save), MONTHLY_SYSTEMS, { fresh: false });
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'The save could not be read';
        return [{ message: { type: 'loadFailed', reason }, transfer: [] }];
      }
      this.sim = sim;
      this.clock.setSpeed('paused');
      return [this.ready(sim)];
    }

    const sim = this.sim;
    if (!sim) return this.rejected('Simulation not initialised');

    switch (message.type) {
      case 'command': {
        const patch = sim.execute(message.command);
        const events: SimEvent[] =
          message.id === undefined
            ? []
            : [
                {
                  type: 'commandResult',
                  id: message.id,
                  changed: patch.indices.length > 0 || patch.scalars !== undefined,
                },
              ];
        return [this.diff(sim, withUtilityChanges(sim, patch.indices), events)];
      }
      case 'undo':
        return [this.diff(sim, withUtilityChanges(sim, sim.undo()?.indices ?? []))];
      case 'redo':
        return [this.diff(sim, withUtilityChanges(sim, sim.redo()?.indices ?? []))];
      case 'setSpeed':
        // A bankrupt city stays stopped.
        this.clock.setSpeed(sim.bankrupt ? 'paused' : message.speed);
        return [this.diff(sim, [])];
      case 'requestSnapshot':
        return [
          {
            message: { type: 'snapshot', id: message.id, save: saveWorld(sim.world) },
            transfer: [],
          },
        ];
      case 'advance':
        return this.runTicks(sim, message.ticks);
    }
  }

  /** Runs `count` Ticks now, coalesced into one diff (stops early if the city goes bankrupt). */
  private runTicks(sim: Simulation, count: number): Outgoing[] {
    const changed = new Set<number>();
    const events: SimEvent[] = [];
    for (let i = 0; i < count; i++) {
      const result = sim.tick();
      for (const index of result.changed) changed.add(index);
      if (result.monthEnded) events.push({ type: 'monthEnded', tick: result.tick });
      for (const notification of result.notifications)
        events.push({ type: 'notification', notification });
      if (result.wentBankrupt) {
        events.push({ type: 'bankrupt', tick: result.tick });
        this.clock.setSpeed('paused');
        break;
      }
    }
    return [this.diff(sim, [...changed], events)];
  }

  /** Advances real time and runs any Ticks that are due, coalesced into one diff. */
  advance(elapsedMs: number): Outgoing[] {
    const sim = this.sim;
    if (!sim) return [];
    const due = this.clock.advance(elapsedMs);
    if (due === 0) return [];
    return this.runTicks(sim, due);
  }
}

/** A Patch's tiles plus the tiles whose power or water service it changed elsewhere. */
function withUtilityChanges(sim: Simulation, indices: readonly number[]): number[] {
  return [...new Set([...indices, ...sim.utilityChanges])];
}
