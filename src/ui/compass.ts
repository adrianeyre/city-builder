/**
 * The compass beside the rotate buttons: its needle points the way the city's north (y - 1) runs on
 * screen in the current view. On the 2:1 projection north runs up and to the right, a 63.4 degree
 * turn clockwise from straight up; each quarter turn of the map moves it on to the next of the four
 * tile directions on screen.
 */
import type { Rotation } from '../render/orientation';

/** Clockwise angle from straight up, in degrees, of north on screen for each rotation. */
const ANGLES: Readonly<Record<Rotation, number>> = {
  0: 63.43,
  1: 116.57,
  2: 243.43,
  3: 296.57,
};

export function compassAngle(rotation: Rotation): number {
  return ANGLES[rotation];
}

/** Where the needle's north end points, `radius` from the centre (SVG y grows downwards). */
export function compassTip(rotation: Rotation, radius: number): { x: number; y: number } {
  const a = (compassAngle(rotation) * Math.PI) / 180;
  return { x: Math.sin(a) * radius, y: -Math.cos(a) * radius };
}
