// The rules of how a racer lives while they drive, worked out without a game: how far they steer, who passed whom, and
// which reaction plays. Pure, like systems/item_rules.ts: systems/racer_life.ts carries them out.
//
// A kart here is { who (a number of its own, 1 to 30), at: [x, y, z], way: [east, south] (the way it is going along the
// ground, one long), speed, spinning, out (parked, just put somewhere else, or otherwise not to be reacted to) }.
//
// Who passed whom goes by memory, not by one tick to the next: a racer remembers who was clearly ahead and who clearly
// behind, and a pass is somebody going from one to the other. So a bend can't hide one, and two level karts don't make one
// by turning. What is remembered is two whole numbers with a bit for each kart: `front` and `back`.
import type { Vec2, Vec3 } from "../data/shapes";

/** A kart, as told above. */
export type RacerKart = { who: number; at: Vec3; way: Vec2; speed: number; spinning: boolean; out: boolean };
/** A pass: what kind, the other kart's place in `karts`, and how far off it is in metres. */
export type Pass = { kind: number; other: number; off: number };

export const NOTHING = 0, PASS = 1, PASSED = 2, SPIN = 3;

/** Seconds after a reaction in which another pass is let go by. */
export const QUIET = 3;
/** Seconds without a pass between two racers before one is worth a reaction again, counted from the last pass either way. */
export const SAME = 6;
/** How far ahead or behind is clearly so, in metres. Side by side is neither. */
export const PAST = 1.5;
/** Karts further apart than this across the road, or in height, don't notice each other; in metres. */
const ASIDE = 7, APART = 3;
/** Slower than this nobody is passing anybody, in m/s. */
const CRAWL = 4;
/** A kart that moved further than this in a tick was put there, in metres. */
const PUT = 3;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** `v` on its way to `to`, quicker the further off it is: `rate` is the share of the way in a second, at first. It arrives. */
export const ease = (v: number, to: number, rate: number, dt: number) => (Math.abs(to - v) < 0.001 ? to : v + (to - v) * Math.min(1, rate * dt));

/** `v` on its way to `to` at an even pace: `per` in a second. */
export const toward = (v: number, to: number, per: number, dt: number) => v + clamp(to - v, -per * dt, per * dt);

/** How far they steer: the wheel as it is asked for up to 1, and in a drift from 1 (steered against) to 2 (held tight). */
export function turnFor(steer: number, drift: number, spinning: boolean): number {
  if (spinning) return 0;
  return drift === 0 ? clamp(steer, -1, 1) : drift * (1.5 + 0.5 * clamp(steer * drift, -1, 1));
}

/** Whether a kart's spin, with `was` seconds left a tick ago and `left` now, was ended before its time. */
export const cutShort = (was: number, left: number, dt: number) => left === 0 && was > 2 * dt;

/** Whether a kart now at `at` was put there, rather than drove there from `was` a tick ago. */
export const wasPut = (was: Vec3, at: Vec3) => Math.hypot(at[0] - was[0], at[1] - was[1], at[2] - was[2]) > PUT;

const ahead = (from: Vec3, way: Vec2, to: Vec3) => (to[0] - from[0]) * way[0] + (to[2] - from[2]) * way[1];
const across = (from: Vec3, way: Vec2, to: Vec3) => (to[2] - from[2]) * way[0] - (to[0] - from[0]) * way[1];

/** The side of kart `a` that `b` is on: -1 left, 1 right. */
export const sideOf = (a: RacerKart, b: RacerKart) => (across(a.at, a.way, b.at) < 0 ? -1 : 1);

/** The way two karts go together, one long: half way between their own. Null when they go apart. One that spins or stands goes no way. */
export function together(a: RacerKart, b: RacerKart): Vec2 | null {
  const goes = (kart: RacerKart) => !kart.spinning && kart.speed >= CRAWL;
  if (!goes(a) || !goes(b)) return goes(a) ? a.way : goes(b) ? b.way : null;
  if (a.way[0] * b.way[0] + a.way[1] * b.way[1] <= 0.5) return null;
  const way = [a.way[0] + b.way[0], a.way[1] + b.way[1]], long = Math.hypot(way[0], way[1]);
  return [way[0] / long, way[1] / long];
}

/** How far kart `b` is ahead of kart `a` on the way they go together, in metres; null when they have nothing to do with each other. */
export function lead(a: RacerKart, b: RacerKart): number | null {
  const way = a.out || b.out ? null : together(a, b);
  if (way === null || Math.abs(across(a.at, way, b.at)) > ASIDE || Math.abs(a.at[1] - b.at[1]) > APART) return null;
  return ahead(a.at, way, b.at);
}

/**
 * The passes of this tick for kart `me` (its place in `karts`), who remembers `front` and `back`: `passes`, the nearest
 * first, each { kind, other (a place in `karts`), off (metres) }, and what it remembers now. Nobody passes in a spin.
 */
export function passesFor(karts: RacerKart[], me: number, front: number, back: number): { passes: Pass[]; front: number; back: number } {
  const mine = karts[me], passes: Pass[] = [];
  const now = { front: 0, back: 0 };
  karts.forEach((other, i) => {
    const by = i === me ? null : lead(mine, other);
    if (by === null) return;
    const bit = 1 << other.who, off = Math.hypot(other.at[0] - mine.at[0], other.at[2] - mine.at[2]);
    if (by >= PAST && (back & bit) !== 0 && !other.spinning) passes.push({ kind: PASSED, other: i, off });
    if (by <= -PAST && (front & bit) !== 0 && !mine.spinning) passes.push({ kind: PASS, other: i, off });
    // Side by side, it stays as it was.
    if (by >= PAST || (by > -PAST && (front & bit) !== 0)) now.front |= bit;
    if (by <= -PAST || (by < PAST && (back & bit) !== 0)) now.back |= bit;
  });
  return { passes: passes.sort((a, b) => a.off - b.off), ...now };
}

/**
 * Whether a racer reacts to `kind` about `who` now. A spin always wins. Anything else waits its turn: never over a
 * reaction that is playing, nor just after one, nor about the same racer again so soon, as when two swap places.
 */
export function reacts({ reaction, quiet, about, aboutFor }: Record<string, number>, kind: number, who: number): boolean {
  if (kind === SPIN) return true;
  return reaction === NOTHING && quiet <= 0 && !(who === about && aboutFor > 0);
}
