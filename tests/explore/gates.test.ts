/**
 * Gates that swing open (`gates.ts`): placed with their Building, shut they stand in the way, the
 * Explorer opens and shuts them, people walking through open them and they swing shut behind, and
 * a gate never shuts on the Explorer.
 */
import { describe, expect, it } from 'vitest';
import {
  GATE,
  gateBlocks,
  gateMiddle,
  gateNear,
  placeGates,
  stepGates,
  type ModelGate,
} from '../../src/explore/gates';
import type { Placement } from '../../src/explore/placements';

const leaf: ModelGate = { hinge: [21, 0.2, 22.4], length: 1.7, yaw: 0, swing: 1 };

function placed(yaw = 0) {
  const p = {
    kind: 'building',
    frame: 'buildings/dogpark_l1_2x2_a',
    x: 100,
    y: 0,
    z: 100,
    yaw,
    pivot: [0, 0],
    scale: 1,
    sy: 1,
    tile: 0,
  } as unknown as Placement;
  return placeGates([p], () => [leaf]);
}

describe('placeGates', () => {
  it('places the hinge with its Building', () => {
    const [g] = placed();
    expect(g!.x).toBeCloseTo(121);
    expect(g!.z).toBeCloseTo(122.4);
    expect(g!.frame).toBe('buildings/dogpark_l1_2x2_a');
  });
  it('turns the hinge and leaf with the Building', () => {
    const [g] = placed(Math.PI / 2);
    expect(g!.x).toBeCloseTo(100 + 22.4);
    expect(g!.z).toBeCloseTo(100 - 21);
    expect(g!.yaw).toBeCloseTo(Math.PI / 2);
  });
});

describe('a gate', () => {
  it('stands in the way shut, and not open', () => {
    const [g] = placed();
    const m = gateMiddle(g!);
    expect(gateBlocks(g!, m.x, m.z, 0, 0.3)).toBe(true);
    g!.open = 1;
    expect(gateBlocks(g!, m.x, m.z, 0, 0.3)).toBe(false);
  });
  it('is found near its opening', () => {
    const [g] = placed();
    const m = gateMiddle(g!);
    expect(gateNear([g!], m.x + 1, m.z, 0)).toBe(g);
    expect(gateNear([g!], m.x + 5, m.z, 0)).toBeNull();
  });
  it('opens when held, and swings shut again behind someone walking through', () => {
    const [g] = placed();
    g!.held = true;
    for (let k = 0; k < 120; k++) stepGates([g!], 1 / 60, [], null);
    expect(g!.open).toBe(1);
    g!.held = false;
    const m = gateMiddle(g!);
    stepGates([g!], 1 / 60, [{ x: m.x, z: m.z }], null);
    expect(g!.passing).toBe(GATE.hold);
    for (let k = 0; k < 600; k++) stepGates([g!], 1 / 60, [], null);
    expect(g!.open).toBe(0);
  });
  it('never shuts on the Explorer standing in its way', () => {
    const [g] = placed();
    g!.open = 1;
    const m = gateMiddle(g!);
    for (let k = 0; k < 300; k++) stepGates([g!], 1 / 60, [], { x: m.x, z: m.z, y: 0, r: 0.3 });
    expect(gateBlocks(g!, m.x, m.z, 0, 0.3)).toBe(false);
  });
});
