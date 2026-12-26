// The rules of what drifts in the air (data/air.ts), without a game: how much of a kind there is for the hour, the
// weather, the wind and the region, how many are born in a tick, and where round the camera. Pure.
import { KINDS, REGIONS } from "../data/air";
import type { Quat, Vec2, Vec3 } from "../data/shapes";

/** The air round a camera, as `shareOf` is asked about it. */
export type Air = { region: string; sun: number; weather: string; wind: number };

/** The share at `x` along `points`, [x, share] in order: straight between two, flat past the ends. */
export function shareAt(points: Vec2[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, s1] = points[i];
    if (x > x1) continue;
    const [x0, s0] = points[i - 1];
    return s0 + ((s1 - s0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/**
 * How much of `kind` is out, 0 to 1, in `air`: { region, sun: the sun's height in degrees, weather: its name,
 * wind: m/s }. None of a kind or in a region the data doesn't have.
 */
export function shareOf(kind: string, air: Air): number {
  const k = KINDS[kind];
  const here = REGIONS[air.region]?.[kind] ?? 0;
  if (k === undefined || here === 0) return 0;
  return here * (k.weather[air.weather] ?? 0) * shareAt(k.sun, air.sun) * shareAt(k.wind, air.wind);
}

/** How strong the wind is `t` seconds in, against its usual 1: slow swells that never quite repeat, `gusts` (0 to 1) deep. */
export function gustAt(t: number, gusts: number): number {
  const swell = (0.5 + 0.5 * Math.sin(t * 0.55)) * (0.5 + 0.5 * Math.sin(t * 1.27 + 1.7));
  return 1 + gusts * (2.6 * swell - 0.65);
}

/** How much more is born for a camera moving at `speed`, so the air it drives into isn't emptier: twice at 7 m/s, no more than 4 times. */
export const busier = (speed: number) => Math.min(4, 1 + Math.abs(speed) / 7);

/** A run of even numbers from 0 to 1 for one kind at `t` on its clock: the same moment always gives the same ones. */
export function luckFrom(t: number, kind: string): () => number {
  let seed = Math.round(t * 1000);
  for (let i = 0; i < kind.length; i++) seed = Math.imul(seed ^ kind.charCodeAt(i), 0x01000193);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let z = Math.imul(seed ^ (seed >>> 15), seed | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many are born this tick of `dt` seconds at `rate` a second, `luck` (0 to 1) settling the part of one left over. */
export const bornIn = (rate: number, dt: number, luck: number) => Math.floor(rate * dt + luck);

/** How many seconds ahead of a moving camera its air is born, from and to, so it has swelled into sight by the time it is reached. */
const LEAD = [0.7, 1.6];

/**
 * Where round a camera at `eye` facing `forward` (level, one long), moving at `speed`, one of `kind` is born: [x, z],
 * from three numbers 0 to 1. It is a wedge ahead of the camera, as wide as the picture is there, open down the middle.
 */
export function placeFor(kind: string, eye: Vec3, forward: Vec2, speed: number, a: number, b: number): Vec2 {
  const k = KINDS[kind];
  const v = Math.max(0, speed);
  const near = k.near + v * LEAD[0];
  const ahead = near + a * (k.far + v * LEAD[1] - near);
  const side = b * 2 - 1;
  const aside = Math.sign(side) * k.clear + side * (2 + ahead * 0.8);
  return [eye[0] + forward[0] * ahead - forward[1] * aside, eye[2] + forward[1] * ahead + forward[0] * aside];
}

/** The rotation that turns an object's up (its Y) to `way`, one long and never straight down: [x, y, z, w]. */
export function upTo(way: Vec3): Quat {
  const [x, y, z] = way;
  const n = Math.hypot(z, x, 1 + y);
  return [z / n, 0, -x / n, (1 + y) / n];
}
