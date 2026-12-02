/**
 * Traffic lights' and crossings' lenses in Explore (ADR-0017, ADR-0018): which lens a model
 * material is, and whether each lens is lit at a moment. The art names a junction's lenses
 * `signal_<colour>_<axis>`, a crossing's `xsig_<colour>` (to traffic) and `xped_<red|green>` (to
 * people crossing), and a zebra's Belisha beacons `belisha_globe`. Pure, so it is unit-tested;
 * `scene/signalLamps.ts` draws them.
 */
import {
  crossingLamps,
  crossingPhase,
  signalAspect,
  signalPhase,
  type CrossingKind,
  type SignalAspect,
  type SignalAxis,
} from '../render/signals';
import type { LampBox } from './beacons';

/**
 * Who a lens shows to: the approaches of a junction on one axis (`ns`, `ew`), the traffic at a
 * crossing (`veh`), the people at a crossing (`ped`), or a Belisha beacon (`beacon`, amber).
 */
export type LensSet = SignalAxis | 'veh' | 'ped' | 'beacon';

/** One lens of a traffic lights or crossing model, as a box in the model's frame (metres). */
export interface SignalLens extends LampBox {
  readonly colour: SignalAspect;
  readonly axis: LensSet;
}

/** The lens a material is, or null for any other material. */
export function signalLensOf(material: string): { colour: SignalAspect; axis: LensSet } | null {
  let m = /signal_(red|amber|green)_(ns|ew)$/.exec(material);
  if (m) return { colour: m[1] as SignalAspect, axis: m[2] as SignalAxis };
  m = /xsig_(red|amber|green)$/.exec(material);
  if (m) return { colour: m[1] as SignalAspect, axis: 'veh' };
  m = /xped_(red|green)$/.exec(material);
  if (m) return { colour: m[1] as SignalAspect, axis: 'ped' };
  if (/belisha_globe$/.test(material)) return { colour: 'amber', axis: 'beacon' };
  return null;
}

/**
 * What a tile's lamps show `seconds` into the traffic's clock: a junction's phase, or a crossing
 * of `crossing` kind. The same state lights the same lenses, so a change of state is a redraw.
 */
export function lampState(seconds: number, tile: number, crossing: CrossingKind | null): number {
  return crossing ? crossingPhase(seconds, tile, crossing) : signalPhase(seconds, tile);
}

/** Whether a lens is lit in a tile's lamp state (see `lampState`). */
export function lensLit(
  lens: Pick<SignalLens, 'colour' | 'axis'>,
  state: number,
  crossing: CrossingKind | null = null,
): boolean {
  if (lens.axis === 'ns' || lens.axis === 'ew')
    return signalAspect(state as 0 | 1 | 2 | 3, lens.axis) === lens.colour;
  const lamps = crossingLamps(state as 0 | 1 | 2 | 3 | 4, crossing ?? 'zebra');
  if (lens.axis === 'beacon') return lamps.beacon;
  return (lens.axis === 'veh' ? lamps.veh : lamps.ped).includes(lens.colour);
}
