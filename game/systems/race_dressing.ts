// Puts up what a race on the county's roads needs along its course as its grid gathers, and takes it down
// when the race is over. What a track has standing for good (components/race_fixture.ts) is left as it is, and
// nothing is put in its place. A restart leaves it standing. A piece whose place has a kart on it is left out until
// the kart has gone. What is up is read from the pieces themselves, so nothing is put up twice.
//
// Runs in `act`, after the race has decided its stage (systems/road_race.ts).
import { county } from "./map_roads";
import { lineOfCourse } from "./race_line";
import { dressingOf, facing, groundUnder, roomFor, standOf } from "./course_dressing";
import { courseAt } from "../data/courses";
import { axesOf } from "./axes";
import { put } from "./put";
import type { CourseLine, Fixture, Piece, Quat, RoadGraph, Vec3 } from "../data/shapes";

const R = pw.component("road_race");
const [courseOf, stage, own] = ["course", "stage", "own"].map((n) => R.property(n));

const PIECES = { closed: "Road closed", left: "Race arrows: left", right: "Race arrows: right", finish: "Race arch: finish",
  barrier: "Race barrier", kerb: "Race kerb", board100: "Braking board: 100", board50: "Braking board: 50",
  warnCows: "Warning sign: cows crossing", warnHoist: "Warning sign: falling hay", warnMud: "Warning sign: mud" };
/** A piece is dropped onto the road from this far above it, and looks this far down, in metres. */
const ABOVE = 3;
const BELOW = 8;
/** Beside the road the ground is looked for this far down, to the bottom of the deepest drop, in metres. */
const DEEP = 400;

/** What tells a kart from the ground: every kart has a top speed, and a card that isn't there reads 0. */
const topSpeed = pw.field("kart", "topSpeed");
const isKart = (o: PwObject | null) => o !== null && o.get(topSpeed) > 0;

const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
const F = pw.component("race_fixture");
const [across, along] = ["across", "along"].map((n) => F.property(n));
// A word, which reads 0 as a number.
const fills = pw.choice("race_fixture", "fills");

/** The kinds of permanent piece that keep a slot to themselves. */
const SLOTS = new Set<string | undefined>(["barrier", "kerb", "board", "arch"]);

/** The course whose pieces should be standing; 0 for none. */
let standing = 0;
/** Where this tick's karts are. */
let karts: Vec3[] = [];
/** How many pieces stand this tick, and where: null when there are as many as the last course worked out has, and nobody needs to know. */
let count = 0, up: Vec3[] | null = null;
/** The permanent pieces, read once for the county's roads: neither moves. `own` is how many keep a slot to themselves. */
let fixtures: { graph: RoadGraph | null; list: Fixture[]; own: number } = { graph: null, list: [], own: 0 };
type Standing = Piece & { stand: { y: number; rotation: Quat } };
/** The last course's pieces and how each stands, worked out once: always the same for the same line, roads and ground. */
let worked: { line: CourseLine | null; graph: RoadGraph | null; pieces: Standing[] } = { line: null, graph: null, pieces: [] };

function piecesOf(n: number, line: CourseLine, physics: PwPhysics): Standing[] {
  if (worked.line === line && worked.graph === county.graph) return worked.pieces;
  const under = ([x, y, z]: readonly number[], deep: number) => groundUnder([x, y + ABOVE, z], (from) => physics.ray(from, [0, -1, 0], from[1] - y + deep), isKart);
  const pieces = dressingOf(county.graph, county.lanes, line, courseAt(n), fixtures.list, (at) => under(at, DEEP))
    .map((p) => ({ ...p, stand: standOf(p, ([x, z]) => under([x, p.at[1], z], BELOW)) }));
  worked = { line, graph: county.graph, pieces };
  return pieces;
}

pw.registerSystem("race fixtures", { includeComponents: ["race_fixture"] }, ({ objects }) => {
  if (fixtures.graph === county.graph) return;
  const list = [...objects].map((o): Fixture => {
    const nose = axesOf(o.get(rotation)).forward;
    return { fills: o.get(fills) ?? "nothing", at: o.get(position), heading: facing([nose[0], nose[2]]), half: [o.get(across) / 2, o.get(along) / 2] };
  });
  fixtures = { graph: county.graph, list, own: list.filter((f) => SLOTS.has(f.fills)).length };
});

pw.registerSystem("race dressing karts", { includeComponents: ["kart"] }, ({ objects }) => {
  karts = [...objects].filter((kart) => kart.active).map((kart) => kart.get(position));
});

pw.registerSystem("race dressing up", { includeComponents: ["race_piece"] }, ({ objects }) => {
  const all = [...objects];
  count = all.length;
  up = worked.line !== null && count >= worked.pieces.length ? null : all.map((piece) => piece.get(position));
});

pw.registerSystem("race dressing", { includeComponents: ["road_race"] }, ({ objects, physics }) => {
  standing = 0;
  for (const o of objects) {
    put(o, own, fixtures.own);
    const n = o.get(stage) > 0 ? o.get(courseOf) : 0;
    const line = n > 0 ? lineOfCourse(n) : null;
    if (line === null) continue;
    standing = n;
    const pieces = piecesOf(n, line, physics);
    // Another course's than the last: where they stand is read next tick, and what is missing put up then.
    if (count >= pieces.length || up === null) continue;
    for (const p of pieces) {
      const [x, , z] = p.at;
      if (up.some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.5) || !roomFor(p, karts)) continue;
      pw.spawn(pw.blueprint(PIECES[p.piece]), { position: { x, y: p.stand.y, z }, rotation: p.stand.rotation });
    }
  }
});

pw.registerSystem("race dressing down", { includeComponents: ["race_piece"] }, ({ objects }) => {
  if (standing === 0) for (const piece of objects) piece.despawn();
});
