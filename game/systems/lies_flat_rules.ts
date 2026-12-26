// The rules of plants that lie down under a kart, worked out without a game: which plants a kart is over, how far
// each has gone over, and what a second kart changes. Pure: systems/lies_flat.ts asks the plants and tells them,
// and materials/plant.material.wgsl bends them by the same sums, so change `pushed` and `UPRIGHT` with it.
//
// The one rule that matters: a hit only ever puts a plant further down. A plant that is down stays down, lying the
// way it already lies, until a kart is at its foot again; then it only lies there longer.

import type { Vec3 } from "../data/shapes";

/**
 * A kart on the move: its middle, the way it goes along the ground (one long, y 0), and how much it turns, in radians
 * a metre: 0 is straight on, above 0 turns as a turn about +y does. It is its path that counts, not which way it faces:
 * a kart that was hit spins and slides straight on.
 */
export type Mover = { at: Vec3; way: Vec3; bend: number };
/** What a plant was last told: when, by a kart where, and the way it lies; and how far over that puts it, 0 to 1. */
export type Hit = { time: number; from: Vec3; way: Vec3; push: number };
/** One of a field's plants, as `object.scatter.near` gives it. */
export type Plant = { plant: number; place: readonly number[] };
/** Plants told the same thing. `from` and `way` are left out where they keep what they had. */
export type Telling = { plants: number[]; from?: Vec3; way?: Vec3 };

/** Seconds after its last hit by which every plant is upright and still again: the material's longest `stays`, 1.4 times it, and 2.5 to rise. */
export const UPRIGHT = 2 * 1.4 + 2.5;
/** Two ways this near each other (the cosine between them) are one way: a kart steering, or one following another. */
const SAME_WAY = 0.9;

/** The slowest a kart pushes plants over, in m/s: one standing in a field lets them up round it. */
export const MOVING = 0.5;

/** The tightest a kart's line bends: a circle of 2 m. One that spins on the spot goes nowhere much. */
const MOST_BEND = 0.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How much of a tick's own bend counts, the rest being what it was: a bump jolts a kart's way for a tick or two. */
const NEW_BEND = 0.6;

/** A kart as plants meet it, from its place, its velocity and what it `was` a tick of `dt` seconds ago, or null while it stands or only drops. */
export function moverOf(at: readonly number[], velocity: readonly number[], was: Mover | undefined, dt: number): Mover | null {
  const speed = Math.hypot(velocity[0], velocity[2]);
  if (speed <= MOVING) return null;
  const way: Vec3 = [velocity[0] / speed, 0, velocity[2] / speed];
  let bend = 0;
  if (was !== undefined && dt > 0) {
    const turned = Math.atan2(was.way[2] * way[0] - was.way[0] * way[2], was.way[0] * way[0] + was.way[2] * way[2]);
    bend = was.bend + (clamp(turned / (speed * dt), -MOST_BEND, MOST_BEND) - was.bend) * NEW_BEND;
  }
  return { at: [at[0], at[1], at[2]], way, bend };
}

/** The same kart a tick ago: the nearest one, if within a metre. No kart gets that far in a tick, nor that near another. */
export function sameKart(at: readonly number[], were: readonly Mover[]): Mover | undefined {
  let nearest: Mover | undefined, least = 1;
  for (const was of were) {
    const away = Math.hypot(was.at[0] - at[0], was.at[2] - at[2]);
    if (away < least) [nearest, least] = [was, away];
  }
  return nearest;
}

/** How far a plant at `place` is ahead of a kart, in metres along the kart's way: below 0 is behind its middle. */
const ahead = (place: readonly number[], at: Vec3, way: Vec3) => (place[0] - at[0]) * way[0] + (place[2] - at[2]) * way[2];

/** How far over a plant `on` metres ahead of a kart goes, 0 to 1: not yet at `reach`, all the way from half of that. */
export function pushedBy(on: number, reach: number): number {
  const t = clamp((Math.max(on, 0) / reach - 0.5) / 0.5, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

/** The same for a plant at `place`. */
export const pushed = (place: readonly number[], at: Vec3, way: Vec3, reach: number) => pushedBy(ahead(place, at, way), reach);

/** Whether a plant's foot is in the lane a kart leaves, `width` metres across. */
export const inLane = (place: readonly number[], kart: Mover, width: number) =>
  Math.abs((place[0] - kart.at[0]) * kart.way[2] - (place[2] - kart.at[2]) * kart.way[0]) <= width / 2;

/** What a hit at `now` leaves a plant with that last had `was`, or null if it changes nothing. */
export function hit(was: Hit | undefined, place: readonly number[], kart: Mover, now: number, reach: number): Hit | null {
  const push = pushed(place, kart.at, kart.way, reach);
  if (was === undefined || now - was.time > UPRIGHT) return push > 0 ? { time: now, from: kart.at, way: kart.way, push } : null;
  // Down already, or getting up: it waits for the kart to be at its foot, and lies the way it lay.
  if (was.push === 1) return push === 1 ? { ...was, time: now } : null;
  // On its way down, the kart it goes down before coming on.
  if (was.way[0] * kart.way[0] + was.way[2] * kart.way[2] > SAME_WAY) return push >= was.push ? { time: now, from: kart.at, way: kart.way, push } : null;
  // Half down before one kart, and another comes from elsewhere: it goes on down the way it was going.
  const on = pushed(place, kart.at, was.way, reach);
  return push === 1 && on >= was.push ? { time: now, from: kart.at, way: was.way, push: on } : null;
}

/**
 * One kart in one field: puts down what it is over in `hits`, the field's own memory by plant number, and answers
 * what to tell the plants. All of them take the time `now`.
 */
export function driveOver(hits: Map<number, Hit>, near: readonly Plant[], kart: Mover, now: number, reach: number, width: number): Telling[] {
  const held: Telling = { plants: [] };
  const fell: Telling = { plants: [], from: kart.at, way: kart.way };
  const pressed: Telling = { plants: [], from: kart.at };
  for (const { plant, place } of near) {
    if (!inLane(place, kart, width)) continue;
    const was = hits.get(plant);
    const is = hit(was, place, kart, now, reach);
    if (is === null) continue;
    hits.set(plant, is);
    (is.way === kart.way ? fell : is.from === kart.at ? pressed : held).plants.push(plant);
  }
  return [held, fell, pressed].filter((t) => t.plants.length > 0);
}

/** Forgets the plants that are upright again, so the memory of a field is only what is down in it. */
export function forget(hits: Map<number, Hit>, now: number): void {
  for (const [plant, was] of hits) if (now - was.time > UPRIGHT) hits.delete(plant);
}
