// What stands along a course while it is raced, worked out from its line and the roads around it, so a new
// course needs none of it placed by hand: every road that leads off the course is closed, an arrow board
// stands at each corner a driver is told about, an arch at the finish, and barriers, kerbs and braking boards
// along its edges (systems/course_edges.ts). Where a permanent piece already stands (components/race_fixture.ts)
// nothing is put. Pure: systems/race_dressing.ts puts the pieces up and takes them down.
import type { Course, CourseLine, Fixture, GroundAt, Lane, Piece, PieceName, Quat, RoadGraph, Vec2, Vec3 } from "../data/shapes";
import { turnOf } from "./course_line";
import { BARRIER, DROP, KERB, edgesOf, facing } from "./course_edges";
import { hazardGround, signsOf } from "./hazard_places";
export { facing };

/** Roads are only looked at this near the line, and a closed one is closed within this far of it, in metres. */
const NEAR = 6;
const REACH = 90;
/** A closed road's bales stand at least this far down it, and this far clear of the course's edge, in metres. */
const DOWN = 13;
const CLEAR = 2;
/** A road leading off at more than this from the way the race runs goes back the way it came: left open (radians). */
const BACK = 1.95;
/** One closed-road piece reaches this far across, in metres. */
export const PIECE = 2.5;
/** An arrow board stands this far behind the bales; with no road closed there, this far past the corner. */
const BEHIND = 2.5;
const PAST = 22;
/** A closed road belongs to a corner within this far along the course, in metres. */
const AT_CORNER = 45;

const flat = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const to = (a: Vec3, b: Vec3): Vec2 => { const n = flat(a, b) || 1; return [(b[0] - a[0]) / n, (b[2] - a[2]) / n]; };

/** A fixed arch this near the finish, along the road and across it, is the finish's own (metres). */
const AT_FINISH = 10;
const OVER_ROAD = 4;

/** What a piece stands on: boxes { x (how far to its side), half: [across, along] }, in metres. */
const FEET: Record<PieceName, { x: number; half: number[] }[]> = {
  closed: [{ x: 0, half: [1.3, 0.4] }],
  left: [{ x: 0, half: [1.9, 0.2] }],
  right: [{ x: 0, half: [1.9, 0.2] }],
  finish: [{ x: -8.55, half: [1.1, 1] }, { x: 8.55, half: [1.1, 1] }],
  barrier: [{ x: 0, half: [BARRIER / 2, 0.3] }],
  kerb: [{ x: 0, half: [KERB / 2, 0.45] }],
  board100: [{ x: 0, half: [0.7, 0.1] }],
  board50: [{ x: 0, half: [0.7, 0.1] }],
  warnCows: [{ x: 0, half: [0.85, 0.1] }],
  warnHoist: [{ x: 0, half: [0.85, 0.1] }],
  warnMud: [{ x: 0, half: [0.85, 0.1] }],
};
/** A kerb is painted on the ground: a kart can stand on one. */
const FLAT: PieceName[] = ["kerb"];
/** These are long enough for a slope to leave an end in the air, so they lie along the ground, this many metres of it. */
const LIES: Partial<Record<PieceName, number>> = { barrier: BARRIER, kerb: KERB };
/** A kart's middle is kept this far from a piece's foot as it goes up: half its length, and room to drive off. */
const KART = 2;

/**
 * Whether a piece (one of `dressingOf`'s) can go up with karts standing at `karts` ([x, y, z]). Put up on one, it
 * lifts it off its wheels, stuck there for the race.
 */
export function roomFor({ piece, at, heading }: Piece, karts: readonly (readonly number[])[]): boolean {
  if (FLAT.includes(piece)) return true;
  const c = Math.cos(heading), n = Math.sin(heading);
  return !karts.some((p) => {
    const dx = p[0] - at[0], dz = p[2] - at[2];
    // A kart on a bridge over it, or a road under it, is not in its way.
    if (Math.abs(p[1] - at[1]) > 4) return false;
    const across = dx * c - dz * n, along = dx * n + dz * c;
    return FEET[piece].some(({ x, half }) => Math.hypot(Math.max(0, Math.abs(across - x) - half[0]), Math.max(0, Math.abs(along) - half[1])) < KART);
  });
}

/**
 * The height of the ground at [x, y, z], for a piece to stand on: the first thing under it that isn't a kart
 * parked there. `cast` answers what is under a point, as physics.ray does; `y` where nothing is.
 */
export function groundUnder([x, y, z]: readonly number[], cast: (from: Vec3) => PwHit | null, isKart: (o: PwObject | null) => boolean): number | null {
  let from = y;
  // A ray misses whatever it starts inside, so the next one, from just under a kart's top, goes through it.
  for (let i = 0; i < 6; i++) {
    const hit = cast([x, from, z]);
    if (hit === null) break;
    if (!isKart(hit.object)) return hit.point[1];
    from = hit.point[1] - 0.02;
  }
  return null;
}

/**
 * How a piece stands: { y, rotation }. `height` answers the ground at [x, z], null for none. A long one is
 * tilted along itself to lie on a slope; the rest stand upright. Ground a drop below a long one is the bottom of
 * a gap it reaches over, not what it stands on.
 */
export function standOf({ piece, at, heading }: Piece, height: (place: Vec2) => number | null): { y: number; rotation: Quat } {
  const long = LIES[piece];
  const c = Math.cos(heading), n = Math.sin(heading);
  const yaw: Quat = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)];
  if (long === undefined) return { y: height([at[0], at[2]]) ?? at[1], rotation: yaw };
  const under = (place: Vec2) => { const y = height(place); return y === null || y < at[1] - DROP ? null : y; };
  const middle = under([at[0], at[2]]) ?? at[1];
  // Its right-hand end is along its X, which the turn takes to [c, -n].
  const [left, right] = [-1, 1].map((s) => under([at[0] + (s * c * long) / 2, at[2] - (s * n * long) / 2]) ?? middle);
  const tilt = Math.atan2(right - left, long) / 2;
  const [s, w] = [Math.sin(tilt), Math.cos(tilt)];
  // The turn, then the tilt about its own Z.
  return { y: (left + right) / 2, rotation: [yaw[1] * s, yaw[1] * w, yaw[3] * s, yaw[3] * w] };
}

/** Only these are tall enough to be in the way of what stands higher than a drop above them, up to this far (metres). */
const TALL: (string | undefined)[] = ["nothing", "arch"];
const TALLEST = 4;

/**
 * Whether a piece would stand in a fixture: { fills, at, heading, half: [across, along] }, the ground it takes up.
 * Two boxes are apart when they are along any side of either.
 */
function inFixture({ piece, at, heading }: Piece, fixture: Fixture): boolean {
  if (Math.abs(fixture.at[1] - at[1]) > (TALL.includes(fixture.fills) ? TALLEST : DROP) || flat(fixture.at, at) > 12 + Math.hypot(...fixture.half)) return false;
  const axes = (h: number) => [[Math.cos(h), -Math.sin(h)], [Math.sin(h), Math.cos(h)]];
  const mine = axes(heading), its = axes(fixture.heading);
  return FEET[piece].some(({ x, half }) => {
    const gap = [at[0] + mine[0][0] * x - fixture.at[0], at[2] + mine[0][1] * x - fixture.at[2]];
    return [...mine, ...its].every((axis) => {
      const reach = (sides: number[][], h: readonly number[]) => sides.reduce((sum, s, i) => sum + Math.abs(s[0] * axis[0] + s[1] * axis[1]) * h[i], 0);
      return Math.abs(gap[0] * axis[0] + gap[1] * axis[1]) < reach(mine, half) + reach(its, fixture.half);
    });
  });
}

/** A road to close, told of at `roadsOff`. */
type ClosedRoad = { at: readonly number[]; way: Vec2; half: number; d: number; turn: number };

/**
 * The roads to close: { at (the middle of the closed road), way (the heading leading off, [x, z]), half (how
 * far the road reaches either side), d (where it leaves the course, metres along), turn (how far off the
 * race's way it leads: 0 straight on, positive right) }.
 */
export function roadsOff(g: RoadGraph, lanes: Lane[], line: CourseLine, start = 0, finish = line.length): ClosedRoad[] {
  const out: ClosedRoad[] = [];
  g.nodes.forEach((p, i) => {
    if (g.next[i].length < 3) return;
    const here = line.closest(p);
    if (here.off > NEAR + (lanes[g.roadOf[i]].side || 0)) return;
    // The way the race comes in, from before the corner is rounded.
    const inWay = line.headingAt(line.closed ? here.d - 20 : Math.max(0, here.d - 20));
    if (!line.closed && (here.d < start - 5 || here.d > finish + 5)) return;
    for (const [first] of g.next[i]) {
      const way = to(p, g.nodes[first]);
      const turn = turnOf(inWay, way);
      if (Math.abs(turn) > BACK) continue;
      // Along it, until the course is clear of it.
      let from = i, next = first, gone = 0;
      let found: ClosedRoad | null = null;
      while (gone < REACH && found === null) {
        const a = g.nodes[from], b = g.nodes[next];
        const long = flat(a, b);
        const reach = lanes[g.roadOf[next]].half;
        const short = (by: { d: number; off: number }) => line.halfAt(by.d) + reach + CLEAR - by.off;
        for (let s = Math.max(0, Math.ceil(DOWN - gone)); s < long;) {
          const at = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * s) / long);
          // Clear of the course round this junction first: looking along all of it for every metre is slow.
          let by = short(line.closest(at, here.d, REACH));
          if (by < 0) by = short(line.closest(at));
          if (by < 0) { found = { at, way: to(a, b), half: reach, d: here.d, turn }; break; }
          // Short by some metres, it can't be clear before as many more.
          s += Math.max(1, Math.floor(by));
        }
        gone += long;
        const ahead = to(a, b);
        const on = g.next[next].map(([n]) => n).filter((n) => n !== from);
        if (on.length === 0) break;
        from = [next, (next = on.reduce((best, n) => (Math.abs(turnOf(ahead, to(b, g.nodes[n]))) < Math.abs(turnOf(ahead, to(b, g.nodes[best]))) ? n : best)))][0];
      }
      // Two nodes of one junction can lead down the same road: it is closed once.
      if (found !== null && !out.some((o) => flat(o.at, found.at) < 8)) out.push(found);
    }
  });
  return out;
}

/**
 * Every piece to put up: { piece (a name in `FEET`), at, heading }. `fixtures` are the permanent pieces already
 * there, { fills ("barrier", "kerb", "board", "arch" or "nothing"), at, heading, half }: one leaves out the whole
 * slot it fills, and whatever would stand in it; beside a drop, only the lengths of barrier it covers. `ground` answers the height under [x, y, z], null for none;
 * without it, no drop is looked for. A course's hazards are kept clear as permanent pieces are, and each has its warning sign.
 */
export function dressingOf(g: RoadGraph, lanes: Lane[], line: CourseLine, course: Course, permanent: Fixture[] = [], ground: GroundAt | null = null): Piece[] {
  const fixtures = [...permanent, ...hazardGround(line, course)];
  const last = course.closed ? line.length : course.finish;
  const closed = roadsOff(g, lanes, line, course.start, last);
  const out: Piece[] = [];
  for (const c of closed) {
    const n = Math.max(1, Math.ceil((2 * c.half) / PIECE));
    const [x, z] = c.way;
    for (let i = 0; i < n; i++) {
      const side = (i - (n - 1) / 2) * PIECE;
      out.push({ piece: "closed", at: [c.at[0] - z * side, c.at[1], c.at[2] + x * side], heading: facing(c.way) });
    }
  }
  for (const t of line.turns) {
    const piece = t.angle > 0 ? "right" : "left";
    // On the closed road nearest straight ahead, or past the corner where there is none.
    const ahead = closed.filter((c) => Math.abs(c.d - t.d) < AT_CORNER).sort((a, b) => Math.abs(a.turn) - Math.abs(b.turn))[0];
    const way = ahead?.way ?? line.headingAt(t.d - 20);
    const from = ahead?.at ?? line.at(t.d - 20);
    const far = ahead ? BEHIND : PAST + 13;
    out.push({ piece, at: [from[0] + way[0] * far, from[1], from[2] + way[1] * far], heading: facing(way) });
  }
  // A loop finishes where it starts.
  const finish = course.closed ? course.start : course.finish;
  const arch: Piece = { piece: "finish", at: line.at(finish), heading: facing(line.headingAt(finish)) };
  const over = (f: Fixture) => f.fills === "arch" && flat(f.at, arch.at) < AT_FINISH && line.closest(f.at).off < OVER_ROAD;
  if (!fixtures.some(over)) out.push(arch);
  const asFixtures = (pieces: Piece[]): Fixture[] => pieces.flatMap((p) => FEET[p.piece].map(({ x, half }) => ({ at: [p.at[0] + Math.cos(p.heading) * x, p.at[1], p.at[2] - Math.sin(p.heading) * x], heading: p.heading, half })));
  // A warning finds a place clear of all that; barriers and boards give way to it, and to the pieces above, which say where the course goes.
  const above = asFixtures(out);
  out.push(...signsOf(line, course, (p) => ![...fixtures, ...above].some((f) => inFixture(p, f))));
  const signs = asFixtures(out);
  out.push(...edgesOf(g, lanes, line, course.closed ? 0 : course.start, last, fixtures, ground).filter((p) => !signs.some((s) => inFixture(p, s))));
  // One that guards a drop may touch the end of a permanent barrier, so there is no gap between them.
  return out.filter((p) => !fixtures.some((f) => !(p.guards && f.fills === "barrier") && inFixture(p, f)));
}
