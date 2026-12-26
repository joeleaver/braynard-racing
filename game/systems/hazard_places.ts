// Where a course's hazards (`hazards` in data/courses.ts) stand, on its line: the ground each takes up, which no
// barrier, kerb or board may stand on; its warning sign, a good way before it; and how far feed sacks keep from it.
// Pure: systems/course_dressing.ts and systems/course_sacks.ts ask it, and systems/hazards.ts puts the cows there.
import type { Course, CourseLine, Fixture, Hazard, HazardKind, Piece, PieceName, Vec2, Vec3 } from "../data/shapes";
import { COWS, HOIST } from "../data/hazards";
import { gridPlace } from "../data/courses";
import { facing } from "./course_edges";

const wrapped = (d: number, line: CourseLine) => (line.closed ? ((d % line.length) + line.length) % line.length : d);

/** Feed sacks keep this far from a hazard, in metres along the course, so nobody has to choose between the two. */
export const NO_SACKS = 40;
/** Whether `d` is that far from every hazard of a course. */
export function clearOfHazards(line: CourseLine, course: Course, d: number): boolean {
  return (course.hazards ?? []).every((h) => {
    const long = (h.to ?? h.d) - h.d;
    if (!line.closed) return d < h.d - NO_SACKS || d > h.d + long + NO_SACKS;
    return wrapped(d - h.d + NO_SACKS, line) > long + 2 * NO_SACKS;
  });
}

/** A place on the line: { at ([x, y, z], `lane` metres right of it), across (the way to the right, [x, z]), heading (facing down the course) }. */
export function placeAt(line: CourseLine, d: number, lane = 0): { at: Vec3; across: Vec2; heading: number } {
  const [x, y, z] = line.at(d);
  const [hx, hz] = line.headingAt(d);
  return { at: [x - hz * lane, y, z + hx * lane], across: [-hz, hx], heading: facing([hx, hz]) };
}

/** Half the ground of each kind, [across the road, along it], in metres: the sheds and the way between them, and the hoist's frame. Mud is only ground. */
const GROUND: Record<string, number[]> = { cows: [COWS.shed + 2.2, 2.6], hoist: [HOIST.aside + 5, 1.8] };
/** The ground the hazards of a course take up, as a permanent piece's is said (systems/course_dressing.ts). */
export const hazardGround = (line: CourseLine, course: Course): Fixture[] => (course.hazards ?? []).filter((h) => GROUND[h.kind] !== undefined).map((h) => {
  const { at, heading } = placeAt(line, h.d);
  return { fills: "nothing", at, heading, half: GROUND[h.kind] };
});

/** The sign for each kind, as a piece of a course's dressing. */
const SIGNS: Record<HazardKind, PieceName> = { cows: "warnCows", hoist: "warnHoist", mud: "warnMud" };
/** It stands this far before its hazard, or up to this much nearer or further where something is in the way, in metres. */
const BEFORE = 100;
const SHIFT = 30;
const STEP = 5;
/** Its middle is this far out from the road's edge, in metres, on the right, where drivers here look for one. */
const OUT = 2.6;
/** The warning signs of a course: pieces, as systems/course_dressing.ts makes them. `fits` says whether one has room. */
export function signsOf(line: CourseLine, course: Course, fits: (piece: Piece) => boolean): Piece[] {
  const out: Piece[] = [];
  for (const h of course.hazards ?? []) {
    const places: number[] = [];
    for (let s = 0; s <= SHIFT; s += STEP) for (const by of s === 0 ? [0] : [s, -s]) places.push(BEFORE + by);
    // On the right if there is room anywhere, else on the left.
    const found = [1, -1].flatMap((side) => places.map((before) => {
      const d = wrapped(h.d - before, line);
      const { at, heading } = placeAt(line, d, side * (line.halfAt(d) + OUT));
      return { piece: SIGNS[h.kind], at, heading };
    })).find(fits);
    if (found !== undefined) out.push(found);
  }
  return out;
}

/** A hazard keeps this far from the grid and from a finish, in metres. */
const AFTER_START = 100;
const BEFORE_FINISH = 100;
/** What is wrong with where hazard `h` of a course stands; null when nothing is. */
export function hazardProblem(line: CourseLine, course: Course, h: Hazard): string | null {
  const to = h.to ?? h.d;
  const start = gridPlace(course, course.field).d;
  if (to < h.d) return "it ends before it begins";
  if (h.d < course.start + AFTER_START && to > start - 10) return "it is on the grid, or where the race is still in a bunch";
  // A loop finishes at its start line, just past its grid.
  if (to > (course.closed ? line.length + start : course.finish) - BEFORE_FINISH) return "it is just before the finish";
  if (line.halfAt(h.d) < 3.5) return "the road is too narrow for a way past";
  return null;
}
