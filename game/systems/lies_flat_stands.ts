// The rules of stands: several tufts baked into one plant (wheat, nine to a stand), of which only the tufts in a
// kart's lane go down. The game doesn't know where a stand's tufts are, only its middle, so what it tells a stand is
// lanes: lines through it, four at most, each bent as much as the path of the kart that made it, and with how far
// along it a kart has come. A kart that steers makes a new lane where its path leaves the last one. Pure, like
// systems/lies_flat_rules.ts, which has the rules of plants that go down whole; systems/lies_flat.ts asks the plants
// and tells them, and materials/plant.material.wgsl bends each tuft by the sums of `tuftLying`.
//
// What a kart may do to a tuft that is down is keep it there. So a lane stays where it is from when its first tuft is
// down; a kart that comes while a lane may be rising gets another one; and a tuft in several lies the way of the
// first. A stand whose lanes are all in use takes no more: that kart leaves it as it is.
import type { Vec3 } from "../data/shapes";
import { UPRIGHT, pushedBy } from "./lies_flat_rules";
import type { Mover, Plant } from "./lies_flat_rules";

/** The line a kart goes along: through `from`, its way there, and its bend (`Mover`). */
export type Line = { from: Vec3; way: Vec3; bend: number };
/** A lane through a stand: when a kart was last on it and when the first one was, the line it is on, `from` being how far along it one has come, and whether it is down from end to end. */
export type Lane = Line & { time: number; began: number; down: boolean };
/** How many lanes a stand has: the material's. With two, a kart that keeps steering leaves a fifth of what is under it standing. */
export const LANES = 4;
/** A stand's lanes, by number. */
export type Lanes = (Lane | undefined)[];
/** Stands told the same thing about one of their lanes: that a kart is on it now, and, where it changes, its `line`; `began` where it is a new one. */
export type LaneTelling = { lane: number; plants: number[]; line?: Line; began: boolean };

/** Two ways this near each other (the cosine between them, 15 degrees) are along one lane. */
const SAME_WAY = 0.966;
/** A kart that passes a stand's middle this near a lane, in metres, is on that lane. */
const ON_LANE = 0.25;
/** Seconds after its last kart for which all of a lane is surely still down: the material's shortest `stays`. */
const HELD = 2 * 0.6;
/** Seconds after its last kart by which a lane is as good as upright (within 5 %): the longest `stays`, and one to rise. */
const RISEN = 2 * 1.4 + 1;
/** How much of a stand's `spread` counts to the side: few tufts are right at the edge, and a lane there would keep others out. */
const SIDE = 0.8;
/** A bend below this, in turns of one radian a metre, is none. */
const STRAIGHT = 0.001;

/** How far `place` is to the side of a line, in metres: above 0 is the side a bend above 0 turns to. */
function aside(place: readonly number[], { from, way, bend }: Line): number {
  const f = (place[0] - from[0]) * way[0] + (place[2] - from[2]) * way[2];
  const a = (place[0] - from[0]) * way[2] - (place[2] - from[2]) * way[0];
  // From the circle's edge towards its middle, put so that no bend at all is no special case.
  return (2 * a - bend * (f * f + a * a)) / (1 + Math.hypot(bend * f, 1 - bend * a));
}
/** How far along a line `place` is from its `from`, in metres: below 0 is behind. */
function ahead(place: readonly number[], { from, way, bend }: Line): number {
  const f = (place[0] - from[0]) * way[0] + (place[2] - from[2]) * way[2];
  const a = (place[0] - from[0]) * way[2] - (place[2] - from[2]) * way[0];
  return Math.abs(bend) < STRAIGHT ? f : Math.atan2(bend * f, 1 - bend * a) / bend;
}
/** A line's way `on` metres along it. */
function wayAt({ way, bend }: Line, on: number): Vec3 {
  const c = Math.cos(bend * on), s = Math.sin(bend * on);
  return [way[0] * c + way[2] * s, 0, way[2] * c - way[0] * s];
}
/** The same line from `on` metres further along it. */
function further(line: Line, on: number, y: number): Line {
  const { from, way, bend } = line;
  // The chord from here to there goes halfway between the two ways.
  const mid = wayAt(line, on / 2), long = Math.abs(bend) < STRAIGHT ? on : (2 / bend) * Math.sin((bend * on) / 2);
  return { from: [from[0] + mid[0] * long, y, from[2] + mid[2] * long], way: wayAt(line, on), bend };
}
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[2] * b[2];

/** Whether a kart goes along a lane, either way if it is down. */
function along(lane: Lane, place: readonly number[], kart: Line): boolean {
  const same = dot(wayAt(lane, ahead(kart.from, lane)), kart.way);
  if (Math.abs(same) < SAME_WAY || (same < 0 && !lane.down)) return false;
  return Math.abs(aside(place, lane) - Math.sign(same) * aside(place, kart)) < ON_LANE;
}

type Life = { time: number; began: number };
/** Whether lane `k` decides the way of a tuft that is also in lane `n`: it came first, and wasn't upright yet when `n` came. */
function decides(lanes: readonly (Life | undefined)[], k: number, n: number): boolean {
  const first = lanes[k], then = lanes[n];
  if (k === n || first === undefined || then === undefined) return false;
  return (first.began < then.began || (first.began === then.began && k < n)) && first.time + RISEN > then.began;
}

/**
 * The number of a lane a new kart can have, or null: one that is upright, and that no lane still in use looks to for
 * its way. Those tufts would turn over if it became another's.
 */
function free(lanes: Lanes, now: number): number | null {
  const kept: number[] = [];
  lanes.forEach((lane, n) => {
    if (lane !== undefined && now - lane.time <= RISEN) kept.push(n);
  });
  // Grows as it goes: what decides for a lane may itself look to another.
  for (const n of kept) for (let k = 0; k < LANES; k++) if (!kept.includes(k) && decides(lanes, k, n)) kept.push(k);
  for (let n = 0; n < LANES; n++) if (!kept.includes(n)) return n;
  return null;
}

/**
 * One kart in one field of stands `spread` metres from their middles to their edges: puts down its lane in each stand
 * it reaches, in the field's own memory `known`, and answers what to tell them. All of them take the time `now`.
 */
export function driveThrough(known: Map<number, Lanes>, near: readonly Plant[], kart: Mover, now: number, reach: number, width: number, spread: number): LaneTelling[] {
  const told: LaneTelling[] = [];
  const line: Line = { from: kart.at, way: kart.way, bend: kart.bend };
  const tell = (plant: number, lane: number, its: Line | undefined, began: boolean) => {
    const same = told.find((t) => t.lane === lane && t.line === its && t.began === began);
    if (same !== undefined) same.plants.push(plant);
    else told.push({ lane, plants: [plant], line: its, began });
  };
  /** Whether a lane that has come this far is down to the stand's far edge. */
  const isDown = (place: readonly number[], lane: Line) => pushedBy(ahead(place, lane) + spread, reach) === 1;

  for (const { plant, place } of near) {
    if (Math.abs(aside(place, line)) > width / 2 + spread * SIDE) continue;
    const on = ahead(place, line);
    // Past it, or its near edge not in reach yet.
    if (on < -spread || on - spread >= reach) continue;

    const lanes = known.get(plant) ?? [];
    const n = lanes.findIndex((lane) => lane !== undefined && now - lane.time <= HELD && along(lane, place, line));
    const lane = lanes[n];
    if (lane === undefined) {
      const next = free(lanes, now);
      if (next === null) continue;
      lanes[next] = { ...line, time: now, began: now, down: isDown(place, line) };
      known.set(plant, lanes);
      tell(plant, next, line, true);
      continue;
    }

    lane.time = now;
    if (lane.down) {
      tell(plant, n, undefined, false);
      continue;
    }
    // While none of it is all the way down, it goes where the kart goes. From then on it only comes further along its
    // own line, never back.
    const left = ahead(place, lane), step = ahead(kart.at, lane);
    const next = left - spread > reach / 2 && on <= left ? line : step > 0 ? further(lane, step, kart.at[1]) : undefined;
    if (next !== undefined) {
      Object.assign(lane, next);
      lane.down = isDown(place, lane);
    }
    tell(plant, n, next, false);
  }
  return told;
}

/** What a stand was told of one lane. */
export type Told = Line & Life;

/**
 * How far over the tuft whose foot is at `foot` is, 0 to 1 (a little below 0 as it springs past upright), and which
 * way it lies, `stays` seconds after which it rises: `stand` in the material, for the tests.
 */
export function tuftLying(lanes: readonly (Told | undefined)[], foot: readonly number[], now: number, stays: number, reach: number, width: number): { over: number; way: Vec3 } {
  // It is as far over as the lane that has it furthest, and lies the way of the one that came first.
  const within: number[] = [];
  let n = -1, over = 0;
  for (let k = 0; k < lanes.length; k++) {
    const lane = lanes[k];
    within[k] = 0;
    if (lane === undefined) continue;
    const t = Math.min(1, Math.max(0, (Math.abs(aside(foot, lane)) - (width / 2 - 0.08)) / 0.16));
    within[k] = 1 - t * t * (3 - 2 * t);
    const rise = now - lane.time - stays;
    if (within[k] === 0 || rise > 2.5) continue;
    const its = pushedBy(ahead(foot, lane), reach) * within[k] * (rise < 0 ? 1 : Math.exp(-3 * rise) * Math.cos(7 * rise));
    if (n < 0 || Math.abs(its) > Math.abs(over)) [n, over] = [k, its];
  }
  if (n < 0) return { over, way: [0, 0, -1] };
  for (let hop = 1; hop < LANES; hop++) for (let k = 0; k < lanes.length; k++) if (within[k] > 0.1 && decides(lanes, k, n)) n = k;
  const lane = lanes[n]!;
  return { over, way: wayAt(lane, ahead(foot, lane)) };
}

/** Forgets the stands that are upright again. */
export function forgetStands(known: Map<number, Lanes>, now: number): void {
  for (const [plant, lanes] of known) if (lanes.every((lane) => lane === undefined || now - lane.time > UPRIGHT)) known.delete(plant);
}
