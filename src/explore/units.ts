/**
 * Real-world units for Explore (ADR-0014). The map is drawn in screen pixels, but Explore works in
 * metres, so walking and driving happen at real-world speeds.
 *
 * `METRES_PER_TILE` is the one scale shared by the art export and the game: the art repo's
 * `cbart/core.py` defines the same constant and writes it into the GLB manifest, and a unit test
 * checks the two agree. It comes from the car models: a family hatchback (about 4.2 m) is a third
 * of a tile long, and a road lane is about 3.1 m wide.
 *
 * Explore's world axes follow the GLB files (glTF, y up): x runs along tile x, z along tile y, and
 * y is height. Tile (x, y) covers x * M to (x + 1) * M and y * M to (y + 1) * M, where M is
 * `METRES_PER_TILE`, and its ground stands at `elevation * STEP_METRES`.
 */
import { HEIGHT_STEP } from '../render/projection';
import { DECK_HEIGHT } from '../render/bridges';

/** Metres along one side of a tile. Shared with the art export (see the module comment). */
export const METRES_PER_TILE = 13;

/**
 * Screen pixels (at 1x) per tile of true 3D height: the sprites' orthographic camera looks down
 * at 30 degrees, so one tile of height is `64 * sqrt(2) * cos(30 degrees)` pixels.
 */
export const PIXELS_PER_TILE_HEIGHT = 64 * Math.SQRT2 * Math.cos(Math.PI / 6);

/** Converts a map height in 1x screen pixels to metres. */
export function pixelsToMetres(px: number): number {
  return (px / PIXELS_PER_TILE_HEIGHT) * METRES_PER_TILE;
}

/** Height of one Elevation step: about 2.65 m. */
export const STEP_METRES = pixelsToMetres(HEIGHT_STEP);

/** How far a Bridge deck stands above its ground: about 4.98 m. */
export const DECK_METRES = pixelsToMetres(DECK_HEIGHT);

/** Walking and running speeds (metres a second). */
export const WALK_SPEED = 1.4;
export const RUN_SPEED = 5;

/** Driving speeds (metres a second): about 50 km/h on roads, 110 km/h on the Motorway network. */
export const ROAD_SPEED = 50 / 3.6;
export const MOTORWAY_SPEED = 110 / 3.6;
/** Off-road (grass, parks): slower and bumpier. */
export const OFFROAD_SPEED = 30 / 3.6;

/** Water depth the Explorer can wade to: about waist height. */
export const WADE_DEPTH = 1.0;

/** The water surface stands a little below the shore's ground, so the shore never floods. */
export const WATER_SURFACE = -0.18;

/**
 * How far out from a tile's edge its Rock faces stand (metres): the rock model's relief goes up to
 * 5 cm behind its plane, and stood this far out none of it falls behind the ground's own plain
 * cliff (which would show through in patches).
 */
export const ROCK_SETBACK = 0.06;

/**
 * How far a Rock face stands out from its tile's edge at most (metres): its strata stand out up to
 * 0.35 m. Walking and driving keep this far from a step up, so nothing goes into the rock.
 */
export const ROCK_DEPTH = 0.35 + ROCK_SETBACK;
