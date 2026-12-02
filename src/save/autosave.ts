/**
 * When to autosave (PRD §4.1 UI). Pure, so the interval is unit-tested: the city is saved every
 * `AUTOSAVE.everyMonths` in-game Months, and whenever the page is hidden, but never twice for the
 * same Tick.
 */
import { AUTOSAVE } from '../sim/balance';

export class AutosaveSchedule {
  private months = 0;
  private lastTick = -1;
  private readonly everyMonths: number;

  constructor(everyMonths: number = AUTOSAVE.everyMonths) {
    this.everyMonths = everyMonths;
  }

  /** Counts a Month boundary; true when an autosave is now due. */
  monthEnded(): boolean {
    this.months += 1;
    return this.months >= this.everyMonths;
  }

  /**
   * True when a save at this Tick is worth writing (the city has moved on since the last one).
   * Restarts the Month count either way.
   */
  shouldSave(tick: number): boolean {
    this.months = 0;
    if (tick === this.lastTick) return false;
    this.lastTick = tick;
    return true;
  }

  /** Restarts the count, for a city just loaded. */
  reset(): void {
    this.months = 0;
  }
}
