/**
 * The Bridge framework (#50) and the 10 Bridge types: road (#51), motorway (#52) and rail (#53).
 */
import { describe, expect, it } from 'vitest';
import {
  BRIDGE_IDS,
  BRIDGE_TYPES,
  bridgeIdsFor,
  type BridgeId,
  type NetworkId,
} from '../../src/data/transport';
import { validateTransportTypes } from '../../src/data/validate';
import { applyCommand, type Command } from '../../src/sim/commands';
import {
  bridgeCode,
  bridgeTiles,
  bridgeTypeAt,
  deckNetworkAt,
  onGround,
  planNetwork,
} from '../../src/sim/networks';
import { Simulation } from '../../src/sim/simulation';
import { bridgeLandmarkBonus, updateLayers } from '../../src/sim/systems/layers';
import { cityTotals } from '../../src/sim/systems/buildings';
import { cloneWorld, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { deserialiseSave, serialiseSave } from '../../src/save/snapshot';
import { addWater, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A 64x32 world with a north-south river `span` tiles wide starting at x = 10. */
/** A rich city, so the longest, dearest bridges are affordable. */
const RICH = 10_000_000;

function riverWorld(span: number): World {
  const world = flatWorld(64, 32);
  world.funds = RICH;
  addWater(world, 10, 0, 9 + span, 31);
  return world;
}

const PLACE: Record<NetworkId, 'placeRoad' | 'placeRail' | 'placeMotorway'> = {
  road: 'placeRoad',
  rail: 'placeRail',
  motorway: 'placeMotorway',
};

function cross(world: World, network: NetworkId, bridge: BridgeId, y = 8): void {
  applyCommand(world, {
    type: PLACE[network],
    from: at(5, y),
    to: at(60, y),
    bridge,
  } as Command);
}

describe('bridge framework (#50)', () => {
  it('bridges water in the picked type when the span fits', () => {
    const world = riverWorld(3);
    cross(world, 'road', 'beam');
    for (let x = 10; x <= 12; x++) {
      const i = tileIndex(world, x, 8);
      expect(world.road[i]).toBe(1);
      expect(world.bridge[i]).toBe(bridgeCode('beam'));
      expect(bridgeTypeAt(world, i)?.id).toBe('beam');
    }
    expect(world.bridge[tileIndex(world, 9, 8)]).toBe(0);
    expect(world.road[tileIndex(world, 9, 8)]).toBe(1);
    expect(world.road[tileIndex(world, 13, 8)]).toBe(1);
  });

  it('refuses a span longer than the type allows, and the preview says why', () => {
    const world = riverWorld(4);
    const plan = planNetwork(world, 'road', at(5, 8), at(60, 8), { bridge: 'beam' });
    expect(plan.problem).toBe('Beam bridge: span 4 is longer than its 3-tile limit');
    expect(plan.tiles.filter((t) => !t.valid).map((t) => t.x)).toEqual([10, 11, 12, 13]);
    cross(world, 'road', 'beam');
    expect(world.bridge.every((v) => v === 0)).toBe(true);
    // The land on either side is still built.
    expect(world.road[tileIndex(world, 9, 8)]).toBe(1);
    // An arch spans it.
    expect(planNetwork(world, 'road', at(5, 8), at(60, 8), { bridge: 'arch' }).problem).toBeNull();
  });

  it('needs land at both ends', () => {
    const world = riverWorld(3);
    const plan = planNetwork(world, 'road', at(5, 8), at(11, 8), { bridge: 'beam' });
    expect(plan.problem).toBe('A bridge needs land at both ends');
    expect(plan.spans).toEqual([]);
  });

  it('reports the span and cost of each new bridge', () => {
    const world = riverWorld(3);
    const plan = planNetwork(world, 'road', at(8, 8), at(14, 8), { bridge: 'arch' });
    expect(plan.spans).toEqual([3]);
    expect(plan.cost).toBe(7 * 10 + 3 * BRIDGE_TYPES.arch.costPerTile);
  });

  it('builds flyovers over road, rail and motorway; motorways cross other networks only so', () => {
    const world = flatWorld(32);
    applyCommand(world, { type: 'placeRoad', from: at(8, 0), to: at(8, 31) });
    applyCommand(world, { type: 'placeRail', from: at(12, 0), to: at(12, 31) });
    applyCommand(world, { type: 'placeMotorway', from: at(16, 0), to: at(16, 31) });
    // A motorway over the road and the rail.
    applyCommand(world, { type: 'placeMotorway', from: at(2, 3), to: at(14, 3) });
    for (const x of [8, 12]) {
      for (const y of [3, 4]) {
        const i = tileIndex(world, x, y);
        expect(deckNetworkAt(world, i)).toBe('motorway');
        expect(onGround(world, 'motorway', i)).toBe(false);
      }
    }
    // Road and rail over the motorway.
    applyCommand(world, { type: 'placeRoad', from: at(14, 10), to: at(20, 10) });
    applyCommand(world, { type: 'placeRail', from: at(14, 14), to: at(20, 14) });
    expect(deckNetworkAt(world, tileIndex(world, 16, 10))).toBe('road');
    expect(deckNetworkAt(world, tileIndex(world, 17, 14))).toBe('rail');
    expect(onGround(world, 'motorway', tileIndex(world, 16, 10))).toBe(true);
    // Road over rail as a flyover when Level crossings are off.
    applyCommand(world, {
      type: 'placeRoad',
      from: at(10, 20),
      to: at(14, 20),
      levelCrossings: false,
    });
    expect(deckNetworkAt(world, tileIndex(world, 12, 20))).toBe('road');
    // A motorway never meets anything at the same level: no tile has a ground motorway and a
    // ground road or ground rail.
    for (let i = 0; i < world.motorway.length; i++) {
      if (!onGround(world, 'motorway', i)) continue;
      expect(onGround(world, 'road', i) || onGround(world, 'rail', i)).toBe(false);
    }
  });

  it('cannot stack a second bridge on a bridged tile', () => {
    const world = flatWorld(32);
    applyCommand(world, { type: 'placeRoad', from: at(8, 0), to: at(8, 31) });
    applyCommand(world, { type: 'placeMotorway', from: at(2, 3), to: at(14, 3) });
    const plan = planNetwork(world, 'rail', at(8, 1), at(8, 6));
    expect(plan.problem).toBe('Another bridge is already here');
  });

  it('bulldozes a whole bridge and leaves what runs under it', () => {
    const sim = new Simulation(flatWorld(32));
    sim.execute({ type: 'placeRoad', from: at(8, 0), to: at(8, 31) });
    const before = cloneWorld(sim.world);
    sim.execute({ type: 'placeMotorway', from: at(2, 3), to: at(14, 3) });
    const built = cloneWorld(sim.world);
    expect(bridgeTiles(sim.world, tileIndex(sim.world, 8, 3))).toEqual([
      tileIndex(sim.world, 8, 3),
      tileIndex(sim.world, 8, 4),
    ]);
    sim.execute({ type: 'bulldoze', from: at(8, 3), to: at(8, 3) });
    expect(sim.world.bridge.every((v) => v === 0)).toBe(true);
    expect(sim.world.motorway[tileIndex(sim.world, 8, 4)]).toBe(0);
    expect(sim.world.road[tileIndex(sim.world, 8, 3)]).toBe(1);
    expect(sim.world.motorway[tileIndex(sim.world, 7, 3)]).toBe(1);
    sim.undo();
    expect(worldsEqual(sim.world, built)).toBe(true);
    sim.undo();
    expect(worldsEqual(sim.world, before)).toBe(true);
    sim.redo();
    expect(worldsEqual(deserialiseSave(serialiseSave(sim.world)), sim.world)).toBe(true);
  });

  it('gives long showy types a landmark land-value bonus, once, fading with distance', () => {
    const plain = riverWorld(3);
    cross(plain, 'road', 'beam');
    const showy = riverWorld(3);
    cross(showy, 'road', 'suspension');
    const bonus = new Int32Array(64 * 32);
    bridgeLandmarkBonus(plain, bonus);
    expect(bonus.every((v) => v === 0)).toBe(true);
    bridgeLandmarkBonus(showy, bonus);
    const { landValue, range } = BRIDGE_TYPES.suspension.landmark!;
    expect(bonus[tileIndex(showy, 10, 8)]).toBe(landValue);
    expect(bonus[tileIndex(showy, 9, 7)]).toBe(Math.floor((landValue * range) / (range + 1)));
    expect(bonus[tileIndex(showy, 9, 3)]).toBeLessThan(landValue);
    expect(bonus[tileIndex(showy, 9, 8 + range + 1)]).toBe(0);
    updateLayers(plain);
    updateLayers(showy);
    const i = tileIndex(showy, 8, 6);
    expect(showy.landValue[i]! - plain.landValue[i]!).toBe(bonus[i]);
  });

  it('charges each bridged tile its upkeep', () => {
    const world = riverWorld(3);
    const base = cityTotals(world).budget.expenses.transport;
    cross(world, 'road', 'truss');
    expect(cityTotals(world).budget.expenses.transport - base).toBe(
      3 * BRIDGE_TYPES.truss.upkeepPerTile,
    );
  });
});

describe('bridge types (#51, #52, #53)', () => {
  it('has 4 road, 3 motorway and 3 rail types, all valid data', () => {
    expect(bridgeIdsFor('road')).toEqual(['beam', 'arch', 'truss', 'suspension']);
    expect(bridgeIdsFor('motorway')).toEqual(['concreteViaduct', 'cableStayed', 'steelSuspension']);
    expect(bridgeIdsFor('rail')).toEqual(['brickArchViaduct', 'steelTruss', 'cantilever']);
    expect(validateTransportTypes()).toEqual([]);
  });

  it('orders spans as the PRD describes, with landmarks on the long types only', () => {
    const span = (id: BridgeId) => BRIDGE_TYPES[id].maxSpan;
    expect(span('beam')).toBeLessThan(span('arch'));
    expect(span('arch')).toBeLessThan(span('truss'));
    expect(span('truss')).toBeLessThan(span('suspension'));
    expect(span('concreteViaduct')).toBeLessThan(span('cableStayed'));
    expect(span('cableStayed')).toBeLessThan(span('steelSuspension'));
    expect(span('brickArchViaduct')).toBeLessThan(span('steelTruss'));
    expect(span('steelTruss')).toBeLessThan(span('cantilever'));
    const landmarks = BRIDGE_IDS.filter((id) => BRIDGE_TYPES[id].landmark !== null);
    expect(landmarks).toEqual(['suspension', 'cableStayed', 'steelSuspension', 'cantilever']);
  });

  it('catches bad bridge data', () => {
    const broken = {
      ...BRIDGE_TYPES,
      beam: { ...BRIDGE_TYPES.beam, maxSpan: 0, network: 'canal' as NetworkId },
    };
    const errors = validateTransportTypes({
      networks: {} as never,
      bridges: broken,
      station: { name: 'S', footprint: { w: 2, h: 1 }, capacity: 1, cost: 1, upkeep: 1 },
      airport: {
        name: 'A',
        footprint: { w: 6, h: 10 },
        unlockPopulation: 1,
        demand: { commercial: 1, industrial: 1 },
        noise: 1,
        noiseRange: 1,
        cost: 1,
        upkeep: 1,
      },
    });
    expect(errors).toContain('bridges.beam.maxSpan must be a whole number from 1 to 64, got 0');
    expect(errors).toContain('bridges.beam.network "canal" is not a network');
    expect(errors).toContain('Network road is not defined');
    expect(errors).toContain(
      'station.footprint must be 1x1: a Station sits on one straight track tile',
    );
  });

  it.each(BRIDGE_IDS.map((id) => [id, BRIDGE_TYPES[id].network] as const))(
    '%s crosses water at its maximum span and acts as a flyover',
    (id, network) => {
      const type = BRIDGE_TYPES[id];
      // Over water, at exactly its maximum span, and refused one tile longer.
      const world = riverWorld(type.maxSpan);
      cross(world, network, id);
      const spanned = world.bridge.filter((v) => v === bridgeCode(id)).length;
      expect(spanned).toBe(type.maxSpan * (network === 'motorway' ? 2 : 1));
      const tooLong = riverWorld(type.maxSpan + 1);
      const plan = planNetwork(tooLong, network, at(5, 8), at(60, 8), { bridge: id });
      expect(plan.problem).toBe(
        `${type.name}: span ${type.maxSpan + 1} is longer than its ${type.maxSpan}-tile limit`,
      );
      // As a flyover over another network.
      const flyover = flatWorld(64, 32);
      flyover.funds = RICH;
      const under: NetworkId = network === 'motorway' ? 'road' : 'motorway';
      applyCommand(flyover, {
        type: PLACE[under],
        from: at(15, 0),
        to: at(15, 31),
      } as Command);
      cross(flyover, network, id);
      const i = tileIndex(flyover, 15, 8);
      expect(deckNetworkAt(flyover, i)).toBe(network);
      expect(bridgeTypeAt(flyover, i)?.id).toBe(id);
      expect(onGround(flyover, under, i)).toBe(true);
    },
  );

  it('uses the network default when the picked type belongs to another network', () => {
    const world = riverWorld(3);
    const plan = planNetwork(world, 'rail', at(5, 8), at(60, 8), { bridge: 'beam' });
    expect(plan.bridgeType.id).toBe('brickArchViaduct');
  });
});
