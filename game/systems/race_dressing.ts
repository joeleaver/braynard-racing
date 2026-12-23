// Puts up what a race on the county's roads needs along its course as its grid gathers, and takes it down
// when the race is over. A restart leaves it standing. A piece whose place has a kart on it is left out until
// the kart has gone. What is up is read from the pieces themselves, so nothing is put up twice.
//
// Runs in `act`, after the race has decided its stage (systems/road_race.ts).
import { county } from "./map_roads";
import { lineOfCourse } from "./race_line";
import { dressingOf, groundUnder, roomFor } from "./course_dressing";
import { courseAt } from "../data/courses";

const R = pw.component("road_race");
const [courseOf, stage] = ["course", "stage"].map((n) => R.property(n));

const PIECES = { closed: "Road closed", left: "Race arrows: left", right: "Race arrows: right", finish: "Race arch: finish" };
/** A piece is dropped onto the road from this far above it, and looks this far down, in metres. */
const ABOVE = 3;
const BELOW = 8;

/** What tells a kart from the ground: every kart has a top speed, and a card that isn't there reads 0. */
const topSpeed = pw.field("kart", "topSpeed");
const isKart = (o) => o !== null && o.get(topSpeed) > 0;

const position = pw.vec3("transform", "position");

/** The course whose pieces should be standing; 0 for none. */
let standing = 0;
/** Where this tick's karts and standing pieces are. */
let karts = [], up = [];
/** The last course's pieces, worked out once: always the same for the same line and roads. */
let worked = { line: null, graph: null, pieces: [] };

function piecesOf(n, line) {
  if (worked.line !== line || worked.graph !== county.graph) worked = { line, graph: county.graph, pieces: dressingOf(county.graph, county.lanes, line, courseAt(n)) };
  return worked.pieces;
}

pw.registerSystem("race dressing karts", { includeComponents: ["kart"] }, ({ objects }) => {
  karts = [...objects].filter((kart) => kart.active).map((kart) => kart.get(position));
});

pw.registerSystem("race dressing up", { includeComponents: ["race_piece"] }, ({ objects }) => {
  up = [...objects].map((piece) => piece.get(position));
});

pw.registerSystem("race dressing", { includeComponents: ["road_race"] }, ({ objects, physics }) => {
  standing = 0;
  for (const o of objects) {
    const n = o.get(stage) > 0 ? o.get(courseOf) : 0;
    const line = n > 0 ? lineOfCourse(n) : null;
    if (line === null) continue;
    standing = n;
    for (const p of piecesOf(n, line)) {
      const [x, y, z] = p.at;
      if (up.some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.5) || !roomFor(p, karts)) continue;
      const ground = groundUnder([x, y + ABOVE, z], (from) => physics.ray(from, [0, -1, 0], from[1] - y + BELOW), isKart);
      pw.spawn(pw.blueprint(PIECES[p.piece]), { position: { x, y: ground ?? y, z }, rotation: pw.axisAngle([0, 1, 0], p.heading) });
    }
  }
});

pw.registerSystem("race dressing down", { includeComponents: ["race_piece"] }, ({ objects }) => {
  if (standing === 0) for (const piece of objects) piece.despawn();
});
