// What stands along a course while it is raced, worked out from its line and the roads around it, so a new
// course needs none of it placed by hand: every road that leads off the course is closed, an arrow board
// stands at each corner a driver is told about, and an arch at the finish. Pure: systems/race_dressing.ts
// puts the pieces up and takes them down.
import { turnOf } from "./course_line";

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

const flat = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const to = (a, b) => { const n = flat(a, b) || 1; return [(b[0] - a[0]) / n, (b[2] - a[2]) / n]; };
/** The turn about the world's up that points a piece's front (its -Z) along [x, z]. */
export const facing = ([x, z]) => Math.atan2(-x, -z);

/** What is solid at a piece's foot: boxes { x (how far to its side), half: [across, along] }, in metres. */
const FEET = {
  closed: [{ x: 0, half: [1.3, 0.4] }],
  left: [{ x: 0, half: [1.9, 0.2] }],
  right: [{ x: 0, half: [1.9, 0.2] }],
  finish: [{ x: -8.55, half: [1.1, 1] }, { x: 8.55, half: [1.1, 1] }],
};
/** A kart's middle is kept this far from a piece's foot as it goes up: half its length, and room to drive off. */
const KART = 2;

/**
 * Whether a piece (one of `dressingOf`'s) can go up with karts standing at `karts` ([x, y, z]). Put up on one, it
 * lifts it off its wheels, stuck there for the race.
 */
export function roomFor({ piece, at, heading }, karts) {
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
export function groundUnder([x, y, z], cast, isKart) {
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
 * The roads to close: { at (the middle of the closed road), way (the heading leading off, [x, z]), half (how
 * far the road reaches either side), d (where it leaves the course, metres along), turn (how far off the
 * race's way it leads: 0 straight on, positive right) }.
 */
export function roadsOff(g, lanes, line, start = 0, finish = line.length) {
  const out = [];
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
      let found = null;
      while (gone < REACH && found === null) {
        const a = g.nodes[from], b = g.nodes[next];
        const long = flat(a, b);
        const reach = lanes[g.roadOf[next]].half;
        for (let s = 0; s < long; s++) {
          const at = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * s) / long);
          const by = line.closest(at);
          if (gone + s >= DOWN && by.off > line.halfAt(by.d) + reach + CLEAR) { found = { at, way: to(a, b), half: reach, d: here.d, turn }; break; }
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

/** Every piece to put up: { piece ("closed", "left", "right" or "finish"), at, heading }. */
export function dressingOf(g, lanes, line, course) {
  const closed = roadsOff(g, lanes, line, course.start, course.closed ? line.length : course.finish);
  const out = [];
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
  out.push({ piece: "finish", at: line.at(finish), heading: facing(line.headingAt(finish)) });
  return out;
}
