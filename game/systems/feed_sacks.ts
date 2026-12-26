// The feed sacks across a race's course: put up as its grid gathers, taken by whoever drives through one and
// back a few seconds later, whole again for a restart, and gone with the race. Where they stand is
// systems/course_sacks.ts's; what a kart gets is systems/items.ts's.
//
// Runs in `act`, after the race has decided its stage (systems/road_race.ts), before the rivals look for a
// sack to take and before systems/items.ts.
import { RULES } from "../data/items";
import { courseAt } from "../data/courses";
import { lineOfCourse } from "./race_line";
import { sacksOf } from "./course_sacks";
import { sharedOut } from "./item_rules";
import { groundUnder } from "./course_dressing";
import { GATHER, field, isKart } from "./items_field";
import type { Sack } from "./course_sacks";
import type { CourseLine, Vec3 } from "../data/shapes";

const back = pw.field("feed_sack", "back");
const look = pw.object("feed_sack", "look");
const position = pw.vec3("transform", "position");

/** This many go up in a tick at most, so they don't add to the tick the course is dressed in. */
const AT_ONCE = 3;
/** The ground is looked for from this far above the road to this far below it, in metres. */
const ABOVE = 3;
const BELOW = 8;
/** They bob this far either way about this height over the road, in metres, once in this many seconds. */
const BOB = 0.09;
const FLOATS = 0.16;
const EACH = 1.6;
/** They bob only this near a player, in metres: further off, so small a movement is not seen. */
const SEEN = 120;

/** Where the sacks standing now are. */
let up: Vec3[] = [];
/** The last course's sacks, worked out once: always the same for the same line. */
let worked: { line: CourseLine | null; sacks: Sack[] } = { line: null, sacks: [] };
/** The sacks of the course being raced; none with no race on. */
function planned(): Sack[] {
  const line = field.course > 0 ? lineOfCourse(field.course) : null;
  if (line === null) return [];
  if (worked.line !== line) worked = { line, sacks: sacksOf(line, courseAt(field.course)) };
  return worked.sacks;
}
/** Whether a sack that stands at `at` is the planned one. */
const isAt = (at: readonly number[], p: Sack) => {
  const x = at[0] - p.at[0], z = at[2] - p.at[2];
  return x * x + z * z < 0.25;
};
/** Which planned sack each one was last tick, by its turn: looked at first, and only searched for when it isn't that one. */
let turns: number[] = [];
function whichOf(plan: Sack[], at: readonly number[], turn: number): Sack | undefined {
  const last: Sack | undefined = plan[turns[turn]];
  if (last !== undefined && isAt(at, last)) return last;
  const n = plan.findIndex((p) => isAt(at, p));
  turns[turn] = n;
  return plan[n];
}

pw.registerSystem("feed sacks", { includeComponents: ["feed_sack"] }, ({ objects }) => {
  const plan = planned();
  const gathering = field.stage === GATHER;
  const sacks = [...objects].map((sack, i) => {
    const at = sack.get(position), was = sack.get(back);
    const here = whichOf(plan, at, i);
    const left = gathering ? 0 : Math.max(0, was - objects.dt);
    return { sack, at, was, left, here, there: left === 0, row: here === undefined ? 0 : here.row + 1 };
  });
  up = sacks.map((s) => s.at);
  const { taken, rows } = sharedOut(sacks, field.karts);
  field.rows = rows;
  for (const [i, by] of taken) {
    sacks[i].left = RULES.regrow;
    field.taken.add(by);
  }
  const players = field.karts.filter((kart) => kart.human > 0).map((kart) => kart.at);
  for (const { sack, at, was, left, here } of sacks) {
    if (left > 0) field.empty += 1;
    else if (here !== undefined) field.standing.push({ d: here.d, lane: here.lane });
    if (left !== was) sack.set(back, left);
    const near = left === 0 && (players.length === 0 || players.some((p) => Math.abs(p[0] - at[0]) < SEEN && Math.abs(p[2] - at[2]) < SEEN));
    if (left === was && !near) continue;
    const seen = sack.get(look);
    if (seen === null || !seen.exists) continue;
    if (seen.active !== (left === 0)) seen.active = left === 0;
    // Each a little after its neighbour, so a row ripples.
    if (near) seen.set(position, [0, FLOATS + BOB * Math.sin((field.clock / EACH) * 2 * Math.PI + at[0] + at[2]), 0]);
  }
  field.sacks = up.length;
});

pw.registerSystem("feed sacks up", { includeComponents: ["road_race"] }, ({ objects, physics }) => {
  const plan = planned();
  if (up.length >= plan.length || [...objects].length === 0) return;
  const missing = plan.filter((p) => !up.some((q) => isAt(q, p)));
  for (const { at: [x, y, z], heading } of missing.slice(0, AT_ONCE)) {
    const ground = groundUnder([x, y + ABOVE, z], (from) => physics.ray(from, [0, -1, 0], from[1] - y + BELOW), isKart);
    pw.spawn(pw.blueprint("Feed sack"), { position: { x, y: ground ?? y, z }, rotation: pw.axisAngle([0, 1, 0], heading) });
  }
});

pw.registerSystem("feed sacks down", { includeComponents: ["feed_sack"] }, ({ objects }) => {
  if (field.course === 0) for (const sack of objects) sack.despawn();
});
