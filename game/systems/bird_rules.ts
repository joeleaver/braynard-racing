// The rules of the birds in the sky, worked out without a game: when they are out, and where. Pure: systems/birds.ts
// puts them in the world. Places are metres from the birds' home, headings radians (0 is −Z, growing to the left).
// Nothing is drawn by lot at the time: a flock's way over comes from the number of its crossing, so every machine sees
// the same birds.

import type { Circling, Crossing, Swarming } from "../data/birds";
import type { Quat, Vec2 } from "../data/shapes";

/** A soaring bird's kind, and where on its circle it starts: 0 to 1 of the way round. */
export type Soaring = Circling & { phase: number };
/** Where a soaring bird is, the way it goes and how fast it turns. */
type Flying = { x: number; z: number; heading: number; turn: number };
/** Where a whole flock is, the way it faces, and how far it is from its home. */
type Placed = { x: number; y: number; z: number; heading: number; away: number };
/** The part of systems/world.ts's `sky` that birds go by. */
type BirdSky = { hour: number; sunrise: number; sunset: number; air: { falls: string } };

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
/** `v` as an angle from −π to π. */
const angle = (v: number) => v - TAU * Math.round(v / TAU);
/** A number from 0 to 1 that looks like chance, always the same for the same `n` and `salt`. */
export const chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** How small a bird that is out of sight is: too small to draw, and still a size a matrix can be turned back from. */
export const GONE = 0.001;
/** How much faster than when it soars a bird flies off or comes back. */
const HURRY = 1.8;
/** The quickest a soaring bird turns, over what its circle asks for, and how soon it gets into a turn, in seconds. */
const NIMBLE = 1.6, SETTLES = 0.8;
/** How much higher it is by the time it is out of sight, in metres. */
const CLIMB = 60;

/** Whether birds with this card's { after, before, evening, wet } are out. The sky is systems/world.ts's `sky`; no time of day is midday. */
export function isOut(card: Pick<Circling, "after" | "before" | "wet" | "evening">, sky: BirdSky): boolean {
  if (sky.hour >= 0 && (sky.hour < sky.sunrise + card.after || sky.hour > sky.sunset - card.before)) return false;
  if (card.evening !== undefined && (sky.hour < 0 || sky.hour < sky.sunset - card.evening)) return false;
  return card.wet || !sky.air.falls;
}

/** How big a bird `away` metres from its home is, 1 its full size. */
export const sizeAt = (card: Pick<Circling, "far" | "fade">, away: number) => Math.max(GONE, smooth((card.far - away) / Math.max(1, card.fade)));

/** The middle of a soaring bird's circle at `clock`, [x, z]. */
function middleOf(card: Soaring, clock: number): Vec2 {
  const p = card.phase * TAU;
  return [card.wander * Math.sin(clock * 0.021 + p), card.wander * Math.sin(clock * 0.0137 + 2 * p + 1)];
}

/** How high a soaring bird `away` metres from home is at `clock`: up and down on the warm air, and higher the further off it goes. */
export const heightAt = (card: Soaring, clock: number, away: number) =>
  card.height * (1 + 0.12 * Math.sin(clock * 0.031 + card.phase * TAU)) + CLIMB * smooth((away - 2 * (card.radius + card.wander)) / card.far);

/** A soaring bird as the scene starts: on its circle if it is `out`, or out of sight. { x, z, heading, turn }. */
export function startSoaring(card: Soaring, clock: number, out: boolean): Flying {
  const a = card.phase * TAU, [mx, mz] = middleOf(card, clock);
  const rate = card.speed / card.radius;
  if (out) return { x: mx + card.radius * Math.cos(a), z: mz - card.radius * Math.sin(a), heading: a, turn: rate };
  return { x: card.far * Math.cos(a), z: -card.far * Math.sin(a), heading: angle(a - Math.PI / 2), turn: 0 };
}

/**
 * A soaring bird ({ x, z, heading, turn }) `dt` seconds on. Out, it makes for its circle and goes round it, left about;
 * told to go, it turns away from its home and flies off, and waits out of sight. It only ever steers, so whatever the
 * weather does it never jumps.
 */
export function soar(bird: Flying, card: Soaring, clock: number, out: boolean, dt: number): Flying {
  const [mx, mz] = middleOf(card, clock), home = Math.hypot(bird.x, bird.z);
  if (!out && home >= card.far) return { ...bird, turn: 0 };
  const dx = bird.x - mx, dz = bird.z - mz, d = Math.hypot(dx, dz);
  // Straight out from the middle of the circle, as a heading. Going round to the left is a quarter turn on from it.
  const outward = d > 0.01 ? Math.atan2(-dx, -dz) : bird.heading;
  const off = clamp((d - card.radius) / card.radius, -1, 1);
  const wanted = out ? outward + Math.PI / 2 + off * (Math.PI / 2) * 0.95 : outward;
  const rate = card.speed / card.radius;
  // Round the circle the way it wants to go turns all the while, so it aims off by that much.
  const steer = angle(wanted - bird.heading) * 0.9 + (out ? rate * (1 - Math.abs(off)) : 0);
  const turn = bird.turn + (clamp(steer, -rate * NIMBLE, rate * NIMBLE) - bird.turn) * Math.min(1, dt / SETTLES);
  const heading = angle(bird.heading + turn * dt);
  const v = card.speed * (1 + (HURRY - 1) * smooth((d - 2 * card.radius) / (3 * card.radius)));
  return { x: bird.x - Math.sin(heading) * v * dt, z: bird.z - Math.cos(heading) * v * dt, heading, turn };
}

/** How far over a soaring bird leans, in radians, left wing down in a left turn. */
export const leanOf = (card: Circling, turn: number) => clamp(turn / (card.speed / card.radius), -NIMBLE, NIMBLE) * (card.lean * Math.PI) / 180;

/** Which crossing, or which swarming, it is at `clock`, and how many seconds into it: { crossing, since }. */
export function crossingAt(card: Crossing | Swarming, clock: number): { crossing: number; since: number } {
  const crossing = Math.floor(clock / everyOf(card));
  return { crossing, since: clock - crossing * everyOf(card) };
}
/** One is over before the next begins, however the card is set. */
const everyOf = (card: Crossing | Swarming) => Math.max(card.every, card.flies === "swarms" ? card.aloft : (2 * card.far) / Math.max(0.1, card.speed));

/** The place a flock that swarms goes up from for the `n`th time, and came down in the time before: well round from the last. */
export function placeOf(card: Swarming, n: number): Vec2 {
  const a = n * 2.4 + (chance(n, 5) - 0.5) * 0.8, r = card.roam * (0.7 + 0.3 * chance(n, 6));
  return [r * Math.cos(a), -r * Math.sin(a)];
}

/**
 * Where a flock that swarms is `since` seconds after it went up for the `n`th time, as crossAt has it, or null once it is
 * down: up out of one place, over on a curve, and down into the next.
 */
export function swarmAt(card: Swarming, n: number, since: number): Placed | null {
  if (since >= card.aloft) return null;
  const u = since / card.aloft, s = smooth(u);
  const [ax, az] = placeOf(card, n), [bx, bz] = placeOf(card, n + 1), dx = bx - ax, dz = bz - az;
  // To one side of the straight way at the middle, by up to a third of it.
  const bow = (chance(n, 7) - 0.5) * 0.66, across = 4 * bow * s * (1 - s), turn = 4 * bow * (1 - 2 * s);
  return {
    x: ax + dx * s - dz * across,
    y: -card.under + (card.height + card.under) * smooth(u / 0.35) * smooth((1 - u) / 0.35),
    z: az + dz * s + dx * across,
    heading: Math.atan2(-(dx - dz * turn), -(dz + dx * turn)),
    away: 0,
  };
}

/**
 * Where a flock is `since` seconds into a crossing: { x, y, z, heading, away }, or null once it is over. Each comes from
 * its own side and passes its own way by the home, on a slow curve.
 */
export function crossAt(card: Crossing, crossing: number, since: number): Placed | null {
  const s = since * card.speed;
  if (s >= 2 * card.far) return null;
  const { heading: way, sin, cos, side, curve } = wayOver(card, crossing);
  const u = s / card.far - 1;
  const along = u * card.far, across = side + curve * (1 - u * u);
  return {
    x: -sin * along - cos * across,
    y: card.height * (1 + 0.06 * Math.sin(since * 0.11 + crossing)),
    z: -cos * along + sin * across,
    heading: angle(way + Math.atan2((-2 * curve * u) / card.far, 1)),
    away: Math.abs(along),
  };
}
type WayOver = { card: Crossing; crossing: number; heading: number; sin: number; cos: number; side: number; curve: number };
/** The way over of one crossing, kept while it is the one being asked for: it comes from the card and the number alone. */
let way: WayOver | null = null;
function wayOver(card: Crossing, crossing: number): WayOver {
  if (way?.card === card && way.crossing === crossing) return way;
  const heading = chance(crossing, 1) * TAU;
  return (way = {
    card, crossing, heading, sin: Math.sin(heading), cos: Math.cos(heading),
    side: (chance(crossing, 2) * 2 - 1) * card.aside,
    curve: (chance(crossing, 3) < 0.5 ? -1 : 1) * card.far * 0.12,
  });
}

/** The rotation of a bird going `heading`, leaning `lean` radians to its left: [x, y, z, w]. */
export function facing(heading: number, lean: number): Quat {
  const sy = Math.sin(heading / 2), cy = Math.cos(heading / 2), sz = Math.sin(lean / 2), cz = Math.cos(lean / 2);
  return [sy * sz, sy * cz, cy * sz, cy * cz];
}

/** The other way about: the { heading, turn } of a soaring bird whose rotation is what `facing` and `leanOf` made of them. */
export function turningBy(card: Circling, [x, y, z, w]: Quat): { heading: number; turn: number } {
  const lean = Math.asin(clamp(2 * (x * y + z * w), -1, 1));
  return { heading: 2 * Math.atan2(y, w), turn: ((lean * 180) / Math.PI / card.lean) * (card.speed / card.radius) };
}
