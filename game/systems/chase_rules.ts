// The rules of what chases a kart, splats it or is knocked away from it, worked out without a game: who a tomato and
// a nest are after, how far along a course one thing is from another, and how far a Honk reaches. Pure, like
// systems/item_rules.ts: systems/road_flight.ts, systems/loose_items.ts and systems/items.ts carry them out.
//
// A kart here is { on (whether items count for it now), number (which kart of the race it is, from 1), course, along
// (metres driven since the start) }, as systems/items_field.ts makes them.
import { GOOSE, RULES } from "../data/items";
import type { CourseLine, Vec3 } from "../data/shapes";

type Line = Pick<CourseLine, "length" | "closed">;
type Racer = { on: boolean; number: number; course: number; along: number };

/** Metres along a course from `from` to `to`, the way it is driven: 0 up to its length round a loop, less than 0 for behind on one with ends. */
export const onwards = (from: number, to: number, { length, closed }: Line) => (closed ? (((to - from) % length) + length) % length : to - from);

/** The same the short way, less than 0 for behind, round a loop too. */
export function gapBetween(from: number, to: number, line: Line): number {
  const on = onwards(from, to, line);
  return line.closed && on > line.length / 2 ? on - line.length : on;
}

/** A nest turns back for a leader this near behind it, round a loop, rather than fly all the way round; in metres. */
const TURNS_BACK = 60;
/** How far a nest at `from` has to fly to the leader at `to`: on along the course, or back (less than 0) if they are close behind it. */
export function flightTo(from: number, to: number, line: Line): number {
  const on = onwards(from, to, line);
  return line.closed && on > line.length - TURNS_BACK ? on - line.length : on;
}

/** The number of the kart a tomato let go of by kart `me` is after: the next one ahead of it in the race; 0 for none. */
export function justAhead(karts: readonly Racer[], me: Pick<Racer, "course" | "along">): number {
  let best: Racer | null = null;
  for (const k of karts) if (k.on && k.course === me.course && k.along > me.along && (best === null || k.along < best.along)) best = k;
  return best === null ? 0 : best.number;
}

/**
 * The number of the kart a nest let go of by kart number `by` is after: whoever leads now. 0 while that is the one
 * who let it go (it flies on until somebody passes them), and when nobody is left racing.
 */
export function inFront(karts: readonly Racer[], by: number): number {
  let best: Racer | null = null;
  for (const k of karts) if (k.on && (best === null || k.along > best.along)) best = k;
  return best === null || best.number === by ? 0 : best.number;
}

/** `lane` moved toward `to` by `most` metres at most. */
export const movedOver = (lane: number, to: number, most: number) => lane + Math.max(-most, Math.min(most, to - lane));

/** A flying pie is over a kart when it is this near along the course, in metres: further than the two can pass in a tick. */
const OVER = 1.2;
export const passesOver = (gap: number) => Math.abs(gap) <= OVER;

/** How far racer `racer`'s Honk reaches, in metres, and how hard it pushes, in m/s. */
export const honkOf = (racer: number) => {
  const more = racer === GOOSE ? RULES.goose : 1;
  return { reach: RULES.honkReach * more, push: RULES.honkPush * more };
};

/** The way [x, y, z] from `from` to `to` along the ground, one long; `ahead` ([x, y, z]) for two in one place. */
export function awayFrom(from: readonly number[], to: readonly number[], ahead: readonly number[]): Vec3 {
  const x = to[0] - from[0], z = to[2] - from[2];
  const far = Math.hypot(x, z);
  if (far > 0.05) return [x / far, 0, z / far];
  const flat = Math.hypot(ahead[0], ahead[2]) || 1;
  return [ahead[0] / flat, 0, ahead[2] / flat];
}

/**
 * Whether what a kart trails takes the blow: anything trailed takes one from behind, and only a hay bale takes a nest.
 * A hoist's bale falls on the kart itself, so nothing trailed takes that, a hay bale neither.
 */
export const takesBlow = ({ trails, bale, behind, nest }: { trails: boolean; bale: boolean; behind: boolean; nest: boolean }) => trails && (nest ? bale : behind);
