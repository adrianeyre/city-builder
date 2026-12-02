/** High-density zones (#74) and Building levels (#75). */
import { describe, expect, it } from 'vitest';
import { BUILDINGS, DENSITY, GROWTH, LEVELS, POWER } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { createRng } from '../../src/sim/rng';
import { jobs, lotResidents, powerUse, residents } from '../../src/sim/systems/buildings';
import { growBuildings, growthRng, updateLevels } from '../../src/sim/systems/growth';
import { baseCrime, baseFireRisk } from '../../src/sim/systems/layers';
import { roadDistances } from '../../src/sim/systems/utilities';
import {
  BuildingKind,
  Density,
  lotTiles,
  MAX_LEVEL,
  tileIndex,
  Zone,
  type World,
} from '../../src/sim/world';
import {
  allBuildingFrames,
  allZoneFrames,
  buildingFrame,
  zoneFrame,
} from '../../src/render/frames';
import { describeTile } from '../../src/ui/query';
import { addLot, flatWorld } from './helpers';
import { sprites } from '../helpers/sprites';

const at = (x: number, y: number) => ({ x, y });

/** A zoned block beside a road, with power and water everywhere and the given land value. */
function zonedBlock(density: Density, landValue: number): World {
  const world = flatWorld(16);
  applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(15, 4) });
  applyCommand(world, {
    type: 'paintZone',
    from: at(0, 5),
    to: at(15, 7),
    zone: Zone.Residential,
    density,
  });
  world.powered.fill(1);
  world.watered.fill(1);
  world.landValue.fill(landValue);
  world.demand.residential = 100;
  return world;
}

function grow(world: World): void {
  growBuildings(world, growthRng(world, 1), roadDistances(world), new Set());
}

describe('high-density zones (#74)', () => {
  it('are painted by the zone tools and kept with the Zone', () => {
    const world = flatWorld(8);
    applyCommand(world, {
      type: 'paintZone',
      from: at(0, 0),
      to: at(2, 2),
      zone: Zone.Commercial,
      density: Density.High,
    });
    expect(world.density[tileIndex(world, 1, 1)]).toBe(Density.High);
    applyCommand(world, { type: 'paintZone', from: at(0, 0), to: at(0, 0), zone: Zone.Commercial });
    expect(world.density[0]).toBe(Density.Low);
    applyCommand(world, { type: 'bulldoze', from: at(1, 1), to: at(1, 1) });
    expect(world.zone[tileIndex(world, 1, 1)]).toBe(Zone.None);
    expect(world.density[tileIndex(world, 1, 1)]).toBe(Density.Low);
  });

  it('grow only where land value reaches the threshold', () => {
    const poor = zonedBlock(Density.High, DENSITY.minLandValue - 1);
    grow(poor);
    expect(poor.building.some((k) => k !== 0)).toBe(false);
    const rich = zonedBlock(Density.High, DENSITY.minLandValue);
    grow(rich);
    const origin = rich.lot.findIndex((v, i) => v === i + 1);
    expect(origin).toBeGreaterThanOrEqual(0);
    expect(rich.density[origin]).toBe(Density.High);
    expect(rich.level[origin]).toBe(1);
    // Low density grows whatever the land value.
    const low = zonedBlock(Density.Low, 0);
    grow(low);
    expect(low.building.some((k) => k !== 0)).toBe(true);
  });

  it('merges only tiles of the same density into one Lot', () => {
    const world = zonedBlock(Density.Low, 100);
    // A checkerboard of densities leaves no 2x2 of one density.
    for (let y = 5; y <= 7; y++)
      for (let x = 0; x < 16; x++) world.density[tileIndex(world, x, y)] = (x + y) % 2;
    for (let k = 0; k < 6; k++) grow(world);
    for (let i = 0; i < world.lot.length; i++)
      if (world.lot[i] === i + 1) expect(world.lotSize[i]).toBe(1);
  });

  it('hold more people and jobs, use more power, and add crime and fire risk', () => {
    const high = { density: Density.High, level: 1 };
    expect(residents(BuildingKind.Residential, 2, high)).toBe(
      Math.floor((4 * BUILDINGS.residentsPerTile * DENSITY.figuresPercent) / 100),
    );
    expect(jobs(BuildingKind.Industrial, 1, high)).toBe(
      Math.floor((BUILDINGS.industrialJobsPerTile * DENSITY.figuresPercent) / 100),
    );
    expect(powerUse(BuildingKind.Commercial, 1, high)).toBe(
      Math.floor((POWER.commercialPerTile * DENSITY.utilityPercent) / 100),
    );
    const world = flatWorld(8);
    const lot = addLot(world, 1, 1, 1, BuildingKind.Commercial);
    const crime = baseCrime(world, lot);
    const fire = baseFireRisk(world, lot);
    world.density[lot] = Density.High;
    expect(baseCrime(world, lot)).toBe(crime + DENSITY.crimeBonus);
    expect(baseFireRisk(world, lot)).toBe(fire + DENSITY.fireRiskBonus);
  });

  it('are drawn distinctly, with a sprite for every kind, size and level', () => {
    const names = new Set(sprites());
    for (const frame of [...allBuildingFrames(), ...allZoneFrames()])
      expect(names.has(frame), frame).toBe(true);
    expect(zoneFrame(Zone.Residential, Density.High)).toBe('zones/residential-dense_l1_1x1_a');
    expect(buildingFrame(BuildingKind.Residential, 2, 0, Density.High, 1)).toBe(
      'buildings/flats_l1_2x2_a',
    );
    expect(buildingFrame(BuildingKind.Commercial, 3, 0, Density.High, 3)).toBe(
      'buildings/offices_l3_3x3_a',
    );
  });
});

describe('Building levels (#75)', () => {
  /** A 2x2 home at level `level` on tiles of the given land value, with power and water. */
  function home(level: number, landValue: number): { world: World; origin: number } {
    const world = flatWorld(8);
    const origin = addLot(world, 2, 2, 2, BuildingKind.Residential);
    for (const i of lotTiles(world, origin)) world.level[i] = level;
    world.landValue.fill(landValue);
    world.powered.fill(1);
    world.watered.fill(1);
    world.demand.residential = 50;
    return { world, origin };
  }

  /** Runs level updates with a stream that always rolls under the upgrade chance. */
  function levels(world: World): { upgraded: number; downgraded: number } {
    for (let seed = 0; seed < 1000; seed++) {
      const rng = createRng(seed);
      if (rng.nextInt(100) < LEVELS.upgradeChance)
        return updateLevels(world, createRng(seed), new Set());
    }
    throw new Error('no seed rolls low enough');
  }

  it('upgrade when land value reaches the next level and the zone has demand', () => {
    const { world, origin } = home(1, LEVELS.upgradeLandValue[1]!);
    expect(levels(world).upgraded).toBe(1);
    for (const i of lotTiles(world, origin)) expect(world.level[i]).toBe(2);
    const stuck = home(1, LEVELS.upgradeLandValue[1]! - 1);
    expect(levels(stuck.world).upgraded).toBe(0);
    const noDemand = home(1, 200);
    noDemand.world.demand.residential = 0;
    expect(levels(noDemand.world).upgraded).toBe(0);
    const top = home(MAX_LEVEL, 255);
    expect(levels(top.world).upgraded).toBe(0);
  });

  it('downgrade when land value falls below the level’s floor', () => {
    const { world, origin } = home(3, LEVELS.downgradeLandValue[3]! - 1);
    expect(levels(world).downgraded).toBe(1);
    expect(world.level[origin]).toBe(2);
    const safe = home(3, LEVELS.downgradeLandValue[3]!);
    expect(levels(safe.world).downgraded).toBe(0);
  });

  it('scale residents, jobs and utility use with the level', () => {
    const { world, origin } = home(1, 0);
    const small = lotResidents(world, origin);
    for (const i of lotTiles(world, origin)) world.level[i] = 3;
    expect(lotResidents(world, origin)).toBe(Math.floor((small * LEVELS.figuresPercent[3]!) / 100));
    expect(jobs(BuildingKind.Commercial, 2, { density: 0, level: 3 })).toBe(
      Math.floor((4 * BUILDINGS.commercialJobsPerTile * LEVELS.figuresPercent[3]!) / 100),
    );
    expect(powerUse(BuildingKind.Residential, 2, { density: 0, level: 2 })).toBeGreaterThan(
      powerUse(BuildingKind.Residential, 2, { density: 0, level: 1 }),
    );
  });

  it('show in the query panel and as a bigger sprite', () => {
    const { world, origin } = home(2, 80);
    const rows = describeTile(world, 2, 2)!.rows;
    expect(rows).toContainEqual({ label: 'Building level', value: 'Medium (level 2 of 3)' });
    expect(rows).toContainEqual({ label: 'Density', value: 'Low' });
    expect(rows).toContainEqual({ label: 'Residents', value: String(lotResidents(world, origin)) });
    expect(buildingFrame(BuildingKind.Residential, 2, 0, Density.Low, 2)).toBe(
      'buildings/house_l2_2x2_a',
    );
    expect(buildingFrame(BuildingKind.Industrial, 1, 0, Density.Low, 1)).toBe(
      'buildings/workshop_l1_1x1_a',
    );
  });

  it('start at level 1 when a Building grows, and reset when it is removed', () => {
    const world = zonedBlock(Density.Low, 50);
    grow(world);
    const origin = world.lot.findIndex((v, i) => v === i + 1);
    expect(world.level[origin]).toBe(1);
    applyCommand(world, { type: 'bulldoze', from: at(0, 5), to: at(15, 7) });
    expect(world.level.every((v) => v === 0)).toBe(true);
    expect(GROWTH.decayMonths).toBeGreaterThan(0);
  });
});
