// Where a course's rows of feed sacks stand, worked out from its line, as its dressing is: a row every so
// often on a straight bit of road, whole rows across it by turns with part rows on the inside before a
// corner. A course that wants its own says so (`sacks` in data/courses.ts). Pure: systems/feed_sacks.ts puts
// them on the ground.
import type { Course, CourseLine, Vec3 } from "../data/shapes";
import type { Corner } from "./course_edges";
import { cornersOf } from "./course_edges";
import { turnOf } from "./course_line";
import { clearOfHazards } from "./hazard_places";

/** A row every this many metres, or a little more so they come out even. */
const EVERY = 230;
/** The first is this far after the start, and the last this far before a finish or a loop's start, in metres. */
const FIRST = 110;
const LAST = 100;
const BEFORE_START = 60;
/** A row moves up to this far either way to stand on straight road, looked for this often, in metres. */
const SHIFT = 40;
const LOOK = 4;
/** The road is straight for a row when it turns little over this far before it and after it, in metres. */
const RUN_IN = 24;
const RUN_OUT = 12;
/** Sacks stand this far apart and this far in from the road's edge, in metres, and a row has this many at most. */
const APART = 1.85;
const EDGE = 1.2;
const MOST = 5;
/** A part row has this many, on the side of the next corner within this many metres. */
const PART = 2;
const CORNER_WITHIN = 120;

/** A row of sacks: metres along the line, and 0 for the whole width of the road, 1 for its right side or -1 for its left. */
export type SackRow = { d: number; side: number };
/** One sack, told of at `sacksOf`. */
export type Sack = { at: Vec3; row: number; d: number; lane: number; heading: number };

const wrapped = (d: number, line: CourseLine) => (line.closed ? ((d % line.length) + line.length) % line.length : d);

/** How far the road turns, all told, on the way to and from `d` (radians). */
function bendAt(line: CourseLine, d: number) {
  let bend = 0;
  for (let s = -RUN_IN; s < RUN_OUT; s += LOOK) bend += Math.abs(turnOf(line.headingAt(d + s), line.headingAt(d + s + LOOK)));
  return bend;
}

/**
 * The straightest place for a row within reach of `d`, between `from` and `to` and clear of every hazard, nearest first
 * when several are as good; further off if there is none that near, and null if there is none at all.
 */
function straightNear(line: CourseLine, course: Course, d: number, from: number, to: number): number | null {
  let best: number | null = null, least = Infinity;
  for (let s = 0; s <= SHIFT || (best === null && s <= to - from); s += LOOK) {
    for (const at of s === 0 ? [d] : [d - s, d + s]) {
      if (at < from || at > to || !clearOfHazards(line, course, at)) continue;
      const bend = bendAt(line, at) + s * 0.001;
      if (bend < least) { least = bend; best = at; }
    }
  }
  return best;
}

/** The metres right of the line of a row's sacks; `side` is 0 for the whole width, or 1 right, -1 left for a part row. */
function across(half: number, side: number): number[] {
  const room = half - EDGE;
  const fit = Math.max(1, Math.min(MOST, Math.floor((2 * room) / APART) + 1));
  if (side === 0) return [...Array(fit).keys()].map((i) => (i - (fit - 1) / 2) * APART);
  return [...Array(Math.min(PART, fit)).keys()].map((i) => side * (room - i * APART)).sort((a, b) => a - b);
}

/** The side of the next corner after `d`, 1 right or -1 left; 0 with none near. */
function cornerAfter(line: CourseLine, corners: Corner[], d: number) {
  let near = CORNER_WITHIN, way = 0;
  for (const c of corners) {
    const to = line.closed ? wrapped(c.from - d, line) : c.from - d;
    if (to >= 0 && to < near) { near = to; way = c.way; }
  }
  return way;
}

/** The rows of a course on its line: [{ d (metres along), side (0 the whole width, 1 right, -1 left) }]. */
export function rowsOf(line: CourseLine, course: Course): SackRow[] {
  if (course.sacks !== undefined) return course.sacks.map(({ d, side = 0 }) => ({ d, side }));
  const from = course.start + FIRST;
  const to = course.closed ? course.start + line.length - BEFORE_START : course.finish - LAST;
  if (to < from) return [];
  const gaps = Math.max(1, Math.floor((to - from) / EVERY));
  const corners = cornersOf(line);
  const rows: SackRow[] = [];
  for (let i = 0; i <= gaps; i++) {
    const d = straightNear(line, course, from + ((to - from) * i) / gaps, from, to);
    if (d !== null) rows.push({ d: wrapped(d, line), side: i % 2 === 0 ? 0 : cornerAfter(line, corners, d) });
  }
  return rows;
}

/**
 * Every sack of a course: { at ([x, y, z] on its line's road, before the ground is looked for), row,
 * d (metres along the line), lane (metres right of it), heading (the road's there, in radians) }.
 */
export function sacksOf(line: CourseLine, course: Course): Sack[] {
  return rowsOf(line, course).flatMap(({ d, side }, row) => {
    const [x, y, z] = line.at(d);
    const [hx, hz] = line.headingAt(d);
    return across(line.halfAt(d), side).map((right) => ({ at: [x - hz * right, y, z + hx * right], row, d, lane: right, heading: Math.atan2(-hx, -hz) }));
  });
}
