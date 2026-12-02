/**
 * Fixed-timestep scheduling (PRD §5.2). The clock is pure: it is told how much real time passed
 * and answers how many Ticks are due, so it runs identically in the worker and in tests.
 */
import {
  MAX_CATCH_UP_MS,
  MONTHS_PER_YEAR,
  SPEED_MULTIPLIERS,
  TICKS_PER_MONTH,
  TICKS_PER_SECOND_AT_1X,
} from './balance';

export type Speed = keyof typeof SPEED_MULTIPLIERS;
export const SPEEDS = Object.keys(SPEED_MULTIPLIERS) as Speed[];

export function isSpeed(value: unknown): value is Speed {
  return typeof value === 'string' && Object.hasOwn(SPEED_MULTIPLIERS, value);
}

/** One second of real time, in the clock's accumulator units at 1x. */
const UNITS_PER_TICK = 1000;

export class TickClock {
  private accumulator = 0;
  private currentSpeed: Speed;

  constructor(speed: Speed = 'paused') {
    this.currentSpeed = speed;
  }

  get speed(): Speed {
    return this.currentSpeed;
  }

  get running(): boolean {
    return this.currentSpeed !== 'paused';
  }

  setSpeed(speed: Speed): void {
    this.currentSpeed = speed;
    if (speed === 'paused') this.accumulator = 0;
  }

  /**
   * Advances real time by `elapsedMs` and returns how many Ticks are now due. Each real
   * millisecond adds `ticksPerSecond` units; a Tick is due for every 1000 units. Long gaps are
   * capped so a backgrounded tab does not run a burst of Ticks.
   */
  advance(elapsedMs: number): number {
    if (!this.running || elapsedMs <= 0) return 0;
    const ms = Math.min(Math.floor(elapsedMs), MAX_CATCH_UP_MS);
    this.accumulator += ms * TICKS_PER_SECOND_AT_1X * SPEED_MULTIPLIERS[this.currentSpeed];
    const due = Math.floor(this.accumulator / UNITS_PER_TICK);
    this.accumulator -= due * UNITS_PER_TICK;
    return due;
  }

  /** Real milliseconds between Ticks at the current speed (Infinity when paused). */
  get tickIntervalMs(): number {
    const multiplier = SPEED_MULTIPLIERS[this.currentSpeed];
    return multiplier === 0 ? Infinity : 1000 / (TICKS_PER_SECOND_AT_1X * multiplier);
  }
}

export interface CalendarDate {
  /** 1-based calendar year: the city is founded in Year 1. */
  readonly year: number;
  /** 0-based month of the year. */
  readonly month: number;
  /** 1-based day of the month. */
  readonly day: number;
}

/**
 * The 0-based month a new city is founded in: June, so a game opens in summer. The calendar is
 * presentation only (the simulation counts Ticks and Months, never month names), so this moves the
 * dates and seasons without changing how the city plays.
 */
export const FOUNDING_MONTH = 5;

/**
 * Converts a Tick count to an in-game date. One Tick is one day; a Month is a fixed number of Ticks.
 * Tick 0 is 1 June of Year 1, and each year turns over in January.
 */
export function calendarDate(tick: number): CalendarDate {
  const months = Math.floor(tick / TICKS_PER_MONTH) + FOUNDING_MONTH;
  return {
    year: Math.floor(months / MONTHS_PER_YEAR) + 1,
    month: months % MONTHS_PER_YEAR,
    day: (tick % TICKS_PER_MONTH) + 1,
  };
}

/** True when the Tick that just completed ended a Month. */
export function isMonthBoundary(tick: number): boolean {
  return tick > 0 && tick % TICKS_PER_MONTH === 0;
}

/** The four seasons, in the order they come round. */
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

/**
 * The season of a 0-based month, by the meteorological calendar used in the UK: spring is March to
 * May, summer June to August, autumn September to November and winter December to February. It is
 * presentation only (the ground and trees change with it); the simulation does not read it.
 */
export function seasonOf(month: number): Season {
  const m = ((Math.floor(month) % 12) + 12) % 12;
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

/** The season on the day of a Tick. */
export function seasonAt(tick: number): Season {
  return seasonOf(calendarDate(tick).month);
}

/** The season `steps` seasons after `season` (spring, summer, autumn, winter, then round again). */
export function shiftSeason(season: Season, steps: number): Season {
  const n = SEASONS.length;
  return SEASONS[(((SEASONS.indexOf(season) + Math.trunc(steps)) % n) + n) % n]!;
}
