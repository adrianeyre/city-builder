/**
 * Saves as versioned snapshots of the whole world state, never command logs (ADR-0001). A save is
 * plain JSON: the world's scalars, plus every Layer as little-endian bytes in base64. Loading runs
 * the migration chain up to `SAVE_VERSION`, so older saves keep working as the world gains Layers.
 *
 * `storage.ts` keeps saves in IndexedDB slots and `file.ts` exports and imports them; both store
 * this JSON gzip-compressed (`compress.ts`).
 */
import { DISASTER_IDS } from '../data/disasters';
import { TAX } from '../sim/balance';
import {
  BuildingKind,
  budgetValues,
  cloneDisasters,
  createWorld,
  DEFAULT_CITY_OPTIONS,
  EMPTY_BUDGET,
  GameMode,
  isGameMode,
  LAYER_NAMES,
  LAYER_TYPES,
  MIN_LEVEL,
  type ActiveDisaster,
  type Budget,
  type CityOptions,
  type Layer,
  type LayerName,
  type ScenarioState,
  type World,
} from '../sim/world';

export const SAVE_FORMAT = 'city-builder-save';

/**
 * Schema versions:
 * 1. The M4 world: terrain, networks, zones, Lots, utilities, Coverage and the Layers.
 * 2. M7 adds the `rail`, `motorway`, `junction`, `bridge` and `ridership` Layers.
 * 3. M3 and M4 add the tax rate, the bankruptcy warning stage, the last Month's budget, and the
 *    `density` and `level` Layers (every growable Building starts at level 1).
 * 4. M5 and M6 add the game mode, the city's options, the disasters under way, the Scenario, and
 *    the `fire`, `flood`, `floodWall`, `outage` and `busRiders` Layers. Older cities are Standard,
 *    with no Scenario and random disasters off.
 * 5. The underground adds the `waterPipe` and `powerCable` Layers (ADR-0011), empty in an older
 *    city.
 * 6. Rock faces and tunnels add the `roadTunnel`, `railTunnel` and `tunnelPortal` Layers
 *    (ADR-0013), empty in an older city.
 * 7. Traffic lights and roundabouts add the `trafficControl` Layer (ADR-0017), empty in an older
 *    city.
 */
export const SAVE_VERSION = 7;

export interface SaveFile {
  readonly format: typeof SAVE_FORMAT;
  readonly version: number;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly tick: number;
  readonly funds: number;
  readonly demand: {
    readonly residential: number;
    readonly commercial: number;
    readonly industrial: number;
  };
  /** Since version 3. */
  readonly taxRate?: number;
  readonly monthsInDebt?: number;
  readonly lastBudget?: Budget;
  /** Since version 4. */
  readonly mode?: GameMode;
  readonly options?: CityOptions;
  readonly disasters?: readonly ActiveDisaster[];
  readonly nextDisasterId?: number;
  readonly scenario?: ScenarioState | null;
  /** Each Layer's values as little-endian bytes, base64-encoded. */
  readonly layers: Readonly<Record<string, string>>;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeLayer(layer: Layer): string {
  const size = layer.BYTES_PER_ELEMENT;
  const bytes = new Uint8Array(layer.length * size);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < layer.length; i++) {
    if (size === 1) view.setUint8(i, layer[i]!);
    else if (size === 2) view.setInt16(i * 2, layer[i]!, true);
    else view.setInt32(i * 4, layer[i]!, true);
  }
  return toBase64(bytes);
}

function decodeLayer(name: LayerName, text: string, count: number): Layer {
  const Type = LAYER_TYPES[name];
  const size = Type.BYTES_PER_ELEMENT;
  const bytes = fromBase64(text);
  if (bytes.length !== count * size)
    throw new Error(`Save layer ${name} has ${bytes.length} bytes, expected ${count * size}`);
  const view = new DataView(bytes.buffer);
  const out = new Type(count);
  for (let i = 0; i < count; i++) {
    if (size === 1) out[i] = view.getUint8(i);
    else if (size === 2) out[i] = view.getInt16(i * 2, true);
    else out[i] = view.getInt32(i * 4, true);
  }
  return out;
}

/** A snapshot of the whole world. */
export function saveWorld(world: World): SaveFile {
  const layers: Record<string, string> = {};
  for (const name of LAYER_NAMES) layers[name] = encodeLayer(world[name]);
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    width: world.width,
    height: world.height,
    seed: world.seed,
    tick: world.tick,
    funds: world.funds,
    demand: { ...world.demand },
    taxRate: world.taxRate,
    monthsInDebt: world.monthsInDebt,
    lastBudget: world.lastBudget,
    mode: world.mode,
    options: { ...world.options },
    disasters: cloneDisasters(world.disasters),
    nextDisasterId: world.nextDisasterId,
    scenario: world.scenario ? { ...world.scenario } : null,
    layers,
  };
}

/** Migrations, each from version `from` to `from + 1`. */
const MIGRATIONS: Readonly<Record<number, (save: SaveFile) => SaveFile>> = {
  // M7: the new network Layers start empty in an older city.
  1: (save) => {
    const count = save.width * save.height;
    const layers = { ...save.layers };
    for (const name of ['rail', 'motorway', 'junction', 'bridge', 'ridership'] as const)
      layers[name] = encodeLayer(new LAYER_TYPES[name](count));
    return { ...save, version: 2, layers };
  },
  // M3 and M4: default economy, everything low density, every growable Building at level 1.
  2: (save) => {
    const count = save.width * save.height;
    const building = decodeLayer('building', requireLayer(save, 'building'), count);
    const level = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const kind = building[i]!;
      if (
        kind === BuildingKind.Residential ||
        kind === BuildingKind.Commercial ||
        kind === BuildingKind.Industrial
      )
        level[i] = MIN_LEVEL;
    }
    return {
      ...save,
      version: 3,
      taxRate: TAX.defaultRate,
      monthsInDebt: 0,
      lastBudget: EMPTY_BUDGET,
      layers: {
        ...save.layers,
        density: encodeLayer(new Uint8Array(count)),
        level: encodeLayer(level),
      },
    };
  },
  // M5 and M6: a Standard city with no Scenario, no disasters under way and the new Layers empty.
  // Random disasters stay off, so an older city carries on as it did; the disasters menu turns
  // them on.
  3: (save) => {
    const count = save.width * save.height;
    const layers = { ...save.layers };
    for (const name of ['fire', 'flood', 'floodWall', 'outage', 'busRiders'] as const)
      layers[name] = encodeLayer(new LAYER_TYPES[name](count));
    return {
      ...save,
      version: 4,
      mode: GameMode.Standard,
      options: { ...DEFAULT_CITY_OPTIONS },
      disasters: [],
      nextDisasterId: 1,
      scenario: null,
      layers,
    };
  },
  // The underground: an older city has no pipes or cables.
  4: (save) => {
    const count = save.width * save.height;
    const layers = { ...save.layers };
    for (const name of ['waterPipe', 'powerCable'] as const)
      layers[name] = encodeLayer(new LAYER_TYPES[name](count));
    return { ...save, version: 5, layers };
  },
  // Tunnels: an older city has no tunnels or Tunnel entrances.
  5: (save) => {
    const count = save.width * save.height;
    const layers = { ...save.layers };
    for (const name of ['roadTunnel', 'railTunnel', 'tunnelPortal'] as const)
      layers[name] = encodeLayer(new LAYER_TYPES[name](count));
    return { ...save, version: 6, layers };
  },
  // Traffic lights and roundabouts: an older city has none.
  6: (save) => {
    const count = save.width * save.height;
    const layers = { ...save.layers, trafficControl: encodeLayer(new Uint8Array(count)) };
    return { ...save, version: 7, layers };
  },
};

function requireLayer(save: SaveFile, name: LayerName): string {
  const text = save.layers[name];
  if (typeof text !== 'string') throw new Error(`Save is missing the ${name} layer`);
  return text;
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isBudget(value: unknown): value is Budget {
  if (typeof value !== 'object' || value === null) return false;
  const { income, expenses } = value as Partial<Budget>;
  if (typeof income !== 'object' || typeof expenses !== 'object') return false;
  return budgetValues(value as Budget).every(isWholeNumber);
}

/**
 * Checks a parsed save's shape before it is trusted (it may come from an imported file). Throws a
 * plain-language error for anything that is not a City Builder save this game can load.
 */
export function validateSave(raw: unknown): SaveFile {
  if (typeof raw !== 'object' || raw === null) throw new Error('Not a City Builder save');
  const save = raw as Partial<SaveFile>;
  if (save.format !== SAVE_FORMAT) throw new Error('Not a City Builder save');
  if (!isWholeNumber(save.version) || save.version < 1)
    throw new Error(`Unknown save version ${String(save.version)}`);
  if (save.version > SAVE_VERSION)
    throw new Error(`This save is from a newer version (${save.version}) of the game`);
  for (const key of ['width', 'height', 'seed', 'tick', 'funds'] as const)
    if (!isWholeNumber(save[key])) throw new Error(`The save's ${key} is not a whole number`);
  if (save.width! < 1 || save.height! < 1 || save.width! > 1024 || save.height! > 1024)
    throw new Error('The save has an impossible map size');
  const demand = save.demand;
  if (
    typeof demand !== 'object' ||
    demand === null ||
    ![demand.residential, demand.commercial, demand.industrial].every(isWholeNumber)
  )
    throw new Error("The save's demand is malformed");
  if (typeof save.layers !== 'object' || save.layers === null)
    throw new Error('The save has no layers');
  if (save.version >= 3) {
    if (!isWholeNumber(save.taxRate) || !isWholeNumber(save.monthsInDebt))
      throw new Error("The save's budget is malformed");
    if (!isBudget(save.lastBudget)) throw new Error("The save's budget is malformed");
  }
  if (save.version >= 4) {
    if (!isGameMode(save.mode)) throw new Error("The save's game mode is unknown");
    const options = save.options;
    if (
      typeof options !== 'object' ||
      options === null ||
      typeof options.disasters !== 'boolean' ||
      typeof options.monster !== 'boolean'
    )
      throw new Error("The save's city options are malformed");
    if (!isWholeNumber(save.nextDisasterId) || save.nextDisasterId < 1)
      throw new Error("The save's disasters are malformed");
    if (!Array.isArray(save.disasters) || !save.disasters.every(isDisaster))
      throw new Error("The save's disasters are malformed");
    if (save.scenario !== null && !isScenarioState(save.scenario))
      throw new Error("The save's scenario is malformed");
  }
  return save as SaveFile;
}

const PHASES = new Set(['warning', 'impact', 'recovery']);
const STATUSES = new Set(['active', 'won', 'lost']);

function isDisaster(value: unknown): value is ActiveDisaster {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Partial<ActiveDisaster>;
  return (
    [d.id, d.ticksLeft, d.x, d.y, d.tx, d.ty].every(isWholeNumber) &&
    typeof d.type === 'string' &&
    (DISASTER_IDS as readonly string[]).includes(d.type) &&
    typeof d.phase === 'string' &&
    PHASES.has(d.phase)
  );
}

function isScenarioState(value: unknown): value is ScenarioState {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<ScenarioState>;
  return (
    typeof s.id === 'string' &&
    typeof s.status === 'string' &&
    STATUSES.has(s.status) &&
    isWholeNumber(s.endedAtMonth)
  );
}

/** Brings a save of any known version up to `SAVE_VERSION`. */
export function migrateSave(save: SaveFile): SaveFile {
  let current = save;
  while (current.version < SAVE_VERSION) {
    const migrate = MIGRATIONS[current.version];
    if (!migrate) throw new Error(`No save migration from version ${current.version}`);
    current = migrate(current);
  }
  return current;
}

/** Rebuilds a world from a save, migrating it first. Throws on a malformed or newer save. */
export function loadWorld(raw: SaveFile): World {
  const save = migrateSave(validateSave(raw));
  const world = createWorld(save.width, save.height, save.seed);
  world.tick = save.tick;
  world.funds = save.funds;
  world.taxRate = save.taxRate ?? TAX.defaultRate;
  world.monthsInDebt = save.monthsInDebt ?? 0;
  world.lastBudget = save.lastBudget ?? EMPTY_BUDGET;
  world.mode = save.mode ?? GameMode.Standard;
  world.options = { ...(save.options ?? DEFAULT_CITY_OPTIONS) };
  world.disasters = cloneDisasters(save.disasters ?? []);
  world.nextDisasterId = save.nextDisasterId ?? 1;
  world.scenario = save.scenario ? { ...save.scenario } : null;
  Object.assign(world.demand, save.demand);
  const count = save.width * save.height;
  for (const name of LAYER_NAMES) {
    const text = save.layers[name];
    if (typeof text !== 'string') throw new Error(`Save is missing the ${name} layer`);
    world[name].set(decodeLayer(name, text, count));
  }
  return world;
}

/** The save as a JSON string, and back. */
export function serialiseSave(world: World): string {
  return JSON.stringify(saveWorld(world));
}

export function deserialiseSave(text: string): World {
  return loadWorld(JSON.parse(text) as SaveFile);
}
