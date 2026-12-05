/**
 * Wires everything together on the main thread: the Pixi application, the simulation worker,
 * the tile mirror fed by worker diffs, the world view, input and the UI store.
 */
import { Application, type Spritesheet } from 'pixi.js';
import { AtlasStreamer } from './render/atlas';
import { DEFAULT_MAP_SIZE, ECONOMY, TAX, type MapSize } from './sim/balance';
import { AudioEngine } from './audio/engine';
import { ambienceFor, effectForCommand, effectForNotification, type Volumes } from './audio/select';
import { loadVolumes, saveVolumes } from './audio/settings';
import { scenarioById } from './data/scenarios';
import { buildKeymap } from './input/keymap';
import type { DisasterTypeId } from './data/disasters';
import { validateSave } from './save/snapshot';
import {
  loadSettings,
  markTutorialDone,
  reducedMotionFlag,
  saveSettings,
  tutorialDone,
  type Settings,
} from './ui/settings';
import { applyAppearance } from './ui/appearance';
import { cityOverview, recordSample, type CityOverview } from './ui/overview';
import { currentStep, TUTORIAL_STEPS, type TutorialFacts } from './ui/tutorial';
import { parseSetup, setupParams, type CitySetupParams } from './ui/cityLink';
import { AutosaveSchedule } from './save/autosave';
import type { Command } from './sim/commands';
import { toSeed, type Seed } from './sim/rng';
import { isMapSize } from './sim/systems/terrain';
import { seasonAt, shiftSeason, SEASONS, type Season, type Speed } from './sim/tick';
import {
  cloneWorld,
  createWorld,
  DEFAULT_CITY_OPTIONS,
  Density,
  EMPTY_BUDGET,
  GameMode,
  isGameMode,
  Terrain,
  Zone,
  type CityOptions,
  type LayerName,
  type TilePos,
} from './sim/world';
import { REFERENCE_CITY } from './render/debug/referenceCity';
import { nearestWalkableTile } from './explore/pin';
import { loadLook, type ExplorerLook } from './explore/look';
import type { Notification } from './sim/systems/notifications';
import { HEATMAP_IDS, type HeatmapId } from './render/heatmap';
import { compressSave, decompressSave } from './save/compress';
import { saveFileName, SAVE_FILE_TYPE } from './save/file';
import type { SaveFile } from './save/snapshot';
import {
  AUTOSAVE_ID,
  createSaveStore,
  newSlotId,
  type SaveStore,
  type SlotMeta,
} from './save/storage';
import { bridgeIdsFor, type BridgeId, type NetworkId } from './data/transport';
import { InputController, type InputTarget } from './input/controller';
import { DEPTH_SCENE_BUILDINGS, DEPTH_SCENE_SIZE } from './render/debug/depthScene';
import { turned, type Rotation } from './render/orientation';
import { WorldView } from './render/worldView';
import {
  createStore,
  DEFAULT_BRIDGES,
  EMPTY_NETWORK,
  isNetworkTool,
  MAX_NOTIFICATIONS,
  redoAvailable,
  undergroundAfterPicking,
  undoAvailable,
  type Dialog,
  type GameState,
  type PinState,
  type Scene,
  type Tool,
} from './ui/store';
import { describeTile } from './ui/query';
import { relatedTiles } from './ui/showMe';
import { SPOTLIGHT_MS } from './render/spotlight';
import { problemTitle, tipFor, type BuildProblem } from './ui/guidance';
import { layout, updateLayout } from './ui/layout';
import { adviceLevel, visibleAdvice, type DismissedAdvice } from './ui/advice';
import type { Advice, AdviceTopic } from './sim/systems/advisors';

/** How many "can't build here" messages the information panel keeps, newest first. */
const MAX_PROBLEMS = 10;
import { SimClient } from './worker/client';
import { encodeFullWorld } from './worker/diff';
import { TileMirror } from './worker/mirror';
import type { SimEvent, SimStats } from './worker/protocol';

/** Dev-only scenes are available in dev builds and PR previews, never in production. */
export const DEV_SCENES_ENABLED =
  import.meta.env.DEV || import.meta.env['VITE_DEV_SCENES'] === 'true';

export interface StartOptions {
  readonly seed: Seed;
  readonly size: MapSize;
  readonly scene: Scene;
  /** False when the URL had no seed: the game then offers to continue the autosaved city. */
  readonly seedGiven: boolean;
  /** Standard or Sandbox, and the disaster options, from the new-city dialog or a shared link. */
  readonly mode: GameMode;
  readonly options: CityOptions;
  /** A Scenario id, when one was picked (its own map and funds are used). */
  readonly scenario: string | null;
  /** "Create City": the city is laid out from the Seed as it is founded (ADR-0015). */
  readonly planned: boolean;
}

export function optionsFromUrl(search: string): StartOptions {
  const params = new URLSearchParams(search);
  const seedParam = Number(params.get('seed'));
  const sizeParam = Number(params.get('size'));
  const sceneParam = params.get('scene');
  const scene: Scene =
    sceneParam === 'reference'
      ? 'reference'
      : DEV_SCENES_ENABLED && sceneParam === 'depth'
        ? 'depth'
        : 'game';
  const { mode, options, scenario, planned } = parseSetup(params);
  const seedGiven = params.has('seed') && Number.isFinite(seedParam);
  if (scene === 'reference')
    return {
      seed: toSeed(REFERENCE_CITY.seed),
      size: REFERENCE_CITY.size,
      scene,
      seedGiven: true,
      mode: GameMode.Sandbox,
      options: { disasters: false, monster: false },
      scenario: null,
      planned: false,
    };
  return {
    seed: seedGiven ? toSeed(seedParam) : toSeed(Date.now() ^ (Math.random() * 0x7fffffff)),
    size: isMapSize(sizeParam) ? sizeParam : DEFAULT_MAP_SIZE,
    scene,
    seedGiven: seedGiven || scenario !== null,
    mode,
    options,
    scenario,
    planned,
  };
}

/** Read-only hooks for the Playwright smoke test and debugging in the console. */
export interface DebugHooks {
  readonly ready: boolean;
  roadCount(): number;
  terrainAt(x: number, y: number): number;
  /** Count of tiles with this value in a Layer of the main-thread mirror. */
  countTiles(layer: LayerName, value: number): number;
  /** Trains, buses, planes and the chaos monster being drawn (decoration only). */
  vehicles(): {
    trains: number;
    planes: number;
    buses: number;
    traffic: number;
    models: string[];
    monster: boolean;
  };
  /**
   * People on the pavements (decoration only): how many are planned and drawn, whether their atlas
   * has streamed in, and how many differently dressed people there are.
   */
  people(): { count: number; shown: number; ready: boolean; looks: number };
  /** Zooms the map to a level (0 furthest out). */
  zoomTo(level: number): void;
  /** Effect particles alive now. */
  particles(): number;
  /** A Layer value from the main-thread mirror (for the e2e tests). */
  layerAt(layer: LayerName, x: number, y: number): number;
  /** Buildings drawn, and Buildings showing unpowered or unwatered badges. */
  buildingCount(): number;
  indicators(): { origin: number; power: boolean; water: boolean }[];
  zoneAt(x: number, y: number): number;
  buildingAt(x: number, y: number): number;
  tileToViewport(x: number, y: number): { px: number; py: number };
  readonly mapSize: { width: number; height: number };
  readonly state: GameState;
  groundStats(): unknown;
  /** Heatmap chunks drawn (for the e2e test). */
  heatmapShown(): HeatmapId | null;
  /** Centres the camera on a tile (for the e2e tests). */
  centreOn(x: number, y: number): void;
  /** Turns the map by quarter turns clockwise (negative is anticlockwise). */
  rotate(turns: number): void;
  /** What "Show me" spotlights now: the tiles under the arrow, and the others outlined. */
  spotlight(): { shown: TilePos[]; outlined: TilePos[] };
  /** True while the underground view's pipes and cables are drawn. */
  undergroundShown(): boolean;
  /** Zoned tiles shaded for having no power, no water or neither. */
  unservedZones(): { x: number; y: number; power: boolean; water: boolean }[];
  /** Explore's state while exploring, else null (ADR-0014). */
  explore(): import('./explore/session').ExploreDebug | null;
  /** GPU resources still alive when the last Explore visit ended, and how many visits there were. */
  exploreExits(): {
    memory: { geometries: number; textures: number; buffers: number } | null;
    visits: number;
  };
  /**
   * Puts the Explorer on a tile facing along `yaw` (radians, 0 = +y), the camera at `pitch`; on
   * the floor of the Tunnel under the tile when `underground` is set and there is one.
   */
  exploreTeleport(x: number, y: number, yaw: number, pitch?: number, underground?: boolean): void;
  /**
   * Puts the Explorer beside the nearest parked vehicle (one whose model id starts `model`, when
   * given), parked emergency vehicle or train; false when there is none.
   */
  exploreStandBeside(kind: 'parked' | 'emergency' | 'train', model?: string): boolean;
  /** Takes the Explorer into the room inside a Building with `frame`; false when it has none. */
  exploreRoom(frame: string): boolean;
  /** Inside a room, stands the Explorer where they can use a spot of `kind` (`dance`, `sit`...). */
  exploreToSpot(kind: string): boolean;
  /** Puts the Explorer at the boarding point of the nearest ride of `kind` (`wheel`, `coaster`...). */
  exploreStandAtRide(kind: string): boolean;
  /** Stands the Explorer beside the nearest animal of `species` (`horse`, `duck`...). */
  exploreStandByAnimal(species: string): boolean;
  /** Opens Explore on a tile, as dropping the Explorer pin there does. */
  exploreAt(x: number, y: number): Promise<void>;
  /** Turns the Explore camera: yaw (radians, 0 = +y), pitch, and its distance behind (metres). */
  exploreLook(yaw: number, pitch: number, distance?: number): void;
  /** A hash of the city's save as the simulation would write it now (the city, not the UI). */
  saveHash(): Promise<string>;
}

declare global {
  interface Window {
    __cityBuilder?: DebugHooks;
  }
}

export class Game implements InputTarget {
  readonly store = createStore<GameState>({
    scene: 'game',
    ready: false,
    seed: 0,
    size: DEFAULT_MAP_SIZE,
    tick: 0,
    speed: 'paused',
    canUndo: false,
    canRedo: false,
    population: 0,
    jobs: 0,
    history: [],
    demand: { residential: 0, commercial: 0, industrial: 0 },
    power: EMPTY_NETWORK,
    water: EMPTY_NETWORK,
    funds: ECONOMY.startingFunds,
    upkeep: 0,
    taxRate: TAX.defaultRate,
    projectedBudget: EMPTY_BUDGET,
    lastBudget: EMPTY_BUDGET,
    monthsInDebt: 0,
    bankrupt: false,
    mode: GameMode.Standard,
    options: { ...DEFAULT_CITY_OPTIONS },
    disasters: [],
    scenario: null,
    advice: [],
    adviceHidden: 0,
    settings: loadSettings(),
    tutorial: null,
    pendingImport: null,
    cityName: '',
    dropActive: false,
    referenceReady: false,
    notifications: [],
    heatmap: null,
    rotation: 0,
    density: Density.Low,
    dialog: null,
    slots: [],
    saveStatus: null,
    saveError: null,
    saving: false,
    tool: 'query',
    toolHint: null,
    toolCost: null,
    bridges: DEFAULT_BRIDGES,
    levelCrossings: true,
    edgeScroll: loadSettings().edgeScroll,
    seeThrough: false,
    seasonShift: 0,
    underground: false,
    spotlit: null,
    problems: [],
    hovered: null,
    queried: null,
    query: null,
    error: null,
    explore: null,
    pin: null,
    explorerPanel: false,
  });
  private app: Application | null = null;
  private hostObserver: ResizeObserver | null = null;
  private client: SimClient | null = null;
  private viewRef: WorldView | null = null;
  /** The rotation a turn in progress is loading sprites for, or null when none is. */
  private rotationTarget: Rotation | null = null;
  private mirrorRef: TileMirror | null = null;
  private input: InputController | null = null;
  private sheet: Spritesheet | null = null;
  private readonly atlas = new AtlasStreamer(`${import.meta.env.BASE_URL}atlas/`);
  private tickerFn: ((ticker: { deltaMS: number }) => void) | null = null;
  private saves: SaveStore | null = null;
  private nextSnapshotId = 1;
  private readonly snapshots = new Map<number, (save: SaveFile) => void>();
  private pendingLoad: { resolve: () => void; reject: (error: Error) => void } | null = null;
  private readonly autosaves = new AutosaveSchedule();
  private readonly audio = new AudioEngine({ volumes: loadVolumes() });
  private volumes: Volumes = loadVolumes();
  /** The advisors' latest advice, before the player's dismissals are taken out. */
  private allAdvice: readonly Advice[] = [];
  /** Advice the player dismissed, by topic (see `ui/advice.ts`). */
  private dismissedAdvice: DismissedAdvice = new Map();
  /** The file waiting for the player to confirm an import (dropped or picked). */
  private importing: SaveFile | null = null;
  private setup: StartOptions | null = null;
  /**
   * True while the city on screen is the Planned city this page founded, so its share link says
   * so. A save holds no "planned" flag (ADR-0015), so a loaded city is shared as an ordinary one.
   */
  private planned = false;

  get view(): WorldView {
    if (!this.viewRef) throw new Error('World view not ready');
    return this.viewRef;
  }

  private overviewCache: { mirror: TileMirror; version: number; value: CityOverview } | null = null;

  /** What the city is made of, for the Overview; null until a city is running. */
  cityOverview(): CityOverview | null {
    const mirror = this.mirrorRef;
    if (!mirror) return null;
    const cache = this.overviewCache;
    if (cache?.mirror === mirror && cache.version === mirror.version) return cache.value;
    const value = cityOverview(mirror.tiles);
    this.overviewCache = { mirror, version: mirror.version, value };
    return value;
  }

  get mirror(): TileMirror {
    if (!this.mirrorRef) throw new Error('Tile mirror not ready');
    return this.mirrorRef;
  }

  state(): GameState {
    return this.store.get();
  }

  async start(host: HTMLElement, options: StartOptions): Promise<void> {
    this.setup = options;
    this.store.update({ seed: options.seed, size: options.size, scene: options.scene });
    // The welcome page shows straight away, while the map loads and generates behind it.
    if (options.scene === 'game' && !options.seedGiven && this.store.get().settings.showIntro)
      this.store.update({ dialog: 'intro' });
    this.applySettings(this.store.get().settings);
    this.listenForAudioUnlock();
    this.listenForDrops(host);
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: '#20303a',
      antialias: false,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });
    this.app = app;
    // The map's host shrinks and grows with the window and when the tool menu docks beside it;
    // Pixi only listens for window resizes, so the host is watched as well.
    if (typeof ResizeObserver === 'function') {
      this.hostObserver = new ResizeObserver(() => app.queueResize());
      this.hostObserver.observe(host);
    }
    app.canvas.setAttribute('data-testid', 'world-canvas');
    host.appendChild(app.canvas);
    this.sheet = await this.atlas.start();

    if (options.scene === 'depth') this.startDepthScene();
    else this.startSimulation(options);
  }

  /** The save slots store, opened on first use. */
  private get saveStore(): SaveStore {
    this.saves ??= createSaveStore();
    return this.saves;
  }

  private startSimulation(options: StartOptions): void {
    const client = new SimClient({
      ready: ({ width, height, seed, tiles, stats }) => {
        const mirror = new TileMirror(width, height, seed);
        mirror.applyDiff(tiles);
        this.detachView();
        this.attachView(mirror);
        // A different city: its advice starts with nothing dismissed.
        this.dismissedAdvice = new Map();
        this.store.update({ history: [] });
        this.applyStats(stats);
        this.store.update({
          ready: true,
          seed,
          size: width as MapSize,
          queried: null,
          query: null,
          notifications: [],
        });
        this.viewRef?.heatmap.setHeatmap(this.store.get().heatmap);
        this.applySettings(this.store.get().settings);
        if (stats.bankrupt) this.openDialog('bankrupt');
        if (this.setup?.scene === 'reference' && !this.referenceBuilt) this.buildReferenceCity();
        this.pendingLoad?.resolve();
        this.pendingLoad = null;
      },
      diff: (tiles, stats, events) => {
        if (tiles && this.mirrorRef && this.viewRef)
          this.viewRef.tilesChanged(this.mirrorRef.applyDiff(tiles));
        this.applyStats(stats);
        this.handleEvents(events);
        this.refreshQuery();
        this.updateTutorial();
        if (this.referencePending > 0) {
          this.referencePending -= 1;
          // The people stream in after first play; the reference city waits for them, so its
          // screenshots never depend on when they arrive.
          if (this.referencePending === 0)
            void this.atlas
              .loadPeople(window.devicePixelRatio > 1 ? 2 : 1)
              .then(() => this.store.update({ referenceReady: true }));
        }
      },
      snapshot: (id, save) => {
        this.snapshots.get(id)?.(save);
        this.snapshots.delete(id);
      },
      loadFailed: (reason) => {
        this.pendingLoad?.reject(new Error(reason));
        this.pendingLoad = null;
      },
      rejected: (reason) => console.warn(`Simulation rejected a message: ${reason}`),
    });
    this.client = client;
    this.planned = options.planned;
    client.init(options.seed, options.size, {
      mode: options.mode,
      options: options.options,
      ...(options.scenario !== null && { scenario: options.scenario }),
      ...(options.planned && { planned: true }),
    });
    this.watchVisibility();
    if (options.scene === 'reference') return;
    // A first-time player gets the guide, unless they are offered their autosaved city instead.
    const firstCity = (): void => {
      if (!tutorialDone() && options.scenario === null) this.startTutorial();
    };
    if (!options.seedGiven)
      void this.offerToContinue().then((offered) => {
        // The welcome page starts the guide itself, when the player leaves it for a new city.
        if (!offered && this.store.get().dialog !== 'intro') firstCity();
      });
    else firstCity();
  }

  private handleEvents(events: readonly SimEvent[]): void {
    const raised: Notification[] = [];
    for (const event of events) {
      if (event.type === 'notification') raised.push(event.notification);
      else if (event.type === 'bankrupt') this.openDialog('bankrupt');
      else if (event.type === 'commandResult') this.commandSettled(event.id, event.changed);
      else if (event.type === 'monthEnded' && this.autosaves.monthEnded()) void this.autosave();
    }
    if (raised.length > 0) {
      const loudest = raised.find((n) => n.key.endsWith(':impact')) ?? raised[0]!;
      this.audio.play(effectForNotification(loudest));
      const feed = [...raised.reverse(), ...this.store.get().notifications];
      this.store.update({ notifications: feed.slice(0, MAX_NOTIFICATIONS) });
    }
  }

  /** Dev-only scene: a flat map with placeholder buildings in tricky overlaps, no simulation. */
  private startDepthScene(): void {
    const world = createWorld(DEPTH_SCENE_SIZE, DEPTH_SCENE_SIZE, 0);
    world.terrain.fill(Terrain.Grass);
    const mirror = new TileMirror(world.width, world.height, 0);
    mirror.applyDiff(encodeFullWorld(world));
    this.attachView(mirror);
    this.view.addBuildings(DEPTH_SCENE_BUILDINGS);
    this.view.camera.zoomToLevel(1);
    this.store.update({ ready: true, tool: 'pan', seeThrough: true, edgeScroll: false });
  }

  private attachView(mirror: TileMirror): void {
    const app = this.app;
    const sheet = this.sheet;
    if (!app || !sheet) throw new Error('Renderer not initialised');
    this.mirrorRef = mirror;
    const view = new WorldView(app.renderer, sheet, mirror);
    this.viewRef = view;
    // A city always opens unturned (ADR-0010).
    this.rotationTarget = null;
    this.store.update({ rotation: 0 });
    void this.atlas.releaseViews(0);
    view.setSeason(this.shownSeason(this.store.get().tick));
    app.stage.addChild(view.root);
    view.camera.setViewport(app.screen.width, app.screen.height);
    app.renderer.on('resize', (width: number, height: number) =>
      view.camera.setViewport(width, height),
    );
    this.input = new InputController(app.canvas, this);
    this.tickerFn = (ticker) => {
      const dt = ticker.deltaMS;
      this.input?.update(dt);
      view.camera.update(dt);
      const state = this.store.get();
      const pointerWorld = state.hovered ? this.cursorWorld() : null;
      view.render(pointerWorld, state.hovered, state.seeThrough, state.underground);
    };
    app.ticker.add(this.tickerFn);
    this.atlas.streamAfterFirstPlay(() => this.viewRef?.camera.zoom ?? 1);
    this.installDebugHooks();
  }

  /** Tears down the view of the previous city before a loaded one replaces it. */
  private detachView(): void {
    if (!this.viewRef) return;
    if (this.tickerFn) this.app?.ticker.remove(this.tickerFn);
    this.tickerFn = null;
    this.input?.destroy();
    this.input = null;
    this.viewRef.destroy();
    this.viewRef = null;
    this.mirrorRef = null;
  }

  private lastCursor: { px: number; py: number } | null = null;
  /** Guide steps the player has moved on from with Next or Skip step (see `tutorial.ts`). */
  private readonly tutorialAcknowledged = new Set<string>();

  private cursorWorld(): { sx: number; sy: number } | null {
    return this.lastCursor
      ? this.view.camera.screenToWorld(this.lastCursor.px, this.lastCursor.py)
      : null;
  }

  private applyStats(stats: SimStats): void {
    this.store.update({
      tick: stats.tick,
      speed: stats.speed,
      canUndo: stats.canUndo,
      canRedo: stats.canRedo,
      population: stats.population,
      jobs: stats.jobs,
      history: recordSample(this.store.get().history, stats.tick, stats.population, stats.jobs),
      demand: stats.demand,
      power: stats.power,
      water: stats.water,
      funds: stats.funds,
      upkeep: stats.upkeep,
      taxRate: stats.taxRate,
      projectedBudget: stats.projectedBudget,
      lastBudget: stats.lastBudget,
      monthsInDebt: stats.monthsInDebt,
      bankrupt: stats.bankrupt,
      mode: stats.mode,
      options: stats.options,
      disasters: stats.disasters,
      scenario: stats.scenario,
      ...this.showAdvice(stats.advice),
    });
    this.viewRef?.setDisasters(stats.disasters);
    this.viewRef?.setSeason(this.shownSeason(stats.tick));
    // The mirror's copy of the mode lets previews know that Sandbox unlocks everything.
    if (this.mirrorRef) this.mirrorRef.tiles.mode = stats.mode;
    // In Explore the ambience follows the Explorer's surroundings instead (#116).
    if (!this.exploring) this.audio.setAmbience(ambienceFor(stats.population, stats.disasters));
  }

  /** Re-reads the queried tile from the mirror, so the query panel stays live. */
  private refreshQuery(): void {
    const tile = this.store.get().queried;
    if (!tile || !this.mirrorRef) return;
    const { heatmap } = this.store.get();
    this.store.update({ query: describeTile(this.mirrorRef.tiles, tile.x, tile.y, heatmap) });
  }

  private installDebugHooks(): void {
    const { store } = this;
    const mirror = this.mirror;
    const view = this.view;
    window.__cityBuilder = {
      get ready() {
        return store.get().ready;
      },
      roadCount: () => mirror.tiles.road.reduce((sum, value) => sum + value, 0),
      terrainAt: (x, y) => mirror.terrainAt(x, y),
      countTiles: (layer, value) => {
        let count = 0;
        for (const v of mirror.tiles[layer]) if (v === value) count += 1;
        return count;
      },
      vehicles: () => ({
        trains: view.vehicles.trainCount,
        planes: view.vehicles.planeCount,
        buses: view.vehicles.busCount,
        traffic: view.vehicles.trafficCount,
        models: view.vehicles.models,
        monster: view.vehicles.monsterShown,
      }),
      people: () => ({
        count: view.people.count,
        shown: view.people.shownCount,
        ready: view.people.ready,
        looks: new Set(view.people.looks.map((l) => JSON.stringify(l))).size,
      }),
      zoomTo: (level) => view.camera.zoomToLevel(level),
      particles: () => view.effects.count,
      buildingCount: () => [...view.objects.lotOrigins()].length,
      indicators: () => view.indicators.entries(),
      zoneAt: (x, y) => mirror.zoneAt(x, y),
      layerAt: (layer, x, y) => mirror.tiles[layer][mirror.index(x, y)]!,
      buildingAt: (x, y) => mirror.buildingAt(x, y),
      // In window coordinates: the map can start right of the window's edge (the docked tools).
      tileToViewport: (x, y) => {
        const { px, py } = view.tileToViewport(x, y);
        const canvas = this.app?.canvas.getBoundingClientRect();
        return { px: px + (canvas?.left ?? 0), py: py + (canvas?.top ?? 0) };
      },
      mapSize: { width: mirror.width, height: mirror.height },
      get state() {
        return store.get();
      },
      groundStats: () => view.ground.stats,
      heatmapShown: () => view.heatmap.heatmap,
      centreOn: (x, y) => view.showTile(x, y),
      rotate: (turns) => this.rotate(turns),
      spotlight: () => ({
        shown: [...view.spotlight.shown],
        outlined: [...view.spotlight.outlined],
      }),
      undergroundShown: () => view.underground.container.visible,
      explore: () => this.exploreSession?.debug() ?? null,
      exploreExits: () => ({ memory: this.lastExploreMemory, visits: this.exploreVisits }),
      exploreTeleport: (x, y, yaw, pitch, underground) =>
        this.exploreSession?.teleport(x, y, yaw, pitch, underground),
      exploreAt: (x, y) => this.enterExplore({ x, y }),
      exploreStandBeside: (kind, model) => this.exploreSession?.standBeside(kind, model) ?? false,
      exploreStandAtRide: (kind) => this.exploreSession?.standAtRide(kind) ?? false,
      exploreStandByAnimal: (species) => this.exploreSession?.standByAnimal(species) ?? false,
      exploreRoom: (frame) => this.exploreSession?.enterRoom(frame) ?? false,
      exploreToSpot: (kind) => this.exploreSession?.standAtSpot(kind) ?? false,
      exploreLook: (yaw, pitch, distance) => this.exploreSession?.aim(yaw, pitch, distance),
      saveHash: async () => {
        const save = await this.snapshot();
        const bytes = new TextEncoder().encode(JSON.stringify(save));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      },
      unservedZones: () =>
        view.unserved.entries().map(({ index, power, water }) => ({
          x: index % mirror.width,
          y: Math.floor(index / mirror.width),
          power,
          water,
        })),
    };
  }

  // InputTarget ------------------------------------------------------------------------------

  setHovered(tile: TilePos | null): void {
    // While the Explorer pin is on its way to the map, the highlight is the tile under the pin.
    const pin = this.store.get().pin;
    if (pin) tile = pin.tile;
    const current = this.store.get().hovered;
    if (current?.x === tile?.x && current?.y === tile?.y) return;
    this.store.update({ hovered: tile });
  }

  /** Remembers the cursor in viewport pixels (for the see-through fade). */
  setCursor(point: { px: number; py: number } | null): void {
    this.lastCursor = point;
    const shown = this.cursor.get().point;
    if (shown?.px !== point?.px || shown?.py !== point?.py) this.cursor.set({ point });
  }

  /**
   * The cursor over the map in viewport pixels, for the hint that follows it. A store of its own,
   * so moving the mouse does not refresh the rest of the HUD.
   */
  readonly cursor = createStore<{ point: { px: number; py: number } | null }>({ point: null });

  setTool(tool: Tool): void {
    this.store.update({
      tool,
      underground: undergroundAfterPicking(tool, this.store.get().underground),
    });
  }

  /**
   * Shows or hides the underground (ADR-0011). A tool that only works in the view being left goes
   * back to the pan tool.
   */
  toggleUnderground(): void {
    const { underground, tool } = this.store.get();
    const next = !underground;
    const keeps = undergroundAfterPicking(tool, next) === next;
    this.store.update({ underground: next, ...(!keeps && { tool: 'pan' as const }) });
  }

  setToolHint(hint: string | null): void {
    this.store.update({ toolHint: hint });
  }

  setToolCost(cost: number | null): void {
    this.store.update({ toolCost: cost });
  }

  /**
   * Adds a "can't build here" message to the information panel: what was tried, why it built
   * nothing, and how to fix it. The panel opens by itself unless the player turned that off; the
   * newest `MAX_PROBLEMS` messages are kept until dismissed.
   */
  reportProblem(tool: Tool, problem: string): void {
    const entry: BuildProblem = {
      id: this.nextProblemId++,
      title: problemTitle(tool),
      problem,
      tip: tipFor(tool, problem),
      tick: this.store.get().tick,
    };
    // The same message again replaces the old one rather than stacking.
    const others = this.store
      .get()
      .problems.filter((p) => p.problem !== problem || p.title !== entry.title);
    this.store.update({ problems: [entry, ...others].slice(0, MAX_PROBLEMS) });
    this.audio.play('error');
    if (layout.get().infoAutoOpen && !layout.get().infoOpen) updateLayout({ infoOpen: true });
  }

  dismissProblem(id: number): void {
    const problems = this.store.get().problems.filter((p) => p.id !== id);
    if (problems.length !== this.store.get().problems.length) this.store.update({ problems });
  }

  clearProblems(): void {
    this.store.update({ problems: [] });
  }

  private nextProblemId = 1;

  /** Picks the Bridge type the network tools build over water and other networks. */
  setBridge(network: NetworkId, bridge: BridgeId): void {
    this.store.update({ bridges: { ...this.store.get().bridges, [network]: bridge } });
  }

  cycleBridge(step: -1 | 1): void {
    const { tool, bridges } = this.store.get();
    if (!isNetworkTool(tool)) return;
    const ids = bridgeIdsFor(tool);
    const next = (ids.indexOf(bridges[tool]) + step + ids.length) % ids.length;
    this.setBridge(tool, ids[next]!);
  }

  toggleLevelCrossings(): void {
    this.store.update({ levelCrossings: !this.store.get().levelCrossings });
  }

  query(tile: TilePos): void {
    this.store.update({ queried: tile });
    this.refreshQuery();
  }

  closeQuery(): void {
    this.store.update({ queried: null, query: null });
  }

  setSpeed(speed: Speed): void {
    this.client?.setSpeed(speed);
  }

  togglePause(): void {
    const { speed } = this.store.get();
    this.setSpeed(speed === 'paused' ? (this.resumeSpeed ?? '1x') : 'paused');
    if (speed !== 'paused') this.resumeSpeed = speed;
  }

  private resumeSpeed: Speed | null = null;

  undo(): void {
    if (undoAvailable(this.store.get())) this.client?.undo();
  }

  redo(): void {
    if (redoAvailable(this.store.get())) this.client?.redo();
  }

  /** The season the map is drawn in on `tick`: the calendar's, moved on by the player's clicks. */
  shownSeason(tick: number): Season {
    return shiftSeason(seasonAt(tick), this.store.get().seasonShift);
  }

  /** Shows the map in the next season (a click on the season in the top bar); four go round. */
  nextSeason(): void {
    const seasonShift = (this.store.get().seasonShift + 1) % SEASONS.length;
    this.store.update({ seasonShift });
    this.viewRef?.setSeason(this.shownSeason(this.store.get().tick));
  }

  /** Shows the map in `season` from now on (the Overview's season buttons); time still moves it on. */
  setShownSeason(season: Season): void {
    const n = SEASONS.length;
    const calendar = SEASONS.indexOf(seasonAt(this.store.get().tick));
    const seasonShift = (((SEASONS.indexOf(season) - calendar) % n) + n) % n;
    this.store.update({ seasonShift });
    this.viewRef?.setSeason(this.shownSeason(this.store.get().tick));
  }

  toggleSeeThrough(): void {
    this.store.update({ seeThrough: !this.store.get().seeThrough });
  }

  toggleEdgeScroll(): void {
    this.store.update({ edgeScroll: !this.store.get().edgeScroll });
  }

  execute(command: Command): void {
    this.client?.execute(command);
    const effect = effectForCommand(command);
    if (effect) this.audio.play(effect);
  }

  executeOrExplain(command: Command, tool: Tool, problem: string): void {
    const id = this.nextCommandId++;
    this.awaiting.set(id, { command, tool, problem });
    this.client?.execute(command, id);
  }

  /** The simulation's answer to a Command sent by `executeOrExplain`. */
  private commandSettled(id: number, changed: boolean): void {
    const pending = this.awaiting.get(id);
    if (!pending) return;
    this.awaiting.delete(id);
    if (changed) {
      // The map on screen was behind: it did build, so it sounds like it.
      const effect = effectForCommand(pending.command);
      if (effect) this.audio.play(effect);
    } else {
      this.reportProblem(pending.tool, pending.problem);
    }
  }

  private nextCommandId = 1;
  /** Commands sent by `executeOrExplain`, waiting for the simulation's answer. */
  private readonly awaiting = new Map<number, { command: Command; tool: Tool; problem: string }>();

  // Budget, notifications and heatmaps ---------------------------------------------------------

  setTaxRate(rate: number): void {
    this.execute({ type: 'setTaxRate', rate });
  }

  setDensity(density: Density): void {
    this.store.update({ density });
  }

  setHeatmap(heatmap: HeatmapId | null): void {
    this.store.update({ heatmap });
    this.viewRef?.heatmap.setHeatmap(heatmap);
    this.refreshQuery();
  }

  cycleHeatmap(): void {
    const order: (HeatmapId | null)[] = [null, ...HEATMAP_IDS];
    const next = (order.indexOf(this.store.get().heatmap) + 1) % order.length;
    this.setHeatmap(order[next]!);
  }

  /** The advice the player has not dismissed; dismissals that no longer apply are dropped. */
  private showAdvice(advice: readonly Advice[]): {
    advice: readonly Advice[];
    adviceHidden: number;
  } {
    this.allAdvice = advice;
    const { shown, dismissed } = visibleAdvice(advice, this.dismissedAdvice);
    this.dismissedAdvice = dismissed;
    return { advice: shown, adviceHidden: dismissed.size };
  }

  /** Hides a piece of advice until it gets worse, or goes away and comes back. */
  dismissAdvice(topic: AdviceTopic): void {
    const advice = this.allAdvice.find((a) => a.topic === topic);
    if (!advice) return;
    this.dismissedAdvice = new Map(this.dismissedAdvice).set(topic, adviceLevel(advice.severity));
    this.store.update(this.showAdvice(this.allAdvice));
  }

  dismissNotification(id: number): void {
    const notifications = this.store.get().notifications.filter((n) => n.id !== id);
    this.store.update({ notifications });
  }

  clearNotifications(): void {
    this.store.update({ notifications: [] });
  }

  /**
   * Centres the camera on a notification's tile and spotlights what is there, so the player can
   * tell which Building it means.
   */
  showMe(tile: TilePos, notification?: Pick<Notification, 'id' | 'key'>): void {
    const others =
      notification && this.mirrorRef
        ? relatedTiles(this.mirrorRef.tiles, { key: notification.key, tile })
        : [];
    this.viewRef?.showMe(tile.x, tile.y, others);
    const id = notification?.id ?? null;
    this.store.update({ spotlit: id });
    // The feed's mark goes when the map's spotlight does.
    setTimeout(() => {
      if (this.store.get().spotlit === id) this.store.update({ spotlit: null });
    }, SPOTLIGHT_MS);
  }

  openDialog(dialog: Dialog): void {
    this.store.update({ dialog, saveError: null });
    if (dialog === 'saves') void this.refreshSlots();
  }

  closeDialog(): void {
    this.store.update({ dialog: null });
  }

  openBudget(): void {
    this.openDialog('budget');
  }

  openSaves(): void {
    this.openDialog('saves');
  }

  // Saving and loading -------------------------------------------------------------------------

  /** Asks the worker for a snapshot of the whole city. */
  private snapshot(): Promise<SaveFile> {
    const client = this.client;
    if (!client) return Promise.reject(new Error('No city is running'));
    const id = this.nextSnapshotId++;
    return new Promise((resolve) => {
      this.snapshots.set(id, resolve);
      client.requestSnapshot(id);
    });
  }

  /** Replaces the running city with a saved one. */
  private loadSave(save: SaveFile): Promise<void> {
    const client = this.client;
    if (!client) return Promise.reject(new Error('No city is running'));
    this.pendingLoad?.reject(new Error('Another city is being loaded'));
    return new Promise((resolve, reject) => {
      this.pendingLoad = { resolve, reject };
      this.planned = false;
      client.load(save);
    });
  }

  private meta(id: string, name: string, save: SaveFile): SlotMeta {
    const state = this.store.get();
    return {
      id,
      name,
      savedAt: Date.now(),
      tick: save.tick,
      population: state.population,
      funds: save.funds,
      seed: save.seed,
      size: save.width,
    };
  }

  async refreshSlots(): Promise<void> {
    try {
      this.store.update({ slots: await this.saveStore.list() });
    } catch (error) {
      this.store.update({ saveError: messageOf(error) });
    }
  }

  /** Runs a save or load step, showing progress and any error. */
  private async busy(work: () => Promise<void>): Promise<boolean> {
    this.store.update({ saving: true, saveError: null });
    try {
      await work();
      return true;
    } catch (error) {
      this.store.update({ saveError: messageOf(error) });
      return false;
    } finally {
      this.store.update({ saving: false });
    }
  }

  /** Saves the city into a slot: a new one, or `id` to overwrite it. */
  async saveToSlot(name: string, id: string = newSlotId()): Promise<boolean> {
    return this.busy(async () => {
      const save = await this.snapshot();
      const cityName = name.trim() || 'My city';
      await this.saveStore.write(this.meta(id, cityName, save), await compressSave(save));
      this.store.update({ saveStatus: `Saved ${clock()}`, cityName });
      await this.refreshSlots();
    });
  }

  async loadSlot(id: string): Promise<boolean> {
    return this.busy(async () => {
      const data = await this.saveStore.read(id);
      if (!data) throw new Error('That save no longer exists');
      await this.loadSave(await decompressSave(data));
      this.autosaves.reset();
      const slot = this.store.get().slots.find((s) => s.id === id);
      this.store.update({
        dialog: null,
        saveStatus: `Loaded ${clock()}`,
        cityName: slot && id !== AUTOSAVE_ID ? slot.name : this.store.get().cityName,
      });
    });
  }

  async deleteSlot(id: string): Promise<boolean> {
    if (id === AUTOSAVE_ID) return false;
    return this.busy(async () => {
      await this.saveStore.remove(id);
      await this.refreshSlots();
    });
  }

  /** Writes the autosave slot, unless nothing has happened since the last one. */
  async autosave(): Promise<void> {
    const { ready, scene, tick, bankrupt } = this.store.get();
    if (!ready || scene !== 'game' || bankrupt || !this.autosaves.shouldSave(tick)) return;
    try {
      const save = await this.snapshot();
      await this.saveStore.write(
        this.meta(AUTOSAVE_ID, 'Autosave', save),
        await compressSave(save),
      );
      this.store.update({ saveStatus: `Autosaved ${clock()}` });
    } catch (error) {
      console.warn('Autosave failed', error);
    }
  }

  private watchVisibility(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void this.autosave();
        this.audio.suspend();
      } else this.audio.resume();
    });
  }

  /**
   * With no seed in the URL, offers to continue the autosaved city, if there is one; true when it
   * was offered.
   */
  private async offerToContinue(): Promise<boolean> {
    try {
      const slots = await this.saveStore.list();
      if (!slots.some((s) => s.id === AUTOSAVE_ID)) return false;
      this.store.update({ slots });
      if (this.store.get().dialog === null) this.store.update({ dialog: 'continue' });
      return true;
    } catch (error) {
      console.warn('Could not read saved cities', error);
      return false;
    }
  }

  /** Downloads the city as a compressed save file. */
  async exportFile(): Promise<boolean> {
    return this.busy(async () => {
      const save = await this.snapshot();
      const bytes = await compressSave(save);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: SAVE_FILE_TYPE }));
      const link = document.createElement('a');
      link.href = url;
      link.download = saveFileName(save.seed, save.tick, this.store.get().cityName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.store.update({ saveStatus: `Exported ${clock()}` });
    });
  }

  /** Loads a city from a save file the player picked, after they confirm it. */
  async importFile(file: File): Promise<boolean> {
    return this.prepareImport(file);
  }

  zoomIn(): void {
    this.viewRef?.camera.zoomIn();
  }

  /**
   * Turns the map a number of quarter turns clockwise on screen (negative is anticlockwise),
   * keeping the point at the centre of the screen where it is. Four turns go all the way round.
   */
  rotate(turns: number): void {
    const view = this.viewRef;
    if (!view) return;
    // Presses while a view's frames are loading turn on from where that turn will end up.
    const target = turned(this.rotationTarget ?? view.rotation, turns);
    this.rotationTarget = target;
    void this.atlas
      .loadView(target)
      .then(() => {
        // A later press has asked for another view: that one applies when it has loaded.
        if (this.rotationTarget !== target || this.viewRef !== view) return;
        this.rotationTarget = null;
        view.setRotation(target);
        this.store.update({ rotation: target });
        void this.atlas.releaseViews(target);
      })
      .catch((error: unknown) => {
        if (this.rotationTarget === target) this.rotationTarget = null;
        console.error('Could not load the sprites for that view', error);
      });
  }

  zoomOut(): void {
    this.viewRef?.camera.zoomOut();
  }

  /**
   * Pans by a quarter of the viewport in one direction: the pan buttons' single-pointer
   * alternative to dragging the map (WCAG 2.5.7).
   */
  panStep(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    const camera = this.viewRef?.camera;
    if (!camera) return;
    camera.panBy((dx * window.innerWidth) / 4, (dy * window.innerHeight) / 4);
  }

  /** Opens the new-city dialog (mode, size, seed, disasters, or a Scenario). */
  newCity(): void {
    this.openDialog('newCity');
  }

  /** Starts a new city with these settings by reloading with new URL parameters. */
  startCity(setup: CitySetupParams): void {
    const url = new URL(window.location.href);
    url.search = '';
    for (const [key, value] of Object.entries(setupParams(setup))) url.searchParams.set(key, value);
    window.location.assign(url);
  }

  /** Starts a Scenario by reloading with its id in the URL. */
  startScenario(id: string): void {
    if (!scenarioById(id)) return;
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('scenario', id);
    window.location.assign(url);
  }

  /** A link that opens the same starting map: the seed, size, mode and options (or Scenario). */
  shareUrl(): string {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    const state = this.store.get();
    if (state.scenario) url.searchParams.set('scenario', state.scenario.id);
    else
      for (const [key, value] of Object.entries(
        setupParams({
          seed: state.seed,
          size: state.size,
          mode: state.mode,
          options: state.options,
          planned: this.planned,
        }),
      ))
        url.searchParams.set(key, value);
    return url.toString();
  }

  /** Copies the share link, and says whether it worked. */
  async share(): Promise<boolean> {
    const link = this.shareUrl();
    try {
      await navigator.clipboard.writeText(link);
      this.store.update({ saveStatus: 'Link copied: it opens this starting map' });
      return true;
    } catch {
      this.store.update({ saveStatus: `Share this link: ${link}` });
      return false;
    }
  }

  // Disasters ---------------------------------------------------------------------------------

  /** Switches random disasters and the chaos monster on or off. */
  setDisasterOptions(options: CityOptions): void {
    this.execute({ type: 'setOptions', disasters: options.disasters, monster: options.monster });
  }

  /** Starts a disaster now, from the disasters menu. */
  startDisaster(disaster: DisasterTypeId): void {
    this.execute({ type: 'startDisaster', disaster });
  }

  /** Pays to repair the failed power plant at `at` straight away. */
  repairPlant(at: TilePos): void {
    this.execute({ type: 'repairPlant', at });
  }

  openPanel(panel: 'advisors' | 'disasters' | 'settings'): void {
    this.openDialog(panel);
  }

  // Settings, audio and the guide --------------------------------------------------------------

  /** Applies and saves new settings. */
  updateSettings(patch: Partial<Settings>): void {
    const settings = { ...this.store.get().settings, ...patch };
    saveSettings(settings);
    this.store.update({ settings, edgeScroll: settings.edgeScroll });
    this.applySettings(settings);
  }

  private applySettings(settings: Settings): void {
    const root = document.documentElement;
    root.style.setProperty('--ui-scale', String(settings.uiScale / 100));
    applyAppearance(settings);
    const reduced = reducedMotionFlag(settings.reducedMotion);
    if (reduced === null) delete root.dataset['reducedMotion'];
    else root.dataset['reducedMotion'] = reduced ? 'on' : 'off';
    this.viewRef?.setReducedMotion(reduced);
    this.input?.setKeymap(buildKeymap(settings.keys));
  }

  get audioVolumes(): Volumes {
    return this.volumes;
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    saveVolumes(volumes);
    this.audio.setVolumes(volumes);
  }

  /**
   * Browsers only allow sound after the player interacts, so audio starts on the first one. Every
   * later click or key wakes it again if the browser has suspended it since (after a tab switch,
   * say, when a resume without a gesture can be refused): otherwise Explore's horn, siren and
   * engine would stay silent for good. Registered at start-up, so it runs before Explore's own key
   * handler, which stops each key it uses from going further.
   */
  private listenForAudioUnlock(): void {
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /** What the guide checks, read from the mirror and the stats. */
  private tutorialFacts(): TutorialFacts | null {
    const mirror = this.mirrorRef;
    if (!mirror) return null;
    const tiles = mirror.tiles;
    let roads = 0;
    let residentialZones = 0;
    let jobZones = 0;
    let poweredZones = 0;
    for (let i = 0; i < tiles.road.length; i++) {
      roads += tiles.road[i]!;
      const zone = tiles.zone[i];
      if (zone === Zone.Residential) {
        residentialZones += 1;
        if (tiles.powered[i] === 1) poweredZones += 1;
      } else if (zone === Zone.Commercial || zone === Zone.Industrial) jobZones += 1;
    }
    const state = this.store.get();
    return {
      roads,
      residentialZones,
      jobZones,
      powerSupply: state.power.supply,
      poweredZones,
      waterSupply: state.water.supply,
      running: state.speed !== 'paused',
      population: state.population,
      acknowledged: this.tutorialAcknowledged,
    };
  }

  private updateTutorial(): void {
    if (this.store.get().tutorial === null) return;
    const facts = this.tutorialFacts();
    if (!facts) return;
    const step = currentStep(facts);
    if (step) this.store.update({ tutorial: step.id });
    else this.finishTutorial();
  }

  /** Ends the guide (finished or closed) and remembers it, so it does not open by itself again. */
  finishTutorial(): void {
    markTutorialDone();
    this.store.update({ tutorial: null });
  }

  /** Moves on from the guide's current step (Next or Finish, or Skip step for a task). */
  acknowledgeTutorialStep(id: string): void {
    this.tutorialAcknowledged.add(id);
    this.updateTutorial();
  }

  /**
   * Leaves the welcome page for a new city (the one generated behind it), with the guided first
   * city for a first-time player.
   */
  startNewCity(): void {
    this.closeDialog();
    if (!tutorialDone() && this.setup?.scenario === null) this.startTutorial();
  }

  startTutorial(): void {
    this.tutorialAcknowledged.clear();
    this.store.update({ tutorial: TUTORIAL_STEPS[0]!.id });
    this.updateTutorial();
  }

  // Importing by drag and drop -----------------------------------------------------------------

  private listenForDrops(host: HTMLElement): void {
    const target = host.ownerDocument.body;
    const hasFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
    target.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (!this.store.get().dropActive) this.store.update({ dropActive: true });
    });
    target.addEventListener('dragleave', (e) => {
      if (e.relatedTarget === null) this.store.update({ dropActive: false });
    });
    target.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.store.update({ dropActive: false });
      const file = e.dataTransfer?.files[0];
      if (file) void this.prepareImport(file);
    });
  }

  /** Reads a save file and asks the player to confirm replacing the running city with it. */
  async prepareImport(file: File): Promise<boolean> {
    return this.busy(async () => {
      const save = validateSave(
        await decompressSave(new Uint8Array(await file.arrayBuffer())),
      ) as SaveFile;
      this.importing = save;
      this.store.update({
        dialog: 'import',
        pendingImport: {
          fileName: file.name,
          seed: save.seed,
          size: save.width,
          tick: save.tick,
          funds: save.funds,
          sandbox: isGameMode(save.mode) && save.mode === GameMode.Sandbox,
        },
      });
    });
  }

  /** Loads the file the player confirmed. */
  async confirmImport(): Promise<boolean> {
    const save = this.importing;
    if (!save) return false;
    return this.busy(async () => {
      await this.loadSave(save);
      this.importing = null;
      this.autosaves.reset();
      this.store.update({ dialog: null, pendingImport: null, saveStatus: `Imported ${clock()}` });
    });
  }

  cancelImport(): void {
    this.importing = null;
    this.store.update({ dialog: null, pendingImport: null });
  }

  // The reference city scene -------------------------------------------------------------------

  private referenceBuilt = false;
  private referencePending = 0;

  /**
   * The reference city (PRD §8 M6, decision 27): a fixed seed and command list that uses every
   * kind of sprite, run for a fixed number of Ticks, for the screenshot test.
   */
  private buildReferenceCity(): void {
    const client = this.client;
    if (!client) return;
    this.referenceBuilt = true;
    for (const command of REFERENCE_CITY.commands) client.execute(command);
    client.advance(REFERENCE_CITY.ticks);
    // One diff per command, plus one for the Ticks.
    this.referencePending = REFERENCE_CITY.commands.length + 1;
    const { x, y } = REFERENCE_CITY.camera;
    this.viewRef?.showTile(x, y);
    this.viewRef?.camera.zoomToLevel(REFERENCE_CITY.zoomLevel);
    this.store.update({ edgeScroll: false });
  }

  // Explore (ADR-0014) ------------------------------------------------------------------------

  private exploreSession: import('./explore/session').ExploreSession | null = null;
  private exploreHost: HTMLElement | null = null;
  /** The Speed to put the sim back to when the player leaves Explore. */
  private speedBeforeExplore: Speed | null = null;
  /** GPU resources still alive when the last visit ended (the e2e leak check wants none). */
  private lastExploreMemory: { geometries: number; textures: number; buffers: number } | null =
    null;
  private exploreVisits = 0;

  /** True while the player explores (or Explore is loading). */
  get exploring(): boolean {
    return this.store.get().explore !== null;
  }

  /** The city tile under a point on the page (the dragged Explorer pin), or null off the map. */
  tileAtClient(clientX: number, clientY: number): TilePos | null {
    const app = this.app;
    const view = this.viewRef;
    if (!app || !view) return null;
    const rect = app.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    if (px < 0 || py < 0 || px > rect.width || py > rect.height) return null;
    return view.pick(px, py);
  }

  /** The tile in the middle of the screen (a click on the pin starts there). */
  centreTile(): TilePos | null {
    const app = this.app;
    const view = this.viewRef;
    if (!app || !view) return null;
    return view.pick(app.screen.width / 2, app.screen.height / 2);
  }

  /** Shows the Explorer pin on its way to the map, highlighting the tile under it. */
  movePin(pin: PinState | null): void {
    this.store.update({ pin });
    this.setHovered(pin?.tile ?? null);
  }

  /** Moves the keyboard Explorer pin one tile (arrow keys), starting from the screen's middle. */
  stepPin(dx: number, dy: number): void {
    const pin = this.store.get().pin;
    const from = pin?.tile ?? this.centreTile();
    if (!from) return;
    const { width, height } = this.mirror;
    const tile = {
      x: Math.min(Math.max(from.x + dx, 0), width - 1),
      y: Math.min(Math.max(from.y + dy, 0), height - 1),
    };
    this.movePin({ tile, keyboard: true });
    this.viewRef?.showTile(tile.x, tile.y);
  }

  /**
   * Opens Explore with the Explorer on `tile` (or, if they cannot stand there, the nearest tile
   * they can). Pauses the sim first; nothing else changes, and no Command is sent.
   */
  async enterExplore(tile: TilePos | null = this.centreTile()): Promise<void> {
    if (this.exploring || !tile || !this.mirrorRef || !this.app) return;
    this.movePin(null);
    const start = nearestWalkableTile(this.mirror.tiles, tile.x, tile.y);
    if (!start) return;
    const state = this.store.get();
    this.speedBeforeExplore = state.speed;
    if (state.speed !== 'paused') this.setSpeed('paused');
    // A copy of the city as it is now: Explore never reads or writes the live mirror.
    const tiles = cloneWorld(this.mirror.tiles);
    this.store.update({
      explore: {
        phase: 'loading',
        progress: 0,
        message: 'Loading the 3D city',
        mode: 'walking',
        camera: 'third',
        prompt: null,
        speedKmh: 0,
        branch: 0,
        pointerLocked: false,
        running: false,
        lightBar: false,
        gun: false,
        craft: null,
        lights: false,
        siren: false,
        sirenTone: null,
        aircraft: null,
        altitude: 0,
        throttle: 0,
        airborne: false,
        place: null,
      },
      hovered: null,
      queried: null,
      query: null,
      dialog: null,
    });
    // The map stops drawing and listening while Explore has the screen.
    this.input?.destroy();
    this.input = null;
    this.app.ticker.stop();
    this.app.canvas.style.visibility = 'hidden';
    const host = document.createElement('div');
    host.className = 'explore-host';
    host.setAttribute('data-testid', 'explore');
    // The sky's colour while the 3D city loads (the scene's own fog colour).
    host.style.background = '#c4d8ea';
    this.app.canvas.parentElement?.after(host);
    this.exploreHost = host;
    try {
      const { ExploreSession } = await import('./explore/session');
      if (!this.exploring) return;
      const session = new ExploreSession({
        container: host,
        tiles,
        seed: this.store.get().seed,
        start,
        season: this.shownSeason(state.tick),
        look: loadLook(),
        base: `${import.meta.env.BASE_URL}explore/`,
        lowQuality: navigator.webdriver === true,
        keepTime: navigator.webdriver === true,
        disasters: this.store.get().disasters,
        audio: {
          footstep: (surface, loudness) => this.audio.footstep(surface, loudness),
          engine: (note) => this.audio.setEngine(note),
          horn: (kind) => this.audio.setHorn(kind),
          siren: (tone) => this.audio.setSiren(tone),
          crackle: (level) => this.audio.setCrackle(level),
          ambience: (mix) => this.audio.setAmbience(mix),
        },
        reducedMotion: () =>
          this.viewRef?.reducedMotion ??
          window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        host: {
          status: (status) => {
            if (this.exploring) this.store.update({ explore: status });
          },
          exit: (end) => this.exitExplore(end),
          openPanel: () => this.openExplorerPanel(),
        },
      });
      this.exploreSession = session;
      this.exploreVisits += 1;
      await session.start();
    } catch (error) {
      console.error(error);
      this.store.update({
        explore: {
          ...this.store.get().explore!,
          phase: 'failed',
          message: `Explore could not start: ${messageOf(error)}`,
        },
      });
    }
  }

  /**
   * Back to the map, centred on where the Explorer ended up, with the sim at the Speed it had
   * before. `end` defaults to the Explorer's tile.
   */
  exitExplore(end?: TilePos): void {
    if (!this.exploring) return;
    const session = this.exploreSession;
    const tile = end ?? session?.endTile() ?? null;
    this.exploreSession = null;
    this.lastExploreMemory = session ? session.dispose() : null;
    this.exploreHost?.remove();
    this.exploreHost = null;
    this.store.update({ explore: null, explorerPanel: false });
    // Explore's sound stops, and the map's ambience comes back.
    this.audio.stopExplore();
    const now = this.store.get();
    this.audio.setAmbience(ambienceFor(now.population, now.disasters));
    const app = this.app;
    if (app) {
      app.canvas.style.visibility = '';
      app.ticker.start();
      this.input = new InputController(app.canvas, this);
      this.input.setKeymap(buildKeymap(this.store.get().settings.keys));
    }
    if (tile) this.viewRef?.showTile(tile.x, tile.y);
    const speed = this.speedBeforeExplore;
    this.speedBeforeExplore = null;
    if (speed && speed !== 'paused') this.setSpeed(speed);
    // Back on the map, the keyboard starts from the pin again.
    queueMicrotask(() =>
      document.querySelector<HTMLElement>('[data-testid="explorer-pin"]')?.focus(),
    );
  }

  /** Opens the Explorer panel; in Explore the scene freezes behind it. */
  openExplorerPanel(): void {
    this.exploreSession?.setFrozen(true);
    this.store.update({ explorerPanel: true, dialog: null });
  }

  /** Closes the Explorer panel, dressing the Explorer in the look chosen there. */
  closeExplorerPanel(look?: ExplorerLook): void {
    this.store.update({ explorerPanel: false });
    const session = this.exploreSession;
    if (!session) return;
    if (look) void session.setLook(look);
    session.setFrozen(false);
  }

  /** The touch controls' way into Explore's input, while exploring (#117). */
  exploreTouch(): import('./explore/input').TouchPad | null {
    return this.exploreSession?.touch ?? null;
  }

  /** Switches running on or off in Explore (the HUD's Walk / Run button). */
  toggleExploreRun(): void {
    this.exploreSession?.toggleRun();
  }

  /** Switches an emergency vehicle's blue lights or siren in Explore (the HUD's buttons). */
  toggleExploreBeacon(which: 'lights' | 'siren'): void {
    this.exploreSession?.toggleBeacon(which);
  }

  /** Captures the mouse for looking round in Explore (after a click on the HUD's hint). */
  captureExplorePointer(): void {
    this.exploreSession?.capturePointer();
  }

  destroy(): void {
    this.exitExplore();
    this.hostObserver?.disconnect();
    this.atlas.stop();
    this.snapshots.clear();
    this.audio.dispose();
    this.input?.destroy();
    this.client?.dispose();
    this.viewRef?.destroy();
    this.app?.destroy(true);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The time of day, for the save status ("Saved 14:05"). */
function clock(): string {
  return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
