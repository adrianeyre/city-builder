/**
 * Scenarios and goals (PRD §4.2: "for example: reach 10,000 population with a positive budget").
 * A Scenario fixes the starting map (seed and size), the starting funds and the disaster options,
 * and sets goals to meet within a time limit. Disasters it schedules happen at fixed Months, so
 * every player faces the same challenge. The schema is checked at build time by
 * `validateScenarios`.
 *
 * This file has no runtime imports, so the build-time check can load it directly with Node.
 */
import type { DisasterTypeId } from './disasters.ts';

/** What a goal measures. */
export type GoalKind = 'population' | 'funds' | 'happiness' | 'jobs' | 'positiveBudget';

export interface Goal {
  readonly kind: GoalKind;
  /** The value to reach (ignored for `positiveBudget`, which needs last Month's budget >= 0). */
  readonly target: number;
}

export interface ScheduledDisaster {
  readonly type: DisasterTypeId;
  /** The Month boundary (1 = the end of the first Month) at which its warning starts. */
  readonly month: number;
}

export interface Scenario {
  readonly id: string;
  readonly name: string;
  /** One or two sentences shown in the scenario picker. */
  readonly description: string;
  readonly seed: number;
  readonly size: 64 | 128 | 256;
  readonly startingFunds: number;
  /** Random disasters (scheduled ones always happen). */
  readonly randomDisasters: boolean;
  readonly goals: readonly Goal[];
  /** Months the player has to meet every goal at once. */
  readonly months: number;
  readonly disasters: readonly ScheduledDisaster[];
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'first-town',
    name: 'First town',
    description:
      'A gentle start on a small lakeside map. Grow a town of 1,000 people that pays its way.',
    seed: 20261126,
    size: 64,
    startingFunds: 100_000,
    randomDisasters: false,
    goals: [
      { kind: 'population', target: 1000 },
      { kind: 'positiveBudget', target: 0 },
    ],
    months: 36,
    disasters: [],
  },
  {
    id: 'river-city',
    name: 'River city',
    description:
      'Reach 10,000 residents with a positive budget within ten years. Bridges, rail and services will all be needed.',
    seed: 7041,
    size: 128,
    startingFunds: 120_000,
    randomDisasters: true,
    goals: [
      { kind: 'population', target: 10_000 },
      { kind: 'positiveBudget', target: 0 },
    ],
    months: 120,
    disasters: [],
  },
  {
    id: 'flood-plain',
    name: 'Flood plain',
    description:
      'The low land by the water floods at the end of the first year. Build on high ground or behind flood walls, and reach 3,000 happy residents.',
    seed: 1004,
    size: 64,
    startingFunds: 100_000,
    randomDisasters: false,
    goals: [
      { kind: 'population', target: 3000 },
      { kind: 'happiness', target: 55 },
    ],
    months: 72,
    disasters: [{ type: 'flood', month: 12 }],
  },
  {
    id: 'shoestring',
    name: 'Shoestring',
    description:
      'Start with only £20,000. Grow to 2,000 residents and build the funds back up to £50,000.',
    seed: 1008,
    size: 64,
    startingFunds: 20_000,
    randomDisasters: false,
    goals: [
      { kind: 'population', target: 2000 },
      { kind: 'funds', target: 50_000 },
    ],
    months: 96,
    disasters: [],
  },
  {
    id: 'green-city',
    name: 'Green city',
    description:
      'Grow 5,000 residents whose average happiness is at least 60. Parks, services and clean air matter more than size.',
    seed: 4242,
    size: 128,
    startingFunds: 100_000,
    randomDisasters: true,
    goals: [
      { kind: 'population', target: 5000 },
      { kind: 'happiness', target: 60 },
    ],
    months: 120,
    disasters: [{ type: 'fire', month: 24 }],
  },
];

export function scenarioById(id: string): Scenario | null {
  return SCENARIOS.find((s) => s.id === id) ?? null;
}
