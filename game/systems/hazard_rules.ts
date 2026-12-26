// The rules of a course's hazards, worked out without a game: where each is at any moment, what of the road it takes
// up, what a touch does, and the lane a rival picks past it. Pure: systems/hazards.ts puts them in the world and
// systems/rivals.ts steers by them.
//
// Nothing here is drawn by lot. A hazard goes by one clock, the seconds since its race moved off its grid
// (`hazardClock` on the road_race card), so where it will be when a kart gets there is known. Lanes are metres right
// of the course's line. A hazard is an entry of a course's `hazards` (data/courses.ts): { kind, d (metres along the
// line), and for mud `to` (where it ends) and `side` (1 the right half of the road, -1 the left) }.
import type { Hazard, Vec3 } from "../data/shapes";
import { COWS, HOIST, MUD_SHORT } from "../data/hazards";

/** A cow's leap, told of at `leapFrom`. */
export type Leap = { at: number; from: number; to: number; went: number };
/** The last leap of each cow, by cow, without how far it went; none for one that hasn't leapt. */
type Leaps = readonly (Omit<Leap, "went"> | null | undefined)[];
/** Where a cow of the file is, told of at `fileAt`. */
export type Cow = { lane: number; up: number; out: boolean; ahead: number | null };
type Cows = Extract<Hazard, { kind: "cows" }>;
/** The cows as they stand in a race: with each one's last leap, if it has leapt. */
export type LiveCows = Cows & { leapt: Omit<Leap, "went">[] };
/** A hazard as it stands in a race. */
export type LiveHazard = LiveCows | Exclude<Hazard, Cows>;
/** Something as a box on the road, told of at `meets`. */
export type RoadBox = { at: readonly number[]; across: readonly number[]; half: number[]; high: number };
type KartBox = { at: readonly number[]; forward: readonly number[]; right: readonly number[] };

const mod = (v: number, by: number) => ((v % by) + by) % by;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Where a cow that has leapt ({ at (the clock then), from, to }, metres right of its place in the file) is at `clock`:
 * { aside, up }, in metres, if no cow is in its way. It comes down, stands a moment, and is back in its place by trotting
 * after it, or, ahead of it, by waiting for it.
 */
export function leapAt(leapt: Omit<Leap, "went"> | null | undefined, clock: number): { aside: number; up: number } {
  if (!leapt || !(leapt.at > 0) || clock < leapt.at) return { aside: 0, up: 0 };
  const { from, to } = leapt, t = clock - leapt.at, u = Math.min(1, t / COWS.air);
  // Up at once and most of the way over early, so it is off the kart before that is under it.
  if (u < 1) return { aside: from + (to - from) * (1 - (1 - u) ** 2), up: COWS.jump * Math.sin(u ** 0.6 * Math.PI) };
  const down = t - COWS.air, stood = Math.min(down, COWS.rests);
  // Its place walks on to the left all the while.
  if (to > 0) return { aside: Math.max(0, to + COWS.speed * (stood - (down - stood))), up: 0 };
  return { aside: Math.min(0, to + COWS.speed * down), up: 0 };
}

/** Half of the round the file walks, in metres: a cow's place goes from this far right to this far left, and round again, unseen. */
const ROUND = (COWS.count * COWS.apart) / 2;
const placeOf = (i: number, clock: number) => ROUND - mod(clock * COWS.speed + i * COWS.apart, 2 * ROUND);

/**
 * Where every cow of the file is at `clock`, having last leapt as `leapts` says (by cow, from 0; none for one that
 * hasn't): [{ lane, up (how high it is), out (whether it is out of its sheds), ahead (the cow in front, null for the
 * first) }]. All walk right to left, round and round. None comes nearer the one in front than `COWS.near`: it waits
 * for it, or is crowded back by it.
 */
export function fileAt(clock: number, leapts: Leaps = []): Cow[] {
  const file: Cow[] = Array(COWS.count);
  // The first is the one whose place is furthest left; each after it has the number before.
  let i = 0, place = placeOf(0, clock), ahead: number | null = null;
  for (let n = 1; n < COWS.count; n++) if (placeOf(n, clock) < place) place = placeOf((i = n), clock);
  for (let n = 0; n < COWS.count; n++, place += COWS.apart) {
    const { aside, up } = leapAt(leapts[i], clock);
    let lane = place + aside;
    if (ahead !== null) lane = Math.max(lane, file[ahead].lane + COWS.near);
    file[i] = { lane, up, out: Math.abs(lane) < COWS.shed, ahead };
    ahead = i;
    i = i === 0 ? COWS.count - 1 : i - 1;
  }
  return file;
}

/** Where cow `i` (from 0) is at `clock`, as `fileAt` says. */
export const cowAt = (i: number, clock: number, leapts: Leaps = []) => fileAt(clock, leapts)[i];

/** A cow that comes down this far from a kart's middle, in metres, is clear of it and of the view of whoever follows it. */
const CLEARS = COWS.long + 0.6;

/**
 * The leap of cow `i`, which a kart has touched at `clock`, `past` metres right of its middle: { at, from, to, went (1
 * right, -1 left: the kart is shoved the other way) }. It comes down `COWS.leaps` from the kart, on the side of it that
 * the cow is on. Only where that is no good does it go over the kart instead: the cow in front is there, or its shed
 * is, or a kart that won't go has kept it so long that it wouldn't be home before its place comes round again. By the
 * sheds, well off the road, neither may do: then it makes for home.
 */
export function leapFrom(i: number, clock: number, leapts: Leaps, past: number): Leap {
  const { lane } = cowAt(i, clock, leapts), kart = lane + past, place = placeOf(i, clock);
  // Its place as it comes down.
  const then = place - COWS.speed * COWS.air, room = COWS.shed - COWS.long;
  const file = fileAt(clock + COWS.air, leapts), { ahead } = file[i];
  const landing = (went: number) => {
    let to = clamp(kart + went * COWS.leaps, -room, room);
    if (went < 0 && ahead !== null) to = Math.max(to, file[ahead].lane + COWS.near);
    // It trots at twice the file's speed, and is home once the one behind it can be.
    const home = COWS.rests + (to + COWS.shed + COWS.near) / (2 * COWS.speed), round = (then + ROUND) / COWS.speed;
    const good = went * (to - kart) >= CLEARS && (went < 0 || home < round);
    return { good, leap: { at: clock, from: lane - place, to: to - then, went } };
  };
  const away = landing(past < 0 ? 1 : -1);
  if (away.good) return away.leap;
  const over = landing(past < 0 ? -1 : 1);
  if (over.good) return over.leap;
  return { at: clock, from: lane - place, to: Math.min(0, -COWS.shed - COWS.near - then), went: -1 };
}

/** How far into its turn the bale on `side` (-1 left, 1 right) is at `clock`, in seconds. */
const turnOfBale = (side: number, clock: number) => mod(clock + (side > 0 ? 0 : HOIST.every / 2), HOIST.every);

/** Whether the bale on `side`, which struck a kart at `struck` (0 for not), is still in the turn it did that in. */
export const springing = (side: number, clock: number, struck: number) => struck > 0 && clock >= struck && clock - struck < HOIST.every - turnOfBale(side, struck);

/** Where the bale on `side` is at `clock`, having last struck a kart at `struck`: { up (metres from the road to its bottom), swing (metres to its side) }. */
export function baleAt(side: number, clock: number, struck = 0): { up: number; swing: number } {
  if (springing(side, clock, struck)) {
    // Off the kart it springs back up, and hangs there until its next turn.
    const from = baleAt(side, struck).up, left = Math.max(0, 1 - (clock - struck) / HOIST.springs);
    return { up: HOIST.top - (HOIST.top - from) * left ** 2, swing: 0 };
  }
  let t = turnOfBale(side, clock);
  if (t < HOIST.creaks) return { up: HOIST.top, swing: HOIST.swings * Math.sin((t / HOIST.creaks) * 4 * Math.PI) };
  t -= HOIST.creaks;
  if (t < HOIST.falls) return { up: HOIST.top * (1 - (t / HOIST.falls) ** 2), swing: 0 };
  t -= HOIST.falls;
  if (t < HOIST.sits) return { up: 0, swing: 0 };
  return { up: HOIST.top * Math.min(1, (t - HOIST.sits) / HOIST.hauled), swing: 0 };
}

/** Whether the bale on `side` starts to creak, or lands, in the `dt` seconds up to `clock`. */
export function baleDoes(side: number, clock: number, dt: number) {
  const t = turnOfBale(side, clock);
  // A hair after, so a moment that falls right on a tick counts once, however the sums round.
  const passed = (at: number) => mod(t - at - 1e-4, HOIST.every) < dt;
  return { creaks: passed(0), lands: passed(HOIST.creaks + HOIST.falls) };
}

/**
 * What of the road hazard `h` takes up at `clock`, for anyone driving through: [[from, to]], in lanes. `half` is half the road's width.
 * Cows are where they have leapt to (`h.leapt`, by cow, if any has); a bale that sprang up early is counted as if it hadn't.
 */
export function takenBy(h: LiveHazard, clock: number, half: number): number[][] {
  if (h.kind === "cows") {
    return fileAt(clock, h.leapt).filter((c) => c.out).map((c) => [c.lane - COWS.long, c.lane + COWS.long]);
  }
  if (h.kind === "hoist") {
    return [-1, 1].filter((side) => baleAt(side, clock).up < HOIST.clears).map((side) => [side * HOIST.aside - HOIST.half, side * HOIST.aside + HOIST.half]);
  }
  return [h.side > 0 ? [MUD_SHORT, half] : [-half, -MUD_SHORT]];
}

/** What of [-wide, wide] is left with `taken` gone from it, each made `by` wider both ways: [[from, to]], left to right. */
export function openBeside(taken: number[][], wide: number, by = 0): number[][] {
  let left = [[-wide, wide]];
  for (const [lo, hi] of taken) left = left.flatMap(([a, b]) => [[a, Math.min(b, lo - by)], [Math.max(a, hi + by), b]].filter(([p, q]) => q > p));
  return left;
}

/** A rival looks this far ahead for a hazard, in metres, and minds it until its tail is this far past. */
const SEEN = 60;
const TAIL = 2;
/** It keeps its middle this far from a thing, in metres: half its width and some for its hands. Its wheels only have to miss mud. */
const ROOM = 1;
const ROOM_MUD = 0.7;
/** It works with the clock from this much before it gets there to this much after, in seconds, and more the further off that is. */
const EARLY = 0.15;
const GUESS = 0.12;
const LOOKS = 0.1;
/** It moves over at about this speed, in m/s, and slows for a thing it can't be past in time, this hard (m/s2) and not below this. */
const OVER = 3.5;
const EASES = 5;
const SLOWEST = 8;

/** Metres from a kart at `d` to hazard `h`: 0 beside it, null once past it. `length` is a loop's, Infinity on a line with ends. */
export function metresTo(h: Hazard, d: number, length: number): number | null {
  const long = (h.to ?? h.d) - h.d + TAIL;
  const past = length === Infinity ? d - h.d : mod(d - h.d, length);
  if (past >= 0 && past <= long) return 0;
  if (length === Infinity) return past < 0 ? -past : null;
  return length - past;
}

/**
 * The lane a rival drives, which wants to be in `lane`: that one, unless a hazard will be in it when the rival gets
 * there, and then the clear one it has least to move over for. It is `d` metres along the line, `offset` right of it,
 * at `speed`; `half` answers half the road's width at a place on it. Gives { lane, most (the speed it may go: less than
 * it wants when it can't be across in time) }.
 */
export function laneClear(hazards: LiveHazard[], clock: number, { d, offset, speed, lane, length, half }: { d: number; offset: number; speed: number; lane: number; length: number; half: (d: number) => number }): { lane: number; most: number } {
  let next: { h: LiveHazard; ahead: number } | null = null;
  for (const h of hazards) {
    const ahead = metresTo(h, d, length);
    if (ahead !== null && ahead <= SEEN && (next === null || ahead < next.ahead)) next = { h, ahead };
  }
  if (next === null) return { lane, most: Infinity };
  const { h, ahead } = next;
  const road = half(h.d);
  const v = Math.max(speed, 5);
  const there = ahead / v;
  const wide = road - 1;
  // Where its middle may be, if it gets there at `there`, give or take `slack`.
  const openWithin = (slack: number) => {
    if (h.kind === "mud") return openBeside(takenBy(h, clock, road), wide, ROOM_MUD);
    const from = Math.max(0, there - TAIL / v - slack), to = there + TAIL / v + slack;
    const looks = Math.ceil((to - from) / LOOKS);
    const taken = [...Array(looks + 1).keys()].flatMap((i) => takenBy(h, clock + from + ((to - from) * i) / looks, road));
    return openBeside(taken, wide, ROOM);
  };
  let open = openWithin(EARLY + GUESS * there);
  const sure = open.length > 0;
  if (!sure) open = openWithin(0);
  const wants = clamp(lane, -wide, wide);
  // Not sure of a way: it eases off as it gets nearer, and looks again every tick.
  const eased = sure ? Infinity : Math.sqrt(SLOWEST ** 2 + 2 * EASES * ahead);
  if (open.length === 0) return { lane: wants, most: eased };
  if (open.some(([a, b]) => wants >= a && wants <= b)) return { lane: wants, most: eased };
  const best = open.map(([a, b]) => clamp(offset, a, b)).reduce((x, y) => (Math.abs(y - offset) < Math.abs(x - offset) ? y : x));
  // Nothing to slow for in mud itself.
  const over = Math.abs(best - offset) - 0.4;
  const most = h.kind === "mud" || over <= 0 ? eased : Math.min(eased, Math.max(SLOWEST, (ahead * OVER) / over));
  return { lane: best, most };
}

/** A kart as something to hit: half its length and half its width, in metres, as an item sees it (systems/item_rules.ts). */
const LONG = 0.85, WIDE = 0.55;
/** A kart this high, in metres, is under a thing that is higher over the road. */
const TALL = 1.2;

/**
 * Whether a box on the road touches a kart: { at ([x, y, z], the middle of its foot), across (the way across the
 * road, [x, z]), half: [across, along], high }, and the kart { at (its foot), forward, right }. Over one, or under it, it doesn't.
 */
export function meets(box: RoadBox, kart: KartBox): boolean {
  const rise = kart.at[1] - box.at[1];
  if (rise > box.high || rise < -TALL) return false;
  const flat = ([x, , z]: readonly number[]) => { const n = Math.hypot(x, z) || 1; return [x / n, z / n]; };
  const dx = kart.at[0] - box.at[0], dz = kart.at[2] - box.at[2];
  const [ax, az] = box.across;
  const mine = [[ax, az], [-az, ax]], its = [flat(kart.right), flat(kart.forward)];
  const reach = (sides: number[][], half: number[], axis: number[]) => sides.reduce((sum, s, i) => sum + Math.abs(s[0] * axis[0] + s[1] * axis[1]) * half[i], 0);
  return [...mine, ...its].every((axis) => Math.abs(dx * axis[0] + dz * axis[1]) < reach(mine, box.half, axis) + reach(its, [WIDE, LONG], axis));
}

/**
 * What a cow or a falling bale (`box`) and a kart have to do with each other: nothing if they don't meet or the kart
 * isn't in the race ("clear"), and with one that nothing may hit for now, only that it gets out of the way ("dodges").
 */
export function encounter(box: RoadBox, kart: KartBox & { on: boolean; safe: boolean }): "clear" | "dodges" | "hits" {
  if (!kart.on || !meets(box, kart)) return "clear";
  return kart.safe ? "dodges" : "hits";
}

/**
 * The velocity of a kart a cow has shoved aside: slowed, and pushed across the road ([x, z], one long, to the right)
 * the way it was already past the cow's middle; dead in the middle, to the cow's tail, which is on its right.
 */
export function shoved([x, y, z]: readonly number[], across: readonly number[], past: number): Vec3 {
  const side = past < 0 ? -1 : 1;
  return [x * COWS.keeps + across[0] * side * COWS.shove, y, z * COWS.keeps + across[1] * side * COWS.shove];
}
