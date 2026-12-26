// What stands at the edges of a course, worked out from its line: barriers round the outside of its corners
// and wherever the ground falls away beside the road, a kerb round each inside, and braking boards before the
// slow corners. Each is a slot; one a permanent piece already stands in is left alone, so a dedicated track
// with its own tyre walls and a country lane with nothing are dressed by the same rules. Pure:
// systems/course_dressing.ts puts these with the rest of a course's pieces.
import type { CourseLine, Fixture, GroundAt, Lane, RoadGraph, Vec2, Vec3 } from "../data/shapes";
import { turnOf } from "./course_line";

/** The line is read this often, in metres, its bend taken over this far either side. */
const STEP = 2;
const OVER = 4;
/** A corner runs while the road bends tighter than a circle this big, and ends after this much straighter road (metres). */
const BEND = 80;
const CALM = 10;
/** One that turns less than this far (radians), or is wider than this at its tightest (metres), can be taken flat out. */
const LEAST = 0.5;
const WIDEST = 60;
/** A corner tighter than this has to be braked for, in metres, so it has boards, this far before it. */
const SLOW = 30;
export const BOARDS: (100 | 50)[] = [100, 50];

/** One length of barrier and one of kerb, in metres along; the pieces in the scene's blueprints are made to these. */
export const BARRIER = 4.8;
export const KERB = 3;
/** A barrier's middle stands this far out from the road's edge, clear of every rival's line; so does a board. */
const OUT = 2.6;
/** Where the ground there is more than this below the road, in metres, a barrier stands nearer, on the last that isn't, nor this far above it, as a bridge's parapet is: its top is under a metre up, so on a bank it would guard nothing. At the least it stands on the edge of the road itself, as on a bridge: its face is then 0.4 m inside the edge, and a kart half a metre to a side with its middle a metre inside, as far out as a rival aims, passes it by 0.1 m; round a tight bend it may brush along it. */
const LOW = 0.35;
const NEARER = 0.3;
const LEAST_OUT = -0.1;
/** It comes in that far this long before the ground falls away, in metres, and at this much for each metre along before that. */
const BEFORE = 2 * BARRIER;
const TAPER = 0.3;
/** The ground beside the road is read this often for that, in metres: less than a length of barrier. */
const READ = 4;
/** After this many lengths of barrier there is a way back onto the road, this wide in metres. */
const TOGETHER = 3;
const OPENING = 4;
/** An end with no barrier beside it is turned this far away from the road, in metres, so a kart sliding along the last one is turned back onto the road and not stopped by it. */
const FLARE = 1.5;
/** Barriers go on this far past a corner's end, where a kart that ran wide still is. */
const PAST = 12;
/** A kerb's middle is this far out from the road's edge, and it covers no more than this much of a corner. */
const KERB_OUT = 0.2;
const KERB_MOST = 24;
/** Nothing solid stands nearer than this to the edge of a road, the course's or another, in metres. */
const CLEAR = 1.5;
/** Ground this far below the road, at any of these distances past its edge, is a drop to be fenced. */
export const DROP = 1.5;
const LOOK = [2.5, 4.5];
/** The edges are read this often at each of those, in metres, by turns: a drop as long as this is found however narrow it is, and one that goes through both when it is half as long. */
const EVERY = 8;
/** What stands at one road's level is not in the way of a road this far above or below it, in metres: there is a bank or a bridge between. Less than a drop, so whatever is fenced off is fenced. */
const LEVEL = 1;
/** Ground this far under a road overhead, or nearer, is its bridge, not the ground under that, in metres. */
const SLAB = 1.5;
/** Two lengths of a row, or a row and a wall, this near each other leave no gap, in metres. */
const TOUCH = 0.3;

/** A corner a kart can run off at, told of at `cornersOf`. */
export type Corner = { from: number; to: number; apex: number; way: number; turn: number; radius: number };
/** A stretch of one side of the line, in metres along it: `side` is 1 for the right, -1 for the left. */
type Slot = { from: number; to: number; side: number };
/** Something as long as a barrier or a kerb that stands somewhere; `back` is where it would stand were there room. */
type Stands = { at: readonly number[]; heading: number; back?: readonly number[] };
/** One length of a row, as `laid` makes it: its two ends, and how far along the line those are. `held` says which end meets something. */
type Laid<Name> = { piece: Name; at: readonly number[]; heading: number; ends: Vec3[]; along: number[]; back?: readonly number[]; held?: boolean[]; guards?: boolean };
type Barrier = Laid<"barrier">;
type Board = { piece: "board100" | "board50"; at: readonly number[]; heading: number; guards?: undefined };
type Edge = Barrier | Laid<"kerb"> | Board;

/** The turn about the world's up that points a piece's front (its -Z) along [x, z]. */
export const facing = ([x, z]: readonly number[]) => Math.atan2(-x, -z);
const between = (d: number, from: number, to: number, length: number, closed: boolean) => (closed ? (((d - from) % length) + length) % length <= to - from : d >= from && d <= to);

/**
 * The corners a kart can run off at: { from, to, apex (metres along; past the line's length when a loop's
 * corner runs over its end), way (1 right, -1 left), turn (radians, signed), radius (at its tightest) }.
 */
export function cornersOf(line: CourseLine): Corner[] {
  const bendAt = (d: number) => turnOf(line.headingAt(d - OVER), line.headingAt(d + OVER)) / (2 * OVER);
  // A loop is read from a straight, so no corner is cut in two by where its metres begin.
  let first = 0;
  if (line.closed) while (first < line.length && Math.abs(bendAt(first)) > 1 / BEND) first += STEP;
  const out: Corner[] = [];
  let c: Omit<Corner, "apex"> | null = null, calm = 0, bends: number[][] = [];
  const end = () => {
    if (c !== null && Math.abs(c.turn) > LEAST && c.radius < WIDEST) {
      // An even bend is at its tightest all the way round: its apex is the middle of that.
      const least = 0.85 / c.radius, tight = bends.filter(([, bend]) => bend > least);
      out.push({ ...c, apex: (tight[0][0] + tight[tight.length - 1][0]) / 2 });
    }
    bends = [];
    c = null;
    calm = 0;
  };
  for (let d = first; d <= first + line.length; d += STEP) {
    const bend = bendAt(d);
    const on = Math.abs(bend) > 1 / BEND;
    if (c !== null && (on ? Math.sign(bend) !== c.way : (calm += STEP) > CALM)) end();
    if (!on) continue;
    c ??= { from: d, to: d, way: Math.sign(bend), turn: 0, radius: Infinity };
    calm = 0;
    c.to = d;
    c.turn += bend * STEP;
    bends.push([d, Math.abs(bend)]);
    c.radius = Math.min(c.radius, 1 / Math.abs(bend));
  }
  end();
  return out;
}

/** The point `right` metres to the right of the line at `d`, and the way out from the road there, [x, z]. */
function beside(line: CourseLine, d: number, right: number): { at: Vec3; out: Vec2 } {
  const [x, y, z] = line.at(d);
  const [hx, hz] = line.headingAt(d);
  const side = Math.sign(right);
  return { at: [x - hz * right, y, z + hx * right], out: [-hz * side, hx * side] };
}

/**
 * How far out from the road's edge there is ground level with the road to stand on, on `side` at `d`: `OUT` where
 * there is that much, or none is known. Every length of barrier between two answers has level ground under it.
 */
function roomBeside(line: CourseLine, ground: GroundAt | null): (side: number, d: number) => number {
  if (ground === null) return () => OUT;
  // Each place is worked out once: the ground is slow to read, and a course asks for the same places many times.
  const once = (work: (side: number, n: number) => number) => {
    const seen = new Map<number, number>();
    return (side: number, n: number): number => {
      const key = side * (n + 0.5);
      let room = seen.get(key);
      if (room === undefined) seen.set(key, (room = work(side, n)));
      return room;
    };
  };
  const read = once((side, n) => {
    const under = (far: number) => ground(beside(line, n * READ, side * (line.halfAt(n * READ) + far)).at);
    // The road's own edge may be banked below its middle.
    const middle = line.at(n * READ)[1], edge = under(LEAST_OUT - 0.5);
    const road = edge === null || edge < middle - DROP ? middle : edge;
    // Rising ground is stood on, but with a drop behind it what rises is a parapet: the barrier stands before that.
    const level = (far: number) => { const y = under(far); return y === null || (y >= road - LOW && (far === OUT || y <= road + LOW)); };
    let out = OUT;
    while (out > LEAST_OUT && !level(out)) out = Math.max(LEAST_OUT, out - NEARER);
    return out;
  });
  const reach = Math.ceil((BEFORE + (OUT - LEAST_OUT) / TAPER) / READ);
  const roomAt = once((side, n) => {
    let room = OUT;
    for (let i = -reach; i <= reach; i++) room = Math.min(room, read(side, n + i) + Math.max(0, Math.abs(i) * READ - BEFORE) * TAPER);
    return room;
  });
  return (side, d) => {
    const n = Math.floor(d / READ), part = d / READ - n;
    return roomAt(side, n) * (1 - part) + roomAt(side, n + 1) * part;
  };
}

/**
 * Pieces `long` metres long laid end to end on `side` (1 right), from `from` to `to`, with an opening after every
 * `together`; `farAt` answers how far out from the road's edge they stand. Each has its `ends`, how far `along`
 * the line those are, and its place were there room beside the road (`back`), for `clearOfRoads`. With `to`
 * before `from` they are laid the other way. The last ends before `to`, or is the one that reaches it with `over`.
 */
function laid<Name extends "barrier" | "kerb">(line: CourseLine, piece: Name, side: number, farAt: (d: number) => number, long: number, from: number, to: number, together = Infinity, over = false): Laid<Name>[] {
  const out: Laid<Name>[] = [], way = Math.sign(to - from);
  const point = (d: number, far: number) => beside(line, d, side * (line.halfAt(d) + far)).at;
  const middle = (a: Vec3, b: Vec3) => a.map((v, i) => (v + b[i]) / 2);
  let a = point(from, farAt(from)), begun = from, run = 0, wait = 0;
  // Round the inside of a tight bend a length covers more of the line than its own.
  const last = Math.abs(to - from) + (over ? 4 * long : 0);
  for (let gone = 0.5; gone <= last && !(over && (to - begun) * way <= TOUCH); gone += 0.5) {
    const d = from + gone * way;
    const b = point(d, farAt(d));
    const apart = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (apart < (wait > 0 ? wait : long)) continue;
    if (wait > 0) wait = 0;
    else {
      const along = [((b[0] - a[0]) / apart) * way, ((b[2] - a[2]) / apart) * way];
      out.push({ piece, at: middle(a, b), heading: facing([-along[1] * side, along[0] * side]), ends: [a, b], along: [begun, d], back: middle(point(begun, OUT), point(d, OUT)) });
      if (++run === together) [run, wait] = [0, OPENING];
    }
    a = b;
    begun = d;
  }
  return out;
}

/** Barriers with their free ends turned out from the road; one standing alone, only the end the race comes to. An end that is `held` meets a wall. `stands` answers whether one may stand where it is turned to. */
function flared(barriers: Barrier[], stands: (p: Barrier, end: readonly number[]) => boolean): Barrier[] {
  const beside = (end: Vec3, me: Barrier) => barriers.some((o) => o !== me && o.ends.some((e) => Math.abs(e[0] - end[0]) < 2 && Math.abs(e[2] - end[2]) < 2));
  return barriers.map((p) => {
    const free = p.ends.findIndex((end, i) => !p.held?.[i] && !beside(end, p));
    if (free < 0) return p;
    const end = p.ends[free], joint = p.ends[1 - free];
    const [x, z] = [end[0] - Math.sin(p.heading) * FLARE - joint[0], end[2] - Math.cos(p.heading) * FLARE - joint[2]];
    const k = BARRIER / Math.hypot(x, z) / 2;
    // The way out from the road turns as the piece does.
    const turn = Math.atan2(FLARE, BARRIER) * (Math.sign((end[0] - joint[0]) * Math.cos(p.heading) - (end[2] - joint[2]) * Math.sin(p.heading)) || 1);
    const turned = { ...p, at: [joint[0] + x * k, p.at[1], joint[2] + z * k], heading: p.heading + turn };
    return stands(turned, [joint[0] + x * k * 2, end[1], joint[2] + z * k * 2]) ? turned : p;
  });
}

/** A straight bit of road from `a` to `b`, `w` metres to either side. */
type Stretch = { a: Vec3; b: Vec3; w: number };

/**
 * Answers those of some pieces, each `long` metres, that stand clear of every road, the course's own other
 * stretches included. A road is in the way of what stands at its level, not of what is on a bank or a bridge over
 * it, or under it. One that says how far `back` it would stand is looked at there: only its own road may be nearer.
 */
function clearOfRoads(g: RoadGraph, lanes: Lane[], line: CourseLine, ground: GroundAt | null): <Some extends Stands>(pieces: Some[], long: number) => Some[] {
  const roads: Stretch[] = [], course: number[][] = [];
  g.nodes.forEach((a, i) => {
    for (const [j] of g.next[i]) {
      if (j < i) continue;
      const b = g.nodes[j];
      // Two roads close enough in height are joined for the map, but one that passes over the other, or ends on the bank below it, has no way across there.
      if (g.roadOf[i] !== g.roadOf[j] && Math.abs(a[1] - b[1]) >= LEVEL) continue;
      roads.push({ a, b, w: Math.min(...[i, j].map((n) => lanes[g.roadOf[n]].half + (lanes[g.roadOf[n]].side || 0))) });
    }
  });
  for (let d = 0; d < line.length; d += 3) course.push([...line.at(d), line.halfAt(d)]);
  const feetOf = ([x, y, z]: readonly number[], heading: number, long: number): Vec3[] => {
    const c = (Math.cos(heading) * long) / 2, n = (Math.sin(heading) * long) / 2;
    return [[x - c, y, z + n], [x, y, z], [x + c, y, z - n]];
  };
  /** The road's height beside a point, or null where the point is clear of it. */
  const over = ({ a, b, w }: Stretch, [x, , z]: Vec3) => {
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    // A road's samples cut the inside of its bends by a few centimetres.
    return Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z) < w + CLEAR - 0.3 ? a[1] + (b[1] - a[1]) * t : null;
  };
  return (pieces, long) => {
    // Pieces come a corner at a time, so only the roads round it are looked at for each.
    const place = (p: Stands) => p.back ?? p.at;
    const xs = pieces.map((p) => place(p)[0]), zs = pieces.map((p) => place(p)[2]);
    const [x0, x1, z0, z1] = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
    const nearRoads = roads.filter(({ a, b }) => Math.max(a[0], b[0]) > x0 && Math.min(a[0], b[0]) < x1 && Math.max(a[2], b[2]) > z0 && Math.min(a[2], b[2]) < z1);
    const nearCourse = course.filter(([x, , z]) => x > x0 && x < x1 && z > z0 && z < z1);
    const lowest = Math.min(...pieces.map((p) => p.at[1]));
    const overhead = nearRoads.filter(({ a, b }) => Math.max(a[1], b[1]) >= lowest + LEVEL);
    // Pieces are dropped from above, so under a low bridge one would land on it.
    const onBridge = (road: Stretch, foot: Vec3) => {
      const high = over(road, foot);
      if (high === null || high < foot[1] + LEVEL) return false;
      const y = ground?.(foot) ?? null;
      return y !== null && y >= foot[1] + LEVEL && Math.abs(high - y) < SLAB;
    };
    return pieces.filter((p) => {
      const feet = feetOf(place(p), p.heading, long);
      const level = (y: number) => Math.abs(y - place(p)[1]) < LEVEL;
      if (nearCourse.some(([cx, cy, cz, half]) => level(cy) && feet.some(([fx, , fz]) => Math.hypot(cx - fx, cz - fz) < half + CLEAR))) return false;
      if (nearRoads.some((road) => feet.some((foot) => { const y = over(road, foot); return y !== null && level(y); }))) return false;
      const stood = overhead.length > 0 ? feetOf(p.at, p.heading, long) : [];
      return !overhead.some((road) => stood.some((foot) => onBridge(road, foot)));
    });
  };
}

/**
 * The stretches of either side where the ground falls away: { from, to, side }. One that runs over a loop's end is
 * two that meet there. `ground` answers the height at [x, y, z], null where none is known: not a drop, or ground
 * that isn't there yet would wall in the whole course. It is read behind permanent walls too: the openings between
 * those are often narrower than the readings are apart.
 */
export function dropsOf(line: CourseLine, ground: GroundAt, from: number, to: number): Slot[] {
  const out: Slot[] = [];
  for (const side of [-1, 1]) {
    let run: Slot | null = null;
    for (let n = 0, d = from; d <= to; n++, d = from + (n * EVERY) / LOOK.length) {
      const { at } = beside(line, d, side * (line.halfAt(d) + LOOK[n % LOOK.length]));
      const y = ground(at);
      if (y === null || y >= at[1] - DROP) continue;
      // It may begin anywhere since the last reading as far out, and end anywhere before the next. Two with one level reading between are one.
      if (run === null || d - run.to > EVERY) out.push((run = { from: d - EVERY, to: d + EVERY, side }));
      else run.to = d + EVERY;
    }
  }
  return out;
}

/** Whether two stretches of one side meet, the second moved by `lap`. */
const meet = (a: Slot, b: Slot, lap: number) => a.side === b.side && a.from < b.to + lap && b.from + lap < a.to;

/**
 * Every stretch to be guarded without a break: the drops, those that meet joined, each with the outsides of the corners it meets, for there
 * is no way back onto the road from down there. The corners taken in are taken out of `corners`.
 */
function guardedOf(line: CourseLine, drops: Slot[], corners: Slot[]): Slot[] {
  const laps = line.closed ? [-line.length, 0, line.length] : [0];
  const out: Slot[] = [];
  // To the end of the drop, whatever length is left over.
  const left = drops.map((drop) => ({ ...drop, to: drop.to + BARRIER }));
  for (;;) {
    const run = left.pop();
    if (run === undefined) return out;
    for (const list of [left, corners]) {
      for (let i = 0; i < list.length; i++) {
        const lap = laps.find((l) => meet(run, list[i], l));
        if (lap === undefined) continue;
        const [other] = list.splice(i, 1);
        run.from = Math.min(run.from, other.from + lap);
        run.to = Math.max(run.to, other.to + lap);
        i = -1;
      }
    }
    // Another drop may meet it only through a corner.
    if (left.some((o) => laps.some((l) => meet(run, o, l)))) left.push(run);
    // All the way round, the last length runs into the first and leaves no gap there.
    else out.push(line.closed ? { ...run, to: Math.min(run.to, run.from + line.length + BARRIER) } : run);
  }
}

/**
 * The permanent pieces that stand in a slot, as they stand along the course, each with its `d` (metres along). A fixture
 * is { fills (the kind of slot), at, half: [across, along] }: it stands in one of its kind that it is beside, on
 * the same side of the road, at its level and between the slot's ends.
 */
function standingIn(fixtures: Fixture[], line: CourseLine, kind: string, { from, to, side }: Slot) {
  const middle = (from + to) / 2, reach = (to - from) / 2 + 15;
  const [x, , z] = line.at(middle);
  // Only those near it, and only this much of the line, are looked at: a track has some hundreds.
  return fixtures.filter((f) => f.fills === kind && Math.hypot(f.at[0] - x, f.at[2] - z) < reach)
    .map((f) => ({ ...line.closest(f.at, middle, reach), f }))
    .filter((n) => Math.sign(n.offset) === side && n.off < line.halfAt(n.d) + 8 && Math.abs(line.at(n.d)[1] - n.f.at[1]) < DROP && between(n.d, from, to, line.length, line.closed));
}

/** From where to where along the line a permanent wall reaches, by its two ends: round a bend that isn't its own length. */
function reachOf({ d, f }: { d: number; f: Fixture }, line: CourseLine) {
  const [across, along] = f.half, c = Math.cos(f.heading), n = Math.sin(f.heading);
  const [x, z] = across > along ? [c * across, -n * across] : [n * along, c * along];
  const [a, b] = [-1, 1].map((s) => {
    const end = line.closest([f.at[0] + s * x, f.at[1], f.at[2] + s * z], d).d - d;
    // The short way round a loop.
    return line.closed ? end - Math.round(end / line.length) * line.length : end;
  });
  return [d + Math.min(a, b), d + Math.max(a, b)];
}

/**
 * A row of barriers beside a drop, along the whole of `slot` but for what the permanent `walls` there cover. It
 * is laid outward from each wall, so none stands inside one; between two walls the length left over lies over
 * the one before it. `lay(from, to, over)` lays some, as `laid` does.
 */
function rowOf(slot: Slot, walls: { d: number; f: Fixture }[], line: CourseLine, lay: (from: number, to: number, over: boolean) => Barrier[]): Barrier[] {
  // `to` has a length more, for it to meet what comes after.
  let from = slot.from, to = slot.to - BARRIER;
  const laps = line.closed ? [-line.length, 0, line.length] : [0];
  const reaches = walls.map((w) => reachOf(w, line));
  const covered = () => laps.flatMap((lap) => reaches.map(([a, b]) => [a + lap, b + lap])).filter(([a, b]) => b > from && a < to).sort((a, b) => a[0] - b[0]);
  let parts = covered();
  // All the way round, it runs from a wall and back to it.
  const round = line.closed && to - from >= line.length - TOUCH && parts.length > 0;
  if (round) {
    [from, to] = [parts[0][1], parts[0][0] + line.length];
    parts = covered();
  }
  const out: Barrier[] = [];
  const fill = (a: number, b: number, before: boolean, after: boolean) => {
    if (b - a <= TOUCH) return;
    const row = after && !before ? [] : lay(a, b, !after);
    const end = row.length > 0 ? row[row.length - 1].along[1] : a;
    if (after && b - end > TOUCH) row.push(...lay(b, before ? end : a, true));
    // An end that meets a wall, or lies over another length, is not turned out.
    const lies = (d: number) => row.some(({ along }) => d > Math.min(...along) + TOUCH && d < Math.max(...along) - TOUCH);
    out.push(...row.map((p) => ({ ...p, held: p.along.map((d) => (before && d - a < TOUCH) || (after && b - d < TOUCH) || lies(d)) })));
  };
  let at = from, wall = round;
  for (const [a, b] of parts) {
    fill(at, a, wall, true);
    at = Math.max(at, b);
    wall = true;
  }
  fill(at, to, wall, round);
  return out;
}

/** Every barrier, kerb and board of a course, from `from` to `to` metres along it: { piece, at, heading }, with `guards` for a barrier that keeps karts from a drop. */
export function edgesOf(g: RoadGraph, lanes: Lane[], line: CourseLine, from: number, to: number, fixtures: Fixture[] = [], ground: GroundAt | null = null): Edge[] {
  const clear = clearOfRoads(g, lanes, line, ground);
  const room = roomBeside(line, ground);
  const filled = (kind: string, slot: Slot) => standingIn(fixtures, line, kind, slot).length > 0;
  const corners = cornersOf(line).filter((c) => line.closed || (c.to > from && c.from < to));
  const out: Edge[] = [];

  const outsides = corners.map((c) => {
    // Not into the next corner the same way, which has its own; a loop's one corner is its own next.
    const next = corners.flatMap((o) => (line.closed ? [0, line.length] : [0]).map((lap) => ({ way: o.way, from: o.from + lap }))).filter((o) => o.way === c.way && o.from > c.from);
    return { from: c.from, to: Math.min(c.to + PAST, ...next.map((o) => o.from)), side: -c.way };
  }).filter((slot) => !filled("barrier", slot));
  const guarded = guardedOf(line, ground === null ? [] : dropsOf(line, ground, from, to), outsides);
  const row = (side: number, from: number, to: number, together: number, over?: boolean) => laid(line, "barrier", side, (d) => room(side, d), BARRIER, from, to, together, over);
  for (const slot of outsides) out.push(...clear(row(slot.side, slot.from, slot.to, TOGETHER), BARRIER));
  for (const slot of guarded) {
    // Beside a drop a permanent piece only does for the length it covers.
    const walls = standingIn(fixtures, line, "barrier", slot);
    const pieces = rowOf(slot, walls, line, (from, to, over) => row(slot.side, from, to, Infinity, over));
    out.push(...clear(pieces, BARRIER).map((p) => ({ ...p, guards: true })));
  }

  for (const c of corners) {
    const most = Math.min(KERB_MOST, c.to - c.from) / 2;
    const middle = Math.min(c.to - most, Math.max(c.from + most, c.apex));
    // A kerb is flat and lies against the road, so only another road is in its way.
    if (!filled("kerb", { from: c.from, to: c.to, side: c.way })) {
      out.push(...clear(laid(line, "kerb", c.way, (d) => Math.min(KERB_OUT, room(c.way, d)), KERB, middle - most, middle + most), KERB));
    }

    if (c.radius >= SLOW) continue;
    for (const before of BOARDS) {
      const d = c.from - before, side = -c.way;
      // One before the start, or with another corner still to come before this one, would be read for the wrong place.
      if (!line.closed && d < from) continue;
      if (corners.some((o) => o !== c && [0, line.length].some((lap) => o.to - lap > d && o.to - lap < c.from + 1))) continue;
      if (filled("board", { from: d - 10, to: d + 10, side })) continue;
      // With a bank or a bridge's edge too near the road to stand clear of it, there is none.
      const far = room(side, d);
      out.push(...clear<Board>([{ piece: `board${before}`, at: beside(line, d, side * (line.halfAt(d) + far)).at, heading: facing(line.headingAt(d)) }], 1.4));
    }
  }
  // Turned out, a barrier must still be clear of every road and on level ground.
  const level = ([x, y, z]: readonly number[]) => { const under = ground?.([x, y, z]) ?? null; return under === null || under >= y - LOW; };
  const stands = (p: Barrier, end: readonly number[]) => level(p.at) && level(end) && clear([{ ...p, back: undefined }], BARRIER).length > 0;
  return [...out.filter((p) => p.piece !== "barrier"), ...flared(out.filter((p) => p.piece === "barrier"), stands)];
}
