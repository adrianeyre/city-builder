/**
 * A small custom store (PRD §6.1): the game writes read-only snapshots into it and the Svelte UI
 * subscribes. It follows the Svelte store contract, so components can use `$store`. Game state is
 * kept out of UI framework state.
 */
import type { SirenTone } from '../explore/beacons';
import type { CitySample } from './overview';
import type { MapSize } from '../sim/balance';
import { DEFAULT_BRIDGE, type BridgeId, type NetworkId } from '../sim/networks';
import type { PlaceableName } from '../sim/placeables';
import type { Seed } from '../sim/rng';
import type { NetworkStats } from '../sim/systems/utilities';
import type { Speed } from '../sim/tick';
import type { Notification } from '../sim/systems/notifications';
import type { Budget, CityOptions, Demand, Density, GameMode, TilePos } from '../sim/world';
import type { Advice } from '../sim/systems/advisors';
import type { DisasterInfo, ScenarioInfo } from '../worker/protocol';
import type { Settings } from './settings';
import type { HeatmapId } from '../render/heatmap';
import type { Rotation } from '../render/orientation';
import type { SlotMeta } from '../save/storage';
import type { QueryInfo } from './query';
import type { BuildProblem } from './guidance';

export type Subscriber<T> = (value: T) => void;

export interface ReadableStore<T> {
  subscribe(run: Subscriber<T>): () => void;
  get(): T;
}

export interface Store<T> extends ReadableStore<T> {
  set(value: T): void;
  update(patch: Partial<T>): void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let value = Object.freeze({ ...initial });
  const subscribers = new Set<Subscriber<T>>();
  const set = (next: T): void => {
    value = Object.freeze({ ...next });
    for (const run of subscribers) run(value);
  };
  return {
    subscribe(run) {
      subscribers.add(run);
      run(value);
      return () => subscribers.delete(run);
    },
    get: () => value,
    set,
    update(patch) {
      const changed = (Object.keys(patch) as (keyof T)[]).some((key) => patch[key] !== value[key]);
      if (changed) set({ ...value, ...patch });
    },
  };
}

export type Tool =
  | 'pan'
  | 'query'
  | 'road'
  | 'bulldoze'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'powerLine'
  | 'rail'
  | 'motorway'
  | 'junction'
  | 'floodWall'
  | 'waterPipe'
  | 'powerCable'
  | 'roadTunnel'
  | 'railTunnel'
  | 'tunnelEntrance'
  | 'trafficLights'
  | 'roundabout'
  | 'speedCamera'
  | 'speedCameraVan'
  | 'zebraCrossing'
  | 'pelicanCrossing'
  | 'puffinCrossing'
  | 'toucanCrossing'
  | 'pegasusCrossing'
  | 'centralReservation'
  | TerrainTool
  | PlaceableName;

/** Tools that raise or lower the land one Elevation step, and which way each moves it. */
export const TERRAIN_TOOLS = { raiseLand: 'raise', lowerLand: 'lower', rockFace: 'raise' } as const;
export type TerrainTool = keyof typeof TERRAIN_TOOLS;

export function isTerrainTool(tool: Tool): tool is TerrainTool {
  return Object.hasOwn(TERRAIN_TOOLS, tool);
}

/** True for the rock face tool, which ignores the one-step slope (ADR-0013). */
export function isCliffTool(tool: Tool): boolean {
  return tool === 'rockFace';
}

/**
 * Tools that lay an underground network: pipes and cables (ADR-0011), and road and rail tunnels
 * (ADR-0013). They show the underground view.
 */
export const UNDERGROUND_TOOLS = ['waterPipe', 'powerCable', 'roadTunnel', 'railTunnel'] as const;
export type UndergroundTool = (typeof UNDERGROUND_TOOLS)[number];

export function isUndergroundTool(tool: Tool): tool is UndergroundTool {
  return (UNDERGROUND_TOOLS as readonly string[]).includes(tool);
}

/** Tools that keep the underground view when picked: they work in either view. */
const EITHER_VIEW_TOOLS: readonly Tool[] = ['pan', 'query', 'bulldoze'];

/**
 * Whether the map shows the underground after picking `tool`: the underground tools show it, the
 * pan, query and bulldoze tools keep the view as it is, and every other tool builds on the
 * surface, so it shows the surface.
 */
export function undergroundAfterPicking(tool: Tool, underground: boolean): boolean {
  if (isUndergroundTool(tool)) return true;
  return EITHER_VIEW_TOOLS.includes(tool) ? underground : false;
}

/** Tools that draw a network, and the network each draws. */
export const NETWORK_TOOLS = { road: 'road', rail: 'rail', motorway: 'motorway' } as const;
export type NetworkTool = keyof typeof NETWORK_TOOLS;

export function isNetworkTool(tool: Tool): tool is NetworkTool {
  return Object.hasOwn(NETWORK_TOOLS, tool);
}

/** The Bridge type picked for each network when the player starts. */
export const DEFAULT_BRIDGES: Readonly<Record<NetworkId, BridgeId>> = { ...DEFAULT_BRIDGE };

/** Tools that paint a Zone, and the Zone each paints. */
export const ZONE_TOOLS = ['residential', 'commercial', 'industrial'] as const;
export type ZoneTool = (typeof ZONE_TOOLS)[number];

export function isZoneTool(tool: Tool): tool is ZoneTool {
  return (ZONE_TOOLS as readonly string[]).includes(tool);
}

export const EMPTY_NETWORK: NetworkStats = { supply: 0, demand: 0, unserved: 0 };
/** The live game, the dev-only depth test scene, or the reference city for screenshot tests. */
export type Scene = 'game' | 'depth' | 'reference';

/** A save file waiting for the player to confirm the import. */
export interface PendingImport {
  readonly fileName: string;
  readonly seed: number;
  readonly size: number;
  readonly tick: number;
  readonly funds: number;
  readonly sandbox: boolean;
}

/** Explore's HUD: loading, then what the Explorer can do (mirrors `ExploreStatus`). */
export interface ExploreUi {
  readonly phase: 'loading' | 'running' | 'failed';
  readonly progress: number;
  readonly message: string;
  readonly mode: 'walking' | 'driving' | 'flying' | 'train' | 'ride';
  readonly camera: 'third' | 'first';
  readonly prompt: string | null;
  readonly speedKmh: number;
  readonly branch: -1 | 0 | 1;
  readonly pointerLocked: boolean;
  /** Running stays on (R, or the Run button) when walking. */
  readonly running: boolean;
  /** The vehicle being driven has blue lights and a siren (a police car, ambulance or fire engine). */
  readonly lightBar: boolean;
  /** Driving a tank: H fires the gun rather than sounding a horn. */
  readonly gun: boolean;
  /** Flying: the model flown (a rocket or balloon has its own keys card), else null. */
  readonly craft: string | null;
  /** Its blue lights and siren are on. */
  readonly lights: boolean;
  readonly siren: boolean;
  /** The siren's tone while it sounds (`N` steps through them), else null. */
  readonly sirenTone: SirenTone | null;
  /** Flying: a plane or a helicopter (null otherwise). */
  readonly aircraft: 'plane' | 'helicopter' | null;
  /** Flying: metres above what is below, the throttle (0 to 1) and whether it is off the ground. */
  readonly altitude: number;
  readonly throttle: number;
  readonly airborne: boolean;
  /** The place the Explorer is at (a Building's grounds or its room), or null. */
  readonly place: string | null;
}

/** The Explorer pin on its way to the map: the tile under it (null off the map). */
export interface PinState {
  readonly tile: TilePos | null;
  /** Moved with the arrow keys rather than dragged. */
  readonly keyboard: boolean;
}

/** The HUD's dialogs; at most one is open. */
export type Dialog =
  | 'intro'
  | 'overview'
  | 'budget'
  | 'saves'
  | 'continue'
  | 'bankrupt'
  | 'newCity'
  | 'disasters'
  | 'advisors'
  | 'settings'
  | 'explorer'
  | 'import';

/** Most notifications the feed keeps. */
export const MAX_NOTIFICATIONS = 20;

export interface GameState {
  readonly scene: Scene;
  readonly ready: boolean;
  readonly seed: Seed;
  readonly size: MapSize;
  readonly tick: number;
  readonly speed: Speed;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly population: number;
  readonly jobs: number;
  /** Population and jobs month by month this session, oldest first (the Overview's charts). */
  readonly history: readonly CitySample[];
  readonly demand: Readonly<Demand>;
  readonly power: NetworkStats;
  readonly water: NetworkStats;
  /** City funds, and the upkeep charged at the next Month boundary. */
  readonly funds: number;
  readonly upkeep: number;
  /** The tax rate in percent, and the budgets the budget panel shows. */
  readonly taxRate: number;
  readonly projectedBudget: Budget;
  readonly lastBudget: Budget;
  /** The bankruptcy warning stage: Months in debt, and whether the city has failed. */
  readonly monthsInDebt: number;
  readonly bankrupt: boolean;
  /** Standard or Sandbox, and the city's disaster options. */
  readonly mode: GameMode;
  readonly options: CityOptions;
  /** Disasters under way. */
  readonly disasters: readonly DisasterInfo[];
  /** The Scenario being played, with its goals' progress, or null. */
  readonly scenario: ScenarioInfo | null;
  /** The advisors' advice, most severe first. */
  readonly advice: readonly Advice[];
  /** How many pieces of advice the player dismissed and are still hidden. */
  readonly adviceHidden: number;
  /** The player's settings (UI scale, reduced motion, keys, edge-scroll). */
  readonly settings: Settings;
  /** The guided first city's current step id, or null when it is not running. */
  readonly tutorial: string | null;
  /** A save file dropped or picked, waiting for the player to confirm replacing the city. */
  readonly pendingImport: PendingImport | null;
  /** The city's name: the save slot it was last saved to or loaded from ('' until then). */
  readonly cityName: string;
  /** True while a file is dragged over the page. */
  readonly dropActive: boolean;
  /** True once the reference city has been built and run (the screenshot test waits for it). */
  readonly referenceReady: boolean;
  /** The notifications feed, newest first. */
  readonly notifications: readonly Notification[];
  /** The heatmap drawn over the map, if any. */
  readonly heatmap: HeatmapId | null;
  /** Quarter turns the map is turned clockwise on screen (0 to 3; see `render/orientation.ts`). */
  readonly rotation: Rotation;
  /** Density the zone tools paint. */
  readonly density: Density;
  readonly dialog: Dialog | null;
  /** Save slots for the save/load dialog, and the autosave if there is one. */
  readonly slots: readonly SlotMeta[];
  /** When the city was last saved (shown in the top bar), and the last save or load problem. */
  readonly saveStatus: string | null;
  readonly saveError: string | null;
  /** True while a save, load, export or import is in progress. */
  readonly saving: boolean;
  readonly tool: Tool;
  /** Why the current tool cannot act on the hovered tile (or the drag), if it cannot. */
  readonly toolHint: string | null;
  /** What the current drag or placement would cost (charged to the funds when it is built). */
  readonly toolCost: number | null;
  /** The Bridge type picked for each network tool. */
  readonly bridges: Readonly<Record<NetworkId, BridgeId>>;
  /** Road and rail meet at Level crossings (true) or must bridge (false). */
  readonly levelCrossings: boolean;
  readonly edgeScroll: boolean;
  readonly seeThrough: boolean;
  /**
   * How many seasons ahead of the calendar the map is shown (0 to 3): each click on the season in
   * the top bar shows the next one. Presentation only; the clock and the simulation are unchanged.
   */
  readonly seasonShift: number;
  /**
   * The underground view (ADR-0011): the surface fades and water pipes and power cables show. The
   * bulldozer clears only pipes and cables while it is on.
   */
  readonly underground: boolean;
  /** "Can't build here" messages for clicks and drags that built nothing, newest first. */
  readonly problems: readonly BuildProblem[];
  /** The notification whose "Show me" was pressed last, marked in the feed. */
  readonly spotlit: number | null;
  readonly hovered: TilePos | null;
  /** The tile the query tool last inspected, and what it shows (refreshed with every diff). */
  readonly queried: TilePos | null;
  readonly query: QueryInfo | null;
  readonly error: string | null;
  /** Explore (ADR-0014): what its HUD shows while the player explores, or null on the map. */
  readonly explore: ExploreUi | null;
  /** The Explorer pin while it is being dragged or moved with the keyboard, or null. */
  readonly pin: PinState | null;
  /** True while the Explorer panel (Figure and Outfit) is open. */
  readonly explorerPanel: boolean;
}

/** Undo is only offered while paused (ADR-0004): every Tick commits the history. */
export function undoAvailable(state: Pick<GameState, 'canUndo' | 'speed'>): boolean {
  return state.canUndo && state.speed === 'paused';
}

export function redoAvailable(state: Pick<GameState, 'canRedo' | 'speed'>): boolean {
  return state.canRedo && state.speed === 'paused';
}
