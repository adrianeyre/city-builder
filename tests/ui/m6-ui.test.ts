/**
 * M5 and M6 HUD logic, all pure: settings, rebinding keys, the first-city guide, city links, file
 * names, goals and the query rows for disasters, parks and bus stops.
 */
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../src/sim/commands';
import { DEFAULT_KEYMAP, buildKeymap, isKeyOverrides, rebind } from '../../src/input/keymap';
import { saveFileName } from '../../src/save/file';
import { BuildingKind, GameMode, tileIndex } from '../../src/sim/world';
import { parseSetup, setupParams } from '../../src/ui/cityLink';
import { goalText } from '../../src/ui/goals';
import { describeTile } from '../../src/ui/query';
import {
  clampScale,
  DEFAULT_SETTINGS,
  loadSettings,
  markTutorialDone,
  reducedMotionFlag,
  saveSettings,
  tutorialDone,
  type StorageLike,
} from '../../src/ui/settings';
import { resolveScheme, THEME_IDS } from '../../src/ui/themes';
import { currentStep, TUTORIAL_STEPS, type TutorialFacts } from '../../src/ui/tutorial';
import { addLot, flatWorld } from '../sim/helpers';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('settings (M6)', () => {
  it('round-trip through storage, and fall back to defaults when storage is bad', () => {
    const store = memoryStorage();
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
    const settings = {
      uiScale: 125,
      colourMode: 'dark' as const,
      theme: 'twilight' as const,
      reducedMotion: 'on' as const,
      edgeScroll: false,
      keys: { toolRoad: ['Shift+q'] },
      showIntro: false,
    };
    saveSettings(settings, store);
    expect(loadSettings(store)).toEqual(settings);
    store.data.set('city-builder:settings', '{not json');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
    store.data.set('city-builder:settings', JSON.stringify({ uiScale: 999, keys: { nope: 1 } }));
    expect(loadSettings(store)).toEqual({ ...DEFAULT_SETTINGS, uiScale: 150 });
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(settings, broken)).not.toThrow();
  });

  it('keep the interface size in 5% steps from 75% to 150%', () => {
    expect(clampScale(50)).toBe(75);
    expect(clampScale(112)).toBe(110);
    expect(clampScale(200)).toBe(150);
    expect(clampScale(Number.NaN)).toBe(100);
  });

  it('default to the system colour mode and the Harbour theme, and refuse unknown ones', () => {
    expect(DEFAULT_SETTINGS.colourMode).toBe('system');
    expect(DEFAULT_SETTINGS.theme).toBe('harbour');
    const store = memoryStorage();
    store.data.set(
      'city-builder:settings',
      JSON.stringify({ colourMode: 'sepia', theme: 'neon', uiScale: 110 }),
    );
    expect(loadSettings(store)).toEqual({ ...DEFAULT_SETTINGS, uiScale: 110 });
    for (const theme of THEME_IDS) {
      store.data.set('city-builder:settings', JSON.stringify({ colourMode: 'light', theme }));
      expect(loadSettings(store)).toMatchObject({ colourMode: 'light', theme });
    }
  });

  it('show light or dark as chosen, or as the system prefers', () => {
    expect(resolveScheme('light', true)).toBe('light');
    expect(resolveScheme('dark', false)).toBe('dark');
    expect(resolveScheme('system', true)).toBe('dark');
    expect(resolveScheme('system', false)).toBe('light');
  });

  it('map reduced motion to the renderer: on, off, or follow the system', () => {
    expect(reducedMotionFlag('on')).toBe(true);
    expect(reducedMotionFlag('off')).toBe(false);
    expect(reducedMotionFlag('system')).toBeNull();
  });

  it('remember that the guide is done', () => {
    const store = memoryStorage();
    expect(tutorialDone(store)).toBe(false);
    markTutorialDone(store);
    expect(tutorialDone(store)).toBe(true);
  });
});

describe('remappable keys (M6)', () => {
  it('rebinds an action and refuses a key another action uses', () => {
    const moved = rebind({}, 'toolRoad', 'Shift+q');
    expect('overrides' in moved && buildKeymap(moved.overrides).toolRoad).toEqual(['Shift+q']);
    const clash = rebind({}, 'toolRoad', 'b');
    expect(clash).toEqual({ problem: 'B is already used by Bulldoze' });
    expect(rebind({}, 'toolRoad', 'Tab')).toHaveProperty('problem');
    expect(rebind({}, 'toolRoad', 'Escape')).toHaveProperty('problem');
  });

  it('forgets an override that puts the default back', () => {
    const away = rebind({}, 'toolRoad', 'Shift+q');
    const back = 'overrides' in away ? rebind(away.overrides, 'toolRoad', 'r') : away;
    expect(back).toEqual({ overrides: {} });
    expect(buildKeymap({})).toEqual(DEFAULT_KEYMAP);
  });

  it('checks stored overrides before trusting them', () => {
    expect(isKeyOverrides({ toolRoad: ['x'] })).toBe(true);
    expect(isKeyOverrides({ notAnAction: ['x'] })).toBe(false);
    expect(isKeyOverrides({ toolRoad: 'x' })).toBe(false);
  });

  it('gives every action a single default with no two actions sharing a key', () => {
    const seen = new Map<string, string>();
    for (const [action, keys] of Object.entries(DEFAULT_KEYMAP))
      for (const key of keys) {
        expect(seen.get(key), `${key} for ${action}`).toBeUndefined();
        seen.set(key, action);
      }
  });
});

describe('the first-city guide (M6)', () => {
  const none: TutorialFacts = {
    roads: 0,
    residentialZones: 0,
    jobZones: 0,
    powerSupply: 0,
    poweredZones: 0,
    waterSupply: 0,
    running: false,
    population: 0,
    acknowledged: new Set(),
  };
  const welcomed = { ...none, acknowledged: new Set(['welcome']) };

  it('opens with a welcome the player moves on from', () => {
    expect(currentStep(none)?.id).toBe('welcome');
    expect(currentStep(welcomed)?.id).toBe('road');
  });

  it('moves on as the city shows each step done, in any order', () => {
    expect(currentStep({ ...welcomed, roads: 9 })?.id).toBe('zone');
    expect(currentStep({ ...welcomed, roads: 9, residentialZones: 12, waterSupply: 300 })?.id).toBe(
      'power',
    );
    const grown: TutorialFacts = {
      ...welcomed,
      roads: 9,
      residentialZones: 12,
      powerSupply: 400,
      poweredZones: 12,
      waterSupply: 300,
      running: true,
      population: 40,
    };
    expect(currentStep(grown)?.id).toBe('jobs');
    expect(currentStep({ ...grown, jobZones: 6 })?.id).toBe('next');
    expect(
      currentStep({ ...grown, jobZones: 6, acknowledged: new Set(['welcome', 'next']) }),
    ).toBeNull();
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome',
      'road',
      'zone',
      'power',
      'water',
      'grow',
      'jobs',
      'next',
    ]);
  });

  it('lets the player skip a task step', () => {
    expect(currentStep({ ...none, acknowledged: new Set(['welcome', 'road']) })?.id).toBe('zone');
  });
});

describe('city links and files (M6)', () => {
  it('a shared link carries the seed, size, mode and disaster options', () => {
    const params = new URLSearchParams(
      setupParams({
        seed: 42,
        size: 128,
        mode: GameMode.Sandbox,
        options: { disasters: false, monster: true },
      }),
    );
    expect(params.toString()).toBe('seed=42&size=128&mode=sandbox&disasters=0&monster=1');
    expect(parseSetup(params)).toEqual({
      mode: GameMode.Sandbox,
      options: { disasters: false, monster: true },
      scenario: null,
      planned: false,
    });
    expect(parseSetup(new URLSearchParams('scenario=first-town')).scenario).toBe('first-town');
    expect(parseSetup(new URLSearchParams('scenario=nope')).scenario).toBeNull();
    expect(parseSetup(new URLSearchParams('')).options).toEqual({
      disasters: true,
      monster: false,
    });
  });

  it("a Planned city's link says so, and a Scenario is never planned", () => {
    const setup = {
      seed: 7,
      size: 64,
      mode: GameMode.Standard,
      options: { disasters: true, monster: false },
    } as const;
    const params = new URLSearchParams(setupParams({ ...setup, planned: true }));
    expect(params.get('planned')).toBe('1');
    expect(parseSetup(params).planned).toBe(true);
    expect(new URLSearchParams(setupParams(setup)).has('planned')).toBe(false);
    expect(new URLSearchParams(setupParams({ ...setup, planned: false })).has('planned')).toBe(
      false,
    );
    expect(parseSetup(new URLSearchParams('scenario=first-town&planned=1')).planned).toBe(false);
  });

  it('exports are named after the city when it has a name', () => {
    expect(saveFileName(7, 0)).toBe('city-7-year-1-jun.citybuilder');
    expect(saveFileName(7, 400, 'Lakeside Town!')).toBe('lakeside-town-year-2-jul.citybuilder');
    expect(saveFileName(7, 0, '★★')).toBe('city-7-year-1-jun.citybuilder');
  });

  it('goals read in plain language', () => {
    expect(goalText('population', 10000)).toBe('10,000 residents');
    expect(goalText('funds', 50000)).toBe('£50,000 in funds');
    expect(goalText('positiveBudget', 0)).toBe('a positive monthly budget');
  });
});

describe('query rows for M5 (M5)', () => {
  it('shows fire, floods, rubble, parks, bus stops and a repair for a failed plant', () => {
    const world = flatWorld(16);
    addLot(world, 1, 1, 1, BuildingKind.Residential);
    world.fire[tileIndex(world, 1, 1)] = 5;
    expect(describeTile(world, 1, 1)!.rows.find((r) => r.label === 'Fire')?.warn).toBe(true);
    world.flood[tileIndex(world, 3, 3)] = 1;
    expect(describeTile(world, 3, 3)!.rows.some((r) => r.label === 'Flood')).toBe(true);
    addLot(world, 5, 5, 1, BuildingKind.Rubble);
    expect(describeTile(world, 5, 5)!.title).toBe('Rubble');
    applyCommand(world, { type: 'placeBuilding', kind: 'plaza', at: { x: 8, y: 8 } });
    expect(describeTile(world, 8, 8)!.title).toBe('Plaza');
    const plant = addLot(world, 12, 1, 2, BuildingKind.PowerPlant);
    for (const i of [plant, plant + 1, plant + 16, plant + 17]) world.outage[i] = 1;
    const info = describeTile(world, 13, 2)!;
    expect(info.repair).toEqual({ x: 12, y: 1, cost: 2500 });
    expect(info.rows.find((r) => r.label === 'Power outage')?.warn).toBe(true);
  });
});
