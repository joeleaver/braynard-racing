// Places you pull up to (components/pull_up.ts). For each player in the open world: the nearest one
// whose radius their kart is inside is "near" (the HUD prompts), and once the kart has stood still there
// for a moment its board opens (screens/pull_up.ts) and the kart is held. Leave (the board's button, or
// the menu button: systems/menu.ts) closes it; it doesn't open again until the kart has left the radius.
//
// Runs in `act`, after the menus and before systems/dev_hold.ts, which holds the karts.
import { race, dev, seats, ROAM } from "./state";
import { drivenKart } from "./players";
import { put } from "./put";
import { recordOn } from "../data/save";
import { courseAt, courseNumber } from "../data/courses";
import type { Vec3 } from "../data/shapes";

/** Below this speed a kart counts as stopped, in metres a second. */
const STOPPED = 1;
/** How long a kart stands still before the board opens, in seconds. */
const SETTLE = 0.3;
/** The kind of a Pull Up card that is a race-start area. */
export const START_AREA = 6;

const P = pw.component("pull_up");
const pName = P.text("name");
const pKind = P.property("kind");
const pCourse = P.text("course");
const pRadius = P.property("radius");
const position = pw.vec3("transform", "position");
// This tick's places, for the seats below.
type PullUp = { name: string; kind: number; radius: number; course: number; at: Vec3 };
const places: PullUp[] = [];
/** Start areas already reported for naming a course there isn't (data/courses.ts). */
const unknown = new Set<string>();

pw.registerSystem("pull-up places", { includeComponents: ["pull_up"] }, ({ objects }) => {
  places.length = 0;
  for (const o of objects) {
    const id = o.get(pCourse) ?? "";
    const name = o.get(pName) ?? "";
    if (o.get(pKind) === START_AREA && courseNumber(id) === 0 && !unknown.has(name)) {
      unknown.add(name);
      console.error(`The race-start area "${name}" is for the course "${id}", which data/courses.ts doesn't have.`);
    }
    places.push({ name, kind: o.get(pKind), radius: o.get(pRadius), course: courseNumber(id), at: o.get(position) });
  }
});

const S = pw.component("seat");
const f = Object.fromEntries(["placeNear", "placeOpen", "placeKind", "placeStill", "placeDone", "placeCourse", "placeMedal", "placeBest", "raceCourse", "menuOpen", "devOpen", "gateDone"].map((n) => [n, S.property(n)]));
const placeName = S.text("placeName");
const player = pw.field("controls", "player");
const speed = pw.field("kart", "speed");

pw.registerSystem("pull-ups", { includeComponents: ["seat", "controls"], events: ["pullup"] }, ({ objects, events }) => {
  const dt = objects.dt;
  for (const seat of objects) {
    const n = seat.get(player);
    const here = seats.get(n)?.here ?? false;
    const kart = here && race.phase === ROAM ? drivenKart(seat) : null;
    if (kart === null || !kart.exists || !kart.active || seat.get(f.raceCourse) > 0) {
      for (const k of ["placeNear", "placeOpen", "placeStill", "placeDone"]) put(seat, f[k], 0);
      continue;
    }
    // The nearest place whose radius the kart is inside.
    const at = kart.get(position);
    let near: PullUp | null = null;
    let best = Infinity;
    for (const p of places) {
      const d = Math.hypot(at[0] - p.at[0], at[2] - p.at[2]);
      if (d <= p.radius && d < best) {
        near = p;
        best = d;
      }
    }
    if (near === null) {
      for (const k of ["placeNear", "placeOpen", "placeStill", "placeDone"]) put(seat, f[k], 0);
      continue;
    }
    if ((seat.get(placeName) ?? "") !== near.name) seat.set(placeName, near.name);
    put(seat, f.placeKind, near.kind);
    put(seat, f.placeNear, 1);
    put(seat, f.placeCourse, near.course);
    if (near.course > 0) {
      const { medal, best } = recordOn(n, courseAt(near.course));
      seat.set(f.placeMedal, medal);
      seat.set(f.placeBest, best);
    }

    for (const e of events) if (e.seat === n && e.what === "leave") {
      seat.set(f.placeOpen, 0);
      seat.set(f.placeDone, 1);
    }
    // Stood still for a moment, with no other menu or the front gate card up: the board opens.
    const busy = seat.get(f.menuOpen) === 1 || seat.get(f.devOpen) === 1 || seat.get(f.gateDone) !== 1;
    const still = Math.abs(kart.get(speed)) < STOPPED ? seat.get(f.placeStill) + dt : 0;
    put(seat, f.placeStill, still);
    if (seat.get(f.placeOpen) === 0 && seat.get(f.placeDone) === 0 && !busy && still >= SETTLE) seat.set(f.placeOpen, 1);
    if (seat.get(f.placeOpen) === 1) dev.holding.add(n);
  }
});
