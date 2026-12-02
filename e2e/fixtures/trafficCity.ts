/**
 * A small city with every traffic control (ADR-0017), for the traffic control tests: a main road
 * along `ROW` crossed by side roads, with traffic lights on one crossroads, a roundabout on a
 * T-junction and another on a crossroads, and a speed camera and a speed camera van on the straight
 * stretches between. Built with the game's own code and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld } from '../../src/sim/world';

export const ROW = 20;
export const LIGHTS = { x: 20, y: ROW } as const;
export const T_ROUNDABOUT = { x: 30, y: ROW } as const;
export const ROUNDABOUT = { x: 40, y: ROW } as const;
export const CAMERA = { x: 16, y: ROW } as const;
export const VAN = { x: 25, y: ROW } as const;

/** `traffic`: each road's load (percent of capacity), which Explore's traffic and parking follow. */
export async function trafficCity(traffic = 160): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 9);
  (w as { funds: number }).funds = 1_000_000;
  const road = (x0: number, y0: number, x1: number, y1: number): void => {
    applyCommand(w, { type: 'placeRoad', from: { x: x0, y: y0 }, to: { x: x1, y: y1 } });
  };
  road(8, ROW, 52, ROW);
  road(LIGHTS.x, ROW - 8, LIGHTS.x, ROW + 8);
  road(T_ROUNDABOUT.x, ROW, T_ROUNDABOUT.x, ROW + 8);
  road(ROUNDABOUT.x, ROW - 8, ROUNDABOUT.x, ROW + 8);
  const put = (
    at: { x: number; y: number },
    control: 'lights' | 'roundabout' | 'speedCamera' | 'speedCameraVan',
  ) => applyCommand(w, { type: 'placeTrafficControl', at, control });
  put(LIGHTS, 'lights');
  put(T_ROUNDABOUT, 'roundabout');
  put(ROUNDABOUT, 'roundabout');
  put(CAMERA, 'speedCamera');
  put(VAN, 'speedCameraVan');
  // Busy roads, so Explore's traffic drives them.
  for (let i = 0; i < w.road.length; i++) if (w.road[i]) w.traffic[i] = traffic;
  return Buffer.from(await compressSave(saveWorld(w)));
}
