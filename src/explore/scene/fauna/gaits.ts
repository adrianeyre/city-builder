/**
 * Footfall patterns for the four-legged animals, scaled by leg length so a lamb and a giraffe use
 * the same patterns at their own size. Offsets are where each foot's stance starts in the cycle
 * (left fore, right fore, left hind, right hind): a walk is a four-beat lateral sequence, a trot
 * moves diagonal pairs together, a gallop puts the hinds down close together then the fores, and
 * a pace (giraffe, camel) moves both legs of one side together.
 */
import type { Gait } from './quadMotion';

export function walkGait(leg: number, over: Partial<Gait> = {}): Gait {
  return {
    offsets: [0.25, 0.75, 0, 0.5],
    duty: 0.64,
    stride: leg * 1.45,
    speed: leg * 1.3,
    lift: leg * 0.08,
    fold: 0.7,
    bob: leg * 0.008,
    pitch: 0.02,
    neck: 0.05,
    twoBeat: true,
    ...over,
  };
}

export function trotGait(leg: number, over: Partial<Gait> = {}): Gait {
  return {
    offsets: [0.5, 0, 0, 0.5],
    duty: 0.45,
    stride: leg * 2.2,
    speed: leg * 3,
    lift: leg * 0.12,
    fold: 1.0,
    bob: leg * 0.02,
    pitch: 0.02,
    neck: 0.04,
    twoBeat: true,
    ...over,
  };
}

export function gallopGait(leg: number, over: Partial<Gait> = {}): Gait {
  return {
    offsets: [0.5, 0.38, 0.12, 0],
    duty: 0.32,
    stride: leg * 4.2,
    speed: leg * 8,
    lift: leg * 0.18,
    fold: 1.4,
    bob: leg * 0.04,
    pitch: 0.07,
    neck: 0.1,
    twoBeat: false,
    ...over,
  };
}

export function paceGait(leg: number, over: Partial<Gait> = {}): Gait {
  return walkGait(leg, { offsets: [0.1, 0.6, 0, 0.5], ...over });
}
