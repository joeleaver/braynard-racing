// The line a race follows, a sample a metre: what the rivals steer by (systems/rivals.ts), and what laps,
// checkpoints, places and "back on the road" are measured along (systems/laps.ts). Two kinds, one shape:
// a track's own closed curve, or a course over the county's roads (data/courses.ts), which goes through
// junctions, from one road onto another, and may end somewhere else than it starts. Pure: it registers no
// system, so the tests read it too (tests/course_line.ts).
import { nearestNode, waysTo } from "./road_graph";
import type { CourseLine, Lane, LineTurn, RoadGraph, Vec2, Vec3 } from "../data/shapes";

/** A point of a line as it is worked out: [x, y, z, how far the road reaches to either side]. */
type Sample = number[];

/** How far apart a line's samples are, in metres. */
const STEP = 1;
/** Roads that meet at less than this angle merge, over a longer stretch, instead of turning a corner (radians). */
const MERGE = 0.45;
/** A corner between two roads is rounded over this many metres of each. */
const CORNER = 13;
/** A merge leaves the first road this far before its end, and is on the next this far after. */
const LEAVE = 12;
const JOIN = 75;
/** A corner turning less than this is not one a driver needs telling about (radians). */
const TOLD = 0.4;

const lerp = (a: readonly number[], b: readonly number[], t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const flatDistance = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The direction from a to b on the ground, [x, z]. */
function heading(a: readonly number[], b: readonly number[]): Vec2 {
  const x = b[0] - a[0], z = b[2] - a[2];
  const n = Math.hypot(x, z) || 1;
  return [x / n, z / n];
}
/** The signed turn from heading `a` to heading `b`, both [x, z]: positive turns right. */
export const turnOf = (a: readonly number[], b: readonly number[]) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);

/** Points `STEP` or so apart along a list of points, by their distance on the ground. */
function evenly(points: Sample[], closed: boolean): { out: Sample[]; length: number } {
  const list = closed ? [...points, points[0]] : points;
  const cum = [0];
  for (let i = 1; i < list.length; i++) cum.push(cum[i - 1] + flatDistance(list[i - 1], list[i]));
  const length = cum[cum.length - 1];
  const n = Math.max(2, Math.round(length / STEP));
  const out: Sample[] = [];
  let j = 1;
  for (let i = 0; i <= (closed ? n - 1 : n); i++) {
    const d = (length * i) / n;
    while (j < list.length - 1 && cum[j] < d) j++;
    const long = cum[j] - cum[j - 1];
    const t = long === 0 ? 0 : (d - cum[j - 1]) / long;
    const p: Sample = lerp(list[j - 1], list[j], t);
    // The half width rides along as a fourth number.
    p.push(list[j - 1][3] + (list[j][3] - list[j - 1][3]) * t);
    out.push(p);
  }
  return { out, length };
}

/** A smooth curve through a road's samples, which are 10 m apart and so cut the insides of its bends; `round` runs on from the last to the first. */
function smooth(points: Sample[], round = false): Sample[] {
  if (points.length < 3) return points;
  const out: Sample[] = [];
  const n = points.length;
  const point = (i: number) => (round ? points[(i + n) % n] : points[i]);
  for (let i = 0; i < (round ? n : n - 1); i++) {
    const p1 = point(i), p2 = point(i + 1);
    const p0 = point(i - 1) ?? p1, p3 = point(i + 2) ?? p2;
    const d1 = Math.max(0.01, flatDistance(p0, p1)), d2 = Math.max(0.01, flatDistance(p1, p2)), d3 = Math.max(0.01, flatDistance(p2, p3));
    // Tangents by distance, so an extra sample added at a junction doesn't kink it.
    const m1 = p1.slice(0, 3).map((v, k) => ((v - p0[k]) / d1 * d2 + (p2[k] - v) / d2 * d1) / (d1 + d2) * d2);
    const m2 = p2.slice(0, 3).map((v, k) => ((v - p1[k]) / d2 * d3 + (p3[k] - v) / d3 * d2) / (d2 + d3) * d2);
    if (p0 === p1) for (let k = 0; k < 3; k++) m1[k] = p2[k] - p1[k];
    if (p3 === p2) for (let k = 0; k < 3; k++) m2[k] = p2[k] - p1[k];
    const steps = Math.max(1, Math.round(d2 / STEP));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const at = [0, 1, 2].map((k) => (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1[k] + (3 * t2 - 2 * t3) * p2[k] + (t3 - t2) * m2[k]);
      at.push(p1[3]);
      out.push(at);
    }
  }
  if (!round) out.push(points[n - 1]);
  return out;
}

/** The points moved `side` metres to the right of the way they run; `round` as in `smooth`. */
function beside(points: Sample[], side: number, round = false): Sample[] {
  if (side === 0) return points;
  const n = points.length;
  const point = (i: number) => points[round ? (i + n) % n : clamp(i, 0, n - 1)];
  return points.map((p, i) => {
    const [hx, hz] = heading(point(i - 1), point(i + 1));
    return [p[0] - hz * side, p[1], p[2] + hx * side, p[3]];
  });
}

/** A run of points without its first `from` metres and its last `to`; never less than a tenth of it left. */
function trimmed(points: Sample[], from: number, to: number): Sample[] {
  const long = points.length - 1;
  const a = Math.min(Math.round(from / STEP), Math.floor(long * 0.45));
  const b = Math.min(Math.round(to / STEP), Math.floor(long * 0.45));
  return points.slice(a, points.length - b);
}

/** The curve that carries one run into the next: leaving the way it runs, arriving the way the next does. */
function bridge(a: Sample[], b: Sample[]): Sample[] {
  const p0 = a[a.length - 1], p3 = b[0];
  const h0 = heading(a[Math.max(0, a.length - 3)], p0), h3 = heading(p3, b[Math.min(b.length - 1, 2)]);
  // 0.39 of the way across makes a right angle a quarter of a circle.
  const reach = flatDistance(p0, p3) * 0.39;
  const p1 = [p0[0] + h0[0] * reach, p0[1], p0[2] + h0[1] * reach], p2 = [p3[0] - h3[0] * reach, p3[1], p3[2] - h3[1] * reach];
  const n = Math.max(2, Math.round(flatDistance(p0, p3) / STEP));
  const out: Sample[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n, v = 1 - t;
    const k = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t];
    const at = [0, 1, 2].map((c) => k[0] * p0[c] + k[1] * p1[c] + k[2] * p2[c] + k[3] * p3[c]);
    at.push(p0[3] + (p3[3] - p0[3]) * t);
    out.push(at);
  }
  return out;
}

/** The samples ready to be asked about: see the methods. */
function lineFrom(points: Sample[], length: number, closed: boolean, turns: LineTurn[] = []): CourseLine {
  const n = points.length;
  const gaps = closed ? n : n - 1;
  const each = length / gaps;
  const wrap = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const headings = points.map((_, i) => heading(points[wrap(i - 1)], points[wrap(i + 1)]));
  // What is asked of the line for every kart every tick, kept flat: where each sample is, how far the road turns
  // from each to the second one on, and the furthest any two neighbours are apart on the ground.
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), zs = points.map((p) => p[2]);
  const bendsAt = headings.map((h, i) => turnOf(h, headings[wrap(i + 2)]));
  let gap = 1e-6;
  for (let i = 0; i < gaps; i++) gap = Math.max(gap, flatDistance(points[i], points[wrap(i + 1)]));
  const line: CourseLine = {
    length,
    closed,
    turns,
    /** The heading [x, z] at `d` metres, from the nearest sample. Before the start and past the end of an open line, its end's. */
    headingAt: (d) => headings[wrap(Math.round(d / each))],
    /** How far the road turns over each two metres of the `metres` from `d` on, in radians, positive to the right: a list, nearest first. */
    bends(d, metres) {
      const out: number[] = [];
      let i = wrap(Math.round(d / each));
      for (let s = 2; s <= metres; s += 2) {
        let j = Math.round((d + s) / each);
        if (j < 0 || j >= n) j = wrap(j);
        out.push(j - i === 2 ? bendsAt[i] : turnOf(headings[i], headings[j]));
        i = j;
      }
      return out;
    },
    /** The point at `d` metres. */
    at(d) {
      const s = closed ? d / each : clamp(d / each, 0, gaps);
      const i = Math.floor(s);
      return lerp(points[wrap(i)], points[wrap(i + 1)], s - i);
    },
    /** How far the road reaches to either side of the line at `d`, in metres. */
    halfAt: (d) => points[wrap(Math.round(d / each))][3],
    /** The next corner a driver is told of, from `d` and no more than `within` metres on, round a closed line's end too: { angle, in (metres to it) }; null for none. */
    turnAhead(d, within) {
      let best: { angle: number; in: number } | null = null;
      for (const t of turns) {
        const gone = closed ? (((t.d - d) % length) + length) % length : t.d - d;
        if (gone > 0 && gone < within && (best === null || gone < best.in)) best = { angle: t.angle, in: gone };
      }
      return best;
    },
    /**
     * Where [x, y, z] is along the line: { d (metres along), offset (metres right of it, negative left), off
     * (how far from it) }. With `from`, only within `within` metres of there, so a course that passes near
     * itself can't be jumped along.
     */
    closest(p, from: number | null = null, within = 40) {
      const x = p[0], y = p[1], z = p[2];
      const first = from === null ? 0 : Math.floor((from - within) / each);
      const last = from === null ? n - 1 : Math.ceil((from + within) / each);
      let best = 0, bestD = Infinity;
      // How near the nearest is at most: as near as the sample where it was. The samples are looked at in order, but
      // one `flat` metres off has none nearer than that before (flat - near) / gap further on, so those are passed over.
      let near = Infinity;
      if (from !== null) {
        const i = wrap(Math.round(from / each));
        near = Math.hypot(xs[i] - x, zs[i] - z, Math.max(0, Math.abs(ys[i] - y) - 3) * 4);
      }
      for (let i = first; i <= last;) {
        const k = i >= 0 && i < n ? i : wrap(i);
        const dx = xs[k] - x, dz = zs[k] - z, high = Math.abs(ys[k] - y) - 3;
        const flat = dx * dx + dz * dz;
        const d = high > 0 ? flat + (high * 4) ** 2 : flat;
        if (d < bestD) {
          bestD = d;
          best = k;
          near = Math.min(near, Math.sqrt(d));
        }
        i += Math.max(1, Math.ceil((Math.sqrt(flat) - near) / gap - 1e-6));
      }
      const q = points[best];
      const [hx, hz] = headings[best];
      const dx = x - q[0], dz = z - q[2];
      const along = clamp(dx * hx + dz * hz, -each, each);
      const d = best * each + along;
      return { d: closed ? ((d % length) + length) % length : clamp(d, 0, length), offset: dz * hx - dx * hz, off: Math.hypot(dx - along * hx, dz - along * hz) };
    },
  };
  return line;
}

/**
 * The line of a course over the roads of graph `g` (road_graph's buildGraph), through each of the points
 * `via` ([x, y, z]) in turn by the quickest way, and back to the first when `closed`. `lanes` says, for each
 * road, { half (how far the line may be left on either side), side (how far right of the road's middle the
 * line runs: a freeway is driven on its right half) }. Null where no road leads.
 */
export function courseLine(g: RoadGraph, lanes: Lane[], via: Vec3[], closed = false): CourseLine | null {
  const stops = via.map((p) => nearestNode(g, p[0], p[1], p[2]));
  if (stops.length < 2 || stops.some((s) => s < 0)) return null;
  if (closed) stops.push(stops[0]);
  const ids = [stops[0]];
  for (let i = 1; i < stops.length; i++) {
    const hop = waysTo(g, stops[i]);
    if (hop[stops[i - 1]] === null) return null;
    for (let u = hop[stops[i - 1]]; u !== null && u !== -1; u = hop[u]) ids.push(u);
  }
  if (closed) ids.pop();

  // One run of points for each road driven along; a road only passed through (one sample) is not one.
  let runs: { road: number; points: Sample[] }[] = [];
  for (const u of ids) {
    const road = g.roadOf[u];
    if (runs.length === 0 || runs[runs.length - 1].road !== road) runs.push({ road, points: [] });
    runs[runs.length - 1].points.push([...g.nodes[u], lanes[road].half]);
  }
  runs = runs.filter((r) => r.points.length > 1);
  if (runs.length === 0) return null;
  // A loop that starts part way along a road ends on the same road: one run, not two.
  if (closed && runs.length > 1 && runs[0].road === runs[runs.length - 1].road) {
    const last = runs[runs.length - 1];
    runs.pop();
    runs[0].points = [...last.points, ...runs[0].points];
  }
  // A course round one closed road has no corner where it comes back to its start: the road runs on.
  const round = closed && runs.length === 1;
  // A closed road's ends are two samples in one place.
  if (round) runs[0].points = runs[0].points.filter((p, i, all) => flatDistance(p, all[(i + 1) % all.length]) > 0.01);
  const pieces = runs.map((r) => smooth(beside(r.points, lanes[r.road].side, round), round));

  // Each meeting of two roads: a corner rounded over a few metres of both, or a merge eased over many.
  const meets: number[] = [];
  const count = closed && pieces.length > 1 ? pieces.length : pieces.length - 1;
  const cuts = pieces.map(() => [0, 0]);
  for (let i = 0; i < count; i++) {
    const a = pieces[i], b = pieces[(i + 1) % pieces.length];
    const angle = turnOf(heading(a[Math.max(0, a.length - 12)], a[a.length - 1]), heading(b[0], b[Math.min(b.length - 1, 12)]));
    const merges = Math.abs(angle) < MERGE;
    cuts[i][1] = merges ? LEAVE : CORNER;
    cuts[(i + 1) % pieces.length][0] = merges ? JOIN : CORNER;
    meets.push(angle);
  }
  const kept = pieces.map((p, i) => trimmed(p, cuts[i][0], cuts[i][1]));
  const points: Sample[] = [];
  const turns: LineTurn[] = [];
  let along = 0;
  const add = (p: Sample) => {
    if (points.length > 0) along += flatDistance(points[points.length - 1], p);
    points.push(p);
  };
  kept.forEach((piece, i) => {
    piece.forEach(add);
    if (i >= count) return;
    const curve = bridge(piece, kept[(i + 1) % kept.length]);
    const from = along;
    curve.forEach(add);
    if (Math.abs(meets[i]) > TOLD) turns.push({ d: (from + along) / 2, angle: meets[i] });
  });
  const { out, length } = evenly(points, closed);
  return lineFrom(out, length, closed, turns);
}

/** The line of a track's own closed curve, `half` metres of road to either side. */
export function trackLine(curve: Pick<PwCurve, "at" | "length">, half: number): CourseLine {
  const n = Math.max(8, Math.ceil(curve.length));
  const points: Sample[] = [];
  for (let i = 0; i < n; i++) points.push([...curve.at(i / n), half]);
  return lineFrom(points, curve.length, true);
}
