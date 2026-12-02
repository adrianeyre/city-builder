/**
 * The simulation facade: a World plus its Undo history and Month hooks. Pure and headless: it has
 * no DOM, timers or rendering, so it runs the same in the Web Worker, in Vitest and in benchmarks.
 */
import { TICKS_PER_MONTH } from './balance';
import { applyCommand, isBankrupt, type Command, type Patch } from './commands';
import { UndoHistory } from './history';
import { cityTotals, type CityTotals } from './systems/buildings';
import { adviseCity, type Advice } from './systems/advisors';
import { updateDemand } from './systems/demand';
import { updateDisasters, warningEvent, type DisasterEvent } from './systems/disasters';
import { updateLayers } from './systems/layers';
import { updateServices } from './systems/services';
import { emptyGrowthReport, MONTHLY_SYSTEMS, type MonthlySystem } from './systems/monthly';
import { findConditions, Notifier, type Notification } from './systems/notifications';
import { updateUtilities, type UtilityStats } from './systems/utilities';
import { calendarDate, isMonthBoundary } from './tick';
import { inBounds, tileIndex, type Demand, type World } from './world';

function tileOf(world: World, x: number, y: number): number {
  return inBounds(world, x, y) ? tileIndex(world, x, y) : -1;
}

export interface TickResult {
  /** The tick count after this Tick. */
  readonly tick: number;
  /** True when this Tick crossed a Month boundary and the monthly systems ran. */
  readonly monthEnded: boolean;
  /** Tiles changed by systems during this Tick (growth, decay and utility service). */
  readonly changed: readonly number[];
  /** Notifications raised at this Tick's Month boundary (empty on other Ticks). */
  readonly notifications: readonly Notification[];
  /** True on the Tick the city went bankrupt. */
  readonly wentBankrupt: boolean;
}

export interface SimulationOptions {
  /**
   * True (the default) for a new city: Coverage and the Layers are computed from the map at once.
   * False for a city loaded from a save, whose Layers are already exactly as they were saved, so
   * it carries on exactly as it would have without the save and load.
   */
  readonly fresh?: boolean;
}

/** City-wide figures, recomputed from the map every Tick. */
export interface CityStats extends CityTotals {
  readonly demand: Demand;
  readonly utilities: UtilityStats;
  /** City funds after the last Month's budget. */
  readonly funds: number;
}

export type { Notification };

export class Simulation {
  readonly world: World;
  private readonly history = new UndoHistory();
  private readonly monthlySystems: MonthlySystem[];
  private latest: CityStats;
  private latestAdvice: Advice[];
  private readonly notifier = new Notifier();
  /** Disasters with an id up to this one have had their warning announced. */
  private announcedDisaster: number;

  constructor(
    world: World,
    monthlySystems: readonly MonthlySystem[] = MONTHLY_SYSTEMS,
    options: SimulationOptions = {},
  ) {
    this.world = world;
    this.announcedDisaster = world.nextDisasterId - 1;
    this.monthlySystems = [...monthlySystems];
    const utilities = updateUtilities(this.world);
    if (options.fresh !== false) {
      updateServices(this.world);
      updateLayers(this.world);
    }
    const totals = cityTotals(this.world);
    this.latest = this.measure(totals, utilities);
    this.latestAdvice = adviseCity(this.world, totals, utilities);
    this.notifier.prime(world, findConditions(world, totals, utilities, emptyGrowthReport()));
  }

  /** The advisors' advice, as of the last Month boundary (or the start), most severe first. */
  get advice(): readonly Advice[] {
    return this.latestAdvice;
  }

  /** True once the city has gone bankrupt; it accepts no more Commands and should stop. */
  get bankrupt(): boolean {
    return isBankrupt(this.world);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  /** City-wide figures as of the last Tick. */
  get stats(): CityStats {
    return this.latest;
  }

  /** Registers an extra hook that fires at every Month boundary. */
  onMonth(system: MonthlySystem): void {
    this.monthlySystems.push(system);
  }

  /** Applies a player Command and records it in the Undo history. */
  execute(command: Command): Patch {
    const patch = applyCommand(this.world, command);
    this.history.record(command, patch);
    this.refresh();
    return patch;
  }

  undo(): Patch | null {
    const patch = this.history.undo(this.world);
    this.refresh();
    return patch;
  }

  redo(): Patch | null {
    const patch = this.history.redo(this.world);
    this.refresh();
    return patch;
  }

  /**
   * Recounts the city figures after a Command, undo or redo, so the funds, the projected budget and
   * power and water service are current even while paused: a new water pump or power plant counts
   * at once, not only from the next Tick. The utility Layers are derived state (every Tick
   * recomputes them from scratch), so refreshing them here never changes what a Tick computes.
   */
  private refresh(): void {
    const changed = new Set<number>();
    const utilities = updateUtilities(this.world, changed);
    this.utilityChanges = [...changed];
    this.latest = this.measure(cityTotals(this.world), utilities);
  }

  /**
   * Tiles whose `powered` or `watered` Layer the last Command, undo or redo changed, beyond the
   * tiles in its Patch. The worker sends them to the main thread with the Patch.
   */
  utilityChanges: readonly number[] = [];

  private measure(totals: CityTotals, utilities: UtilityStats): CityStats {
    return { ...totals, demand: { ...this.world.demand }, utilities, funds: this.world.funds };
  }

  /**
   * Advances one Tick (one in-game day). Every Tick commits and clears the Undo history, then
   * refreshes the utility networks. At a Month boundary the monthly systems (budget, growth and
   * decay) run, the networks are refreshed again so new Buildings are served at once, and Service
   * building Coverage and the Layers are recomputed. Demand is updated every Tick from the
   * Buildings on the map.
   */
  tick(): TickResult {
    const wasBankrupt = this.bankrupt;
    this.world.tick += 1;
    this.history.commit();
    const changed = new Set<number>();
    // Disasters: announce any started since the last Tick (by the scheduler or the menu), then run
    // a day of each one. They change tiles before the networks are refreshed.
    const disasterEvents: DisasterEvent[] = [];
    for (const d of this.world.disasters)
      if (d.id > this.announcedDisaster) disasterEvents.push(warningEvent(this.world, d));
    this.announcedDisaster = this.world.nextDisasterId - 1;
    disasterEvents.push(...updateDisasters(this.world, changed));
    let utilities = updateUtilities(this.world, changed);
    const monthEnded = isMonthBoundary(this.world.tick);
    const growth = emptyGrowthReport();
    if (monthEnded) {
      const context = {
        world: this.world,
        date: calendarDate(this.world.tick),
        monthIndex: this.world.tick / TICKS_PER_MONTH,
        changed,
        growth,
      };
      for (const system of this.monthlySystems) system.run(context);
      utilities = updateUtilities(this.world, changed);
      updateServices(this.world, changed);
      updateLayers(this.world, changed);
    }
    const totals = cityTotals(this.world);
    updateDemand(this.world, totals);
    this.latest = this.measure(totals, utilities);
    if (monthEnded || disasterEvents.length > 0)
      this.latestAdvice = adviseCity(this.world, totals, utilities);
    const notifications = [
      ...disasterEvents.map((e) =>
        this.notifier.announce(this.world, {
          key: `disaster:${e.disaster.id}:${e.phase}`,
          severity: e.severity,
          message: e.message,
          tile: tileOf(this.world, e.disaster.x, e.disaster.y),
        }),
      ),
      ...(monthEnded
        ? this.notifier.update(this.world, findConditions(this.world, totals, utilities, growth))
        : []),
    ];
    return {
      tick: this.world.tick,
      monthEnded,
      changed: [...changed],
      notifications,
      wentBankrupt: !wasBankrupt && this.bankrupt,
    };
  }
}
