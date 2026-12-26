// What drifts in the air, and where: pollen, dandelion seeds, fireflies, leaves and straw. Plain data, read by
// systems/drifting_rules.ts. How each one looks is its emitter's Particles card, in the scene "Test: things in the air";
// how much of it there is, when, and where it is born is here.
//
// A new region is a new line in REGIONS; a new kind is a row in KINDS and an emitter whose Drifting card names it.
import type { Vec2 } from "./shapes";

/**
 * Each kind. Points are [what is measured, share], in order, straight lines between and flat past the ends.
 *
 *   rate     how many are born a second when all of it is out, around a camera standing still
 *   sun      its share by the sun's height above the horizon in degrees (it is below 0 all night)
 *   wind     its share by the wind's speed in m/s
 *   weather  its share in each weather (systems/weathers.ts); none in one left out
 *   gusty    how far it comes and goes with the gusts, 0 to 1
 *   rise     how far its way is tilted up out of the wind: 0 flat along it, 1 as much up as along
 *   near     how close ahead of the camera it is born, in metres, and `far`, how far
 *   clear    how far to the side of the camera's line its emitter goes at least, in metres, so few pass close to the lens
 *   low      how high over the ground it is born, in metres, from `low` to `high` (with `under`, the top of the patch: its edges are lower)
 *   under    how far below that its emitter sits, the radius on its card, if not where they are born. Few are born at one
 *            spot this way: a wide radius and a narrow spread, aimed up, make a flat patch of them (fireflies: 10 m across)
 *   over     the surfaces it is born over; any if left out
 */
export type AirKind = {
  rate: number; near: number; far: number; clear: number; low: number; high: number; under?: number; rise: number; gusty: number;
  sun: Vec2[];
  wind: Vec2[];
  weather: Record<string, number>;
  over?: string[];
};
export const KINDS: Record<string, AirKind> = {
  pollen: {
    rate: 34, near: 3, far: 20, clear: 0.8, low: 1.3, high: 2, rise: 0.25, gusty: 0,
    sun: [[-1, 0], [4, 1], [25, 1], [50, 0.6]],
    wind: [[8, 1], [16, 0.4]],
    weather: { Clear: 1, Overcast: 0.25 },
  },
  seeds: {
    rate: 1.6, near: 5, far: 22, clear: 2, low: 0.6, high: 3, rise: 0.2, gusty: 0.5,
    sun: [[0, 0], [6, 1]],
    wind: [[0, 0.5], [4, 1], [14, 1], [20, 0]],
    weather: { Clear: 1, Overcast: 0.5 },
  },
  fireflies: {
    rate: 90, near: 9, far: 34, clear: 6, low: 1.4, high: 2.6, under: 12, rise: 20, gusty: 0,
    sun: [[-19, 0.6], [-10, 1], [-3, 1], [2, 0]],
    wind: [[6, 1], [14, 0.3]],
    weather: { Clear: 1, Overcast: 0.8, Fog: 0.4 },
    over: ["grass", "dirt"],
  },
  leaves: {
    rate: 8, near: 5, far: 26, clear: 3.5, low: 0.3, high: 3, rise: 0.1, gusty: 1,
    sun: [[-3, 0], [5, 1]],
    wind: [[1, 0], [3, 0.25], [8, 0.7], [14, 1]],
    weather: { Clear: 1, Overcast: 1, Fog: 0.2, Rain: 0.5 },
  },
  straw: {
    rate: 8, near: 4, far: 20, clear: 2.5, low: 0.1, high: 1.2, rise: 0.15, gusty: 1,
    sun: [[-3, 0], [5, 1]],
    wind: [[2, 0], [4, 0.3], [12, 1]],
    weather: { Clear: 1, Overcast: 1 },
  },
};

/**
 * What is in the air in each region (its Region card's name) and how much of it, 0 to 1. A region left out has none.
 * "" is between the regions: on the Ring, and wherever nothing is drawn yet.
 */
export const REGIONS: Record<string, Record<string, number>> = {
  "": { pollen: 0.7, seeds: 0.7, fireflies: 0.7, leaves: 0.7 },
  "Home Farm": { pollen: 1, seeds: 1, fireflies: 1, leaves: 1, straw: 1 },
};
