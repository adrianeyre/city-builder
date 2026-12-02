/**
 * Onboarding (PRD §7: "short guided first city (roads, zone, power, watch it grow), skippable";
 * §12: first developed zone in under two minutes). It opens by itself on a player's first city
 * (remembered in local storage, see `settings.ts`), in a window the player can drag aside or close
 * at any time. A task step is done when the city shows it, not when the player clicks the guide,
 * so the guide follows whatever order the player works in; an information step is done when the
 * player moves on from it.
 */
import type { Action } from '../input/keymap';
import type { Tool } from './store';

/** What the guide reads to decide which steps are done. */
export interface TutorialFacts {
  readonly roads: number;
  readonly residentialZones: number;
  /** Commercial and industrial zone tiles: the places that give jobs. */
  readonly jobZones: number;
  readonly powerSupply: number;
  readonly poweredZones: number;
  readonly waterSupply: number;
  readonly running: boolean;
  readonly population: number;
  /** Steps the player has moved on from with Next (information) or Skip step (a task). */
  readonly acknowledged: ReadonlySet<string>;
}

export interface TutorialStep {
  readonly id: string;
  readonly title: string;
  /** Paragraphs of guidance. */
  readonly text: readonly string[];
  /** The tool to pick for this step, highlighted in the palette. */
  readonly tool: Tool | null;
  /** The shortcut for that tool or action. */
  readonly action: Action | null;
  /** True for a step with nothing to do in the city: the player moves on with Next. */
  readonly info: boolean;
  /** Whether the city shows the step done (never, for an information step). */
  done(facts: TutorialFacts): boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'welcome',
    title: 'Welcome, mayor',
    text: [
      'This guide walks you through your first town, one step at a time. You choose how the land is used; the city decides what gets built.',
      'Drag the map or use W, A, S and D to look around, scroll or press Q and E to zoom, and press ; or ’ to turn the map.',
      'Drag this window by its title bar to move it out of the way, and close it whenever you like. You can open it again from Settings.',
    ],
    tool: null,
    action: null,
    info: true,
    done: () => false,
  },
  {
    id: 'road',
    title: 'Build a road',
    text: [
      'Pick the road tool and drag across the grass. Every building needs a road nearby, and roads carry water.',
    ],
    tool: 'road',
    action: 'toolRoad',
    info: false,
    done: (f) => f.roads >= 5,
  },
  {
    id: 'zone',
    title: 'Zone homes',
    text: [
      'Pick Residential and drag a rectangle beside the road. You choose the land use; the city builds the homes.',
    ],
    tool: 'residential',
    action: 'toolResidential',
    info: false,
    done: (f) => f.residentialZones >= 4,
  },
  {
    id: 'power',
    title: 'Add power',
    text: [
      'Place a power plant, then drag a power line from it to the zone. Powered buildings pass power to their neighbours.',
    ],
    tool: 'powerPlant',
    action: 'toolPowerPlant',
    info: false,
    done: (f) => f.powerSupply > 0 && f.poweredZones > 0,
  },
  {
    id: 'water',
    title: 'Add water',
    text: [
      'Place a water pump next to water, touching a road. The road network carries the water to every building near it.',
    ],
    tool: 'waterPump',
    action: 'toolWaterPump',
    info: false,
    done: (f) => f.waterSupply > 0,
  },
  {
    id: 'grow',
    title: 'Watch it grow',
    text: ['Press play (or Space). Homes grow on zoned land that has a road, power and water.'],
    tool: null,
    action: 'togglePause',
    info: false,
    done: (f) => f.population > 0,
  },
  {
    id: 'jobs',
    title: 'Give them jobs',
    text: [
      'Residents need work. Zone some Commercial or Industrial land along a road; the demand bars show what the city wants most.',
      'Keep industry away from homes: it is noisy and dirty.',
    ],
    tool: 'commercial',
    action: 'toolCommercial',
    info: false,
    done: (f) => f.jobZones >= 4,
  },
  {
    id: 'next',
    title: 'Your town is on its way',
    text: [
      'Watch the funds and open the budget to set taxes. The advisors say what the city needs next, and the heatmaps show land value, pollution and more.',
      'As the months pass the seasons turn: blossom in spring, gold in autumn, snow in winter.',
    ],
    tool: null,
    action: 'openBudget',
    info: true,
    done: () => false,
  },
];

/** The first step neither done nor moved on from, or null when the guided city is complete. */
export function currentStep(facts: TutorialFacts): TutorialStep | null {
  return (
    TUTORIAL_STEPS.find((step) => !facts.acknowledged.has(step.id) && !step.done(facts)) ?? null
  );
}
