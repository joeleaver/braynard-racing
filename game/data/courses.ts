// The county's courses, as data (Design, "What a track is, as data"). A course is a drive over roads that
// are always there: `via` is the points it goes through, in order, by the quickest way along the roads
// (systems/course_line.ts makes the line). Everything else is measured in metres along that line, so
// another course is another entry here, plus its race-start area in the scene: a Pull Up card of kind 6
// whose `course` is the entry's id, with a Map Pin of kind 1 beside it.
//
//   id           what the save and the scene call it: never change one that has shipped
//   name         on the start area's board, the HUD and the map
//   via          [x, y, z] points: the first is where the line starts, with room behind the start for the grid
//   closed       true for a loop, back to the first point; `laps` counts only then
//   start        where the start line is, metres along the line
//   finish       where a point-to-point course ends (a loop finishes at its start). Leave ~100 m of road after it to pull up in
//   checkpoints  metres along the line, in order
//   field        how many karts race, 8 at most
//   slot         the player's place on the grid, 1 at the front
//   prize        money for 1st, 2nd, 3rd …; places past the end get nothing
//   medals       the time to beat for each egg, in seconds
//   hazards      what is in the way (data/hazards.ts): { kind ("cows", "hoist" or "mud"), d (metres along the line) }, and for mud
//                `to` (where it ends) and `side` (1 the right half of the road, -1 the left). A hoist's frame and the mud are in
//                the scene for good, at the same place
import type { Course, CourseLine, CourseRecord } from "./shapes";

export const COURSES: Course[] = [
  {
    id: "milk-run",
    name: "The Milk Run",
    says: "Down Home Farm's back lane, through the yard and out onto the Ring.",
    via: [[560, 82.7, -190], [-300, 57, 480], [-800, 48.7, 600]],
    closed: false,
    laps: 1,
    start: 60,
    finish: 1580,
    checkpoints: [330, 640, 920, 1200, 1400],
    field: 8,
    slot: 6,
    prize: [120, 80, 50, 25, 25, 10, 10, 10],
    medals: { gold: 76, silver: 82, bronze: 92 },
    hazards: [{ kind: "cows", d: 800 }],
  },
  {
    id: "barnyard-loop",
    name: "The Barnyard Loop",
    says: "Over barn hill, off the hop and round the bottom field, three times.",
    via: [[-26.1, 62.9, 90.0], [-338.0, 66.5, 170.2], [-288.8, 58.8, 337.9], [-132.3, 62.2, 251.1]],
    closed: true,
    laps: 3,
    start: 56,
    checkpoints: [360, 660, 960],
    field: 8,
    slot: 6,
    prize: [150, 100, 60, 30, 30, 15, 15, 15],
    medals: { gold: 190, silver: 202, bronze: 225 },
    hazards: [{ kind: "mud", d: 545, to: 580, side: -1 }, { kind: "hoist", d: 1060 }],
  },
];

/** Course `n`, counted from 1 as a kart's and the race's cards do; undefined for 0. */
export const courseAt = (n: number) => COURSES[n - 1];
/** The number of the course called `id`, 0 for none. */
export const courseNumber = (id: string) => COURSES.findIndex((c) => c.id === id) + 1;

/** The eggs a time can earn, worst first: a saved medal is a place in this list, counted from 1. */
export const MEDALS = ["bronze", "silver", "gold"];
/** The medal a time earns on a course: 3 gold, 2 silver, 1 bronze, 0 none. */
export const medalFor = (course: Course, time: number) => (time <= 0 ? 0 : time <= course.medals.gold ? 3 : time <= course.medals.silver ? 2 : time <= course.medals.bronze ? 1 : 0);

/** A course's laps for the HUD to count; null for a point-to-point one, whose checkpoints it counts instead (undefined, a track, counts laps). */
export const lapsOf = (course: Course | undefined) => (course !== undefined && !course.closed ? null : course?.laps);

/**
 * What a finish earns: { time (as it is kept, to the millisecond), prize, medal (this race's), kept (the record
 * to save: { medal, best }), isNew (whether it beat the best before; equalling it doesn't) }. `before` is the
 * player's record until now, 0s for none.
 */
export function earned(course: Course, place: number, finished: number, before: CourseRecord) {
  const time = Math.round(finished * 1000) / 1000;
  const medal = medalFor(course, time);
  const isNew = before.best <= 0 || time < before.best;
  return { time, prize: course.prize[place - 1] ?? 0, medal, kept: { medal: Math.max(before.medal, medal), best: isNew ? time : before.best }, isNew };
}

/** Why a course can't be raced along its line (null where no road leads); null when it can. */
export function problemWith(course: Course, line: CourseLine | null): string | null {
  if (line === null) return "no road leads through all its points";
  // A kart is never further along than the line's end, so a finish there or past it is never crossed.
  const end = line.length - 1;
  if (!course.closed && course.finish >= end) return `its finish is at ${course.finish} m, and its line ends at ${Math.floor(line.length)} m`;
  if (!course.closed && course.finish <= course.start) return "its finish is not after its start";
  if (course.start >= end) return `its start is at ${course.start} m, and its line ends at ${Math.floor(line.length)} m`;
  return null;
}

/** How long a course is to race, in metres: one lap of a loop, or start to finish. */
export const lapOf = (course: Course, line: CourseLine) => (course.closed ? line.length : course.finish - course.start);

/** The grid's rows: two abreast, each row this far behind the one in front, the first this far behind the line. */
const ROW = 5;
const FIRST = 4;
const ASIDE = 1.6;
/** Grid place `slot` (1 at the front): { d (metres along the line), side (metres right of it) }. The right of each row starts half a row back. */
export function gridPlace(course: Course, slot: number) {
  const row = Math.floor((slot - 1) / 2);
  const right = (slot - 1) % 2;
  return { d: course.start - FIRST - row * ROW - right * (ROW / 2), side: right ? ASIDE : -ASIDE };
}

/**
 * Whether a race ends for whoever is still out: `clock` seconds in, the first racer home at `first` (0 for
 * nobody yet). One race is on at a time, so a player who never finishes can't hold it up for ever.
 */
export const outOfTime = (clock: number, first: number, { limit, longest }: { limit: number; longest: number }) => (first > 0 && clock - first > limit) || clock > longest;
