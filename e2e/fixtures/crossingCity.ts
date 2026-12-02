/**
 * A small city with every British crossing and a central reservation (ADR-0018) on one long
 * straight road along `ROW`, with street lights along it, for the crossing tests. Built with the
 * game's own code and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld } from '../../src/sim/world';

export const ROW = 20;
export const CROSSINGS = {
  zebra: { x: 14, y: ROW },
  pelican: { x: 20, y: ROW },
  puffin: { x: 26, y: ROW },
  toucan: { x: 32, y: ROW },
  pegasus: { x: 38, y: ROW },
  reservation: { x: 44, y: ROW },
} as const;

/** `traffic`: each road's load (percent of capacity), which Explore's traffic follows. */
export async function crossingCity(traffic = 160): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 9);
  (w as { funds: number }).funds = 1_000_000;
  applyCommand(w, { type: 'placeRoad', from: { x: 6, y: ROW }, to: { x: 54, y: ROW } });
  for (const [control, at] of Object.entries(CROSSINGS))
    applyCommand(w, {
      type: 'placeTrafficControl',
      at,
      control: control as keyof typeof CROSSINGS,
    });
  for (let i = 0; i < w.road.length; i++) if (w.road[i]) w.traffic[i] = traffic;
  return Buffer.from(await compressSave(saveWorld(w)));
}
