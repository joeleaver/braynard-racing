// Where a kart is along what it races: a track's own curve (its Kart card's `track`), or a course over the
// county's roads (its `course`; data/courses.ts). systems/rivals.ts steers by it and systems/laps.ts counts
// by it, so both kinds of race are driven and counted by the same rules.
import { COURSES, courseAt, lapOf, problemWith } from "../data/courses";
import { county } from "./map_roads";
import { courseLine, trackLine } from "./course_line";
import type { Course, CourseLine } from "../data/shapes";

const K = pw.component("kart");
const courseOf = K.property("course");
const lastT = K.property("lastT");
const trackOf = pw.object("kart", "track");
const position = pw.vec3("transform", "position");

/** How far a rival may be sent from a track's centre line, and the metre it is kept inside the edge. */
const TRACK_HALF = 5.5;

const tracks = new Map<string, CourseLine>();
function lineOfTrack(curve: PwCurve): CourseLine {
  // A curve is known by its length and where it starts: objects carry no id that lasts past a tick.
  const start = curve.at(0);
  const key = `${curve.length}:${start.join(":")}`;
  let line = tracks.get(key);
  if (line === undefined) tracks.set(key, (line = trackLine(curve, TRACK_HALF)));
  return line;
}

const courses = new Map<number, CourseLine | null>();
let builtFrom: string | null = null;
/** The line of course `n` over the county's roads as they are now; null when it can't be raced on them, which is said once in the Console. */
export function lineOfCourse(n: number): CourseLine | null {
  if (builtFrom !== county.key) {
    courses.clear();
    builtFrom = county.key;
  }
  if (!courses.has(n)) {
    const c = COURSES[n - 1];
    let line: CourseLine | null = null;
    // A scene without roads has no courses, and nothing wrong with them.
    if (c !== undefined && county.graph.nodes.length > 0) {
      line = courseLine(county.graph, county.lanes, c.via, c.closed);
      const problem = problemWith(c, line);
      if (problem !== null) {
        console.error(`The course "${c.id}" can't be raced: ${problem} (data/courses.ts).`);
        line = null;
      }
    }
    courses.set(n, line);
  }
  return courses.get(n) ?? null;
}

/** Where a kart is along what it races, as `placeOn` answers it. */
type Placed = { line: CourseLine; d: number; offset: number; off: number; start: number; lap: number; course: Course | null };

/**
 * Where a kart is along what it races, or null with nothing to race along: { line, d (metres along), offset
 * (metres right of the line), off (metres from it), start (where the race starts along it), lap (metres in one
 * lap), course (its data, null on a track) }. `at` is where the kart is, for a caller that has read it already.
 */
export function placeOn(kart: PwObject, at: readonly number[] = kart.get(position)): Placed | null {
  const n = kart.get(courseOf);
  if (n > 0) {
    const line = lineOfCourse(n);
    const course = courseAt(n);
    if (line === null || course === undefined) return null;
    const last = kart.get(lastT);
    const { d, offset, off } = line.closest(at, last < 0 ? null : last * line.length);
    return { line, d, offset, off, start: course.start, lap: lapOf(course, line), course };
  }
  const track = kart.get(trackOf);
  if (track === null || !track.exists) return null;
  const line = lineOfTrack(track.curve);
  const near = track.curve.closest(at);
  return { line, d: near.t * line.length, offset: near.offset, off: Math.abs(near.offset), start: 0, lap: line.length, course: null };
}
