// The hazards along a course while it is raced (Design, "Track hazards"): the cows that cross for milking are put up as
// the grid gathers and gone with the race, and the hay hoist, which always stands there, works. Both go by one clock on
// the road_race card, back to nothing when a race is begun again. A cow shoves a kart that touches it aside and slows
// it; a bale spins it out, as any hit does (systems/being_hit.ts). Mud is only ground: nothing here looks after it.
//
// Runs in `act`, after the race's stage and where its karts are is known (systems/items_field.ts), before the rivals
// look for a way past and before systems/items.ts carries out the hits.
import { COWS, HOIST } from "../data/hazards";
import { courseAt } from "../data/courses";
import { lineOfCourse } from "./race_line";
import { groundUnder } from "./course_dressing";
import { baleAt, baleDoes, cowAt, meets, shoved } from "./hazard_rules";
import { placeAt } from "./hazard_places";
import { RACE, field, isKart } from "./items_field";
import { hitKart } from "./being_hit";

/** The hazards of the course being raced, for the rivals: its list, and the clock they go by. Made afresh every tick. */
export const hazards = { list: [], clock: 0 };

/** This tick's: the course's line, the karts a cow has touched (by their place in field.karts: the way across the road, and how far right of the cow they are), and how many cows there are. */
let line = null;
const touched = new Map();
let cows = 0;

const clockOf = pw.field("road_race", "hazardClock");
const cowsOf = pw.field("road_race", "cows");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
const theCows = () => hazards.list.find((h) => h.kind === "cows");

pw.registerSystem("hazards", { includeComponents: ["road_race"] }, ({ objects }) => {
  line = field.course > 0 ? lineOfCourse(field.course) : null;
  hazards.list = line === null ? [] : courseAt(field.course).hazards ?? [];
  hazards.clock = 0;
  touched.clear();
  for (const o of objects) {
    const was = o.get(clockOf);
    // Through the results they go on from where they were.
    const now = line === null || field.stage < RACE ? 0 : field.stage === RACE ? field.clock : was + objects.dt;
    if (now !== was) o.set(clockOf, now);
    hazards.clock = now;
  }
});

/** Seconds a touched cow jumps for, and how high, in metres: up at once, so that it is over the kart as it goes by beneath; and how much one bobs as it walks, and rolls from side to side, in radians. */
const STARTLED = 0.6;
const JUMP = 1.1;
const BOB = 0.04;
const WADDLE = 0.06;
const cow = Object.fromEntries(["number", "startled"].map((n) => [n, pw.field("crossing_cow", n)]));
const look = pw.object("crossing_cow", "look");

pw.registerSystem("hazards: cows", { includeComponents: ["crossing_cow"] }, ({ objects, physics }) => {
  const all = [...objects];
  cows = all.length;
  const h = theCows();
  if (h === undefined) {
    for (const o of all) o.despawn();
    return;
  }
  const numbers = all.map((o) => o.get(cow.number));
  all.forEach((o, i) => {
    for (let n = 1; numbers[i] === 0; n++) if (!numbers.includes(n)) o.set(cow.number, (numbers[i] = n));
    const { lane, out } = cowAt(numbers[i] - 1, hazards.clock);
    const { at: [x, y, z], across, heading } = placeAt(line, h.d, lane);
    const ground = groundUnder([x, y + 3, z], (from) => physics.ray(from, [0, -1, 0], from[1] - y + 4), isKart) ?? y;
    const startled = Math.max(0, o.get(cow.startled) - objects.dt);
    o.set(position, [x, ground, z]);
    // It walks to the left of the way the race goes.
    o.set(rotation, pw.axisAngle([0, 1, 0], heading + Math.PI / 2));
    let left = startled;
    if (out) {
      const box = { at: [x, ground, z], across, half: [COWS.long, COWS.wide], high: COWS.high };
      field.karts.forEach((kart, k) => {
        if (!kart.on || kart.safe || touched.has(k) || !meets(box, kart)) return;
        touched.set(k, { across, past: (kart.at[0] - x) * across[0] + (kart.at[2] - z) * across[1] });
        if (left === 0) left = STARTLED;
      });
    }
    if (left !== o.get(cow.startled)) o.set(cow.startled, left);
    const seen = o.get(look);
    if (seen === null || !seen.exists) return;
    if (seen.active !== out) seen.active = out;
    if (!out) return;
    const step = Math.sin(hazards.clock * 5 + i);
    seen.set(position, [0, BOB * Math.abs(step) + JUMP * Math.sin((1 - left / STARTLED) ** 0.6 * Math.PI), 0]);
    // It waddles, from the feet: its legs don't move.
    seen.set(rotation, pw.axisAngle([0, 0, 1], WADDLE * step));
  });
});

/** This many cows are put up in a tick at most, so a grid gathers without a hitch. */
const AT_ONCE = 1;
pw.registerSystem("hazards up", { includeComponents: ["road_race"] }, ({ objects }) => {
  const h = theCows();
  for (const o of objects) if (o.get(cowsOf) !== cows) o.set(cowsOf, cows);
  if (h === undefined || cows >= COWS.count || [...objects].length === 0) return;
  // In the shed they come from; the next tick each is told its number and stands in its place.
  const { at: [x, y, z], heading } = placeAt(line, h.d, COWS.shed);
  for (let i = 0; i < Math.min(AT_ONCE, COWS.count - cows); i++) pw.spawn(pw.blueprint("Crossing cow"), { position: { x, y, z }, rotation: pw.axisAngle([0, 1, 0], heading + Math.PI / 2) });
});

const bales = [[-1, "left"], [1, "right"]].map(([side, name]) => ({ side, link: pw.object("hay_hoist", name), rope: pw.object("hay_hoist", `${name}Rope`) }));
const scale = pw.vec3("transform", "scale");
const working = pw.field("hay_hoist", "working");
/** A frame this near where a course says one is, in metres, is that course's. */
const NEAR = 5;

pw.registerSystem("hazards: hoists", { includeComponents: ["hay_hoist"] }, ({ objects }) => {
  for (const o of objects) {
    const [x, y, z] = o.get(position);
    const on = field.stage >= RACE && hazards.list.some((h) => {
      if (h.kind !== "hoist") return false;
      const at = line.at(h.d);
      return Math.hypot(at[0] - x, at[2] - z) < NEAR;
    });
    // At rest nothing is touched, so a county full of players pays nothing for it.
    if (!on && o.get(working) === 0) continue;
    if (o.get(working) !== (on ? 1 : 0)) o.set(working, on ? 1 : 0);
    const right = pw.rotateVector([1, 0, 0], o.get(rotation));
    for (const { side, link, rope } of bales) {
      const { up, swing } = on ? baleAt(side, hazards.clock) : { up: HOIST.top, swing: 0 };
      const bale = o.get(link);
      if (bale !== null && bale.exists) {
        bale.set(position, [side * HOIST.aside + swing, up, 0]);
        const cord = o.get(rope), long = HOIST.beam - up - HOIST.high;
        if (cord !== null && cord.exists) {
          cord.set(position, [side * HOIST.aside + swing / 2, HOIST.beam - long / 2, 0]);
          cord.set(scale, [HOIST.rope, long, HOIST.rope]);
        }
        const does = baleDoes(side, hazards.clock, objects.dt);
        if (on && does.creaks) bale.play(pw.sound("Hazard: hoist creaks"));
        if (on && does.lands) bale.play(pw.sound("Hazard: bale lands"));
      }
      if (!on || up >= HOIST.clears) continue;
      const box = { at: [x + right[0] * side * HOIST.aside, y + up, z + right[2] * side * HOIST.aside], across: [right[0], right[2]], half: [HOIST.half, HOIST.half], high: HOIST.high };
      // From above, not from behind: what a kart trails is no help.
      field.karts.forEach((kart, k) => { if (meets(box, kart)) hitKart(k, kart.at); });
    }
  }
});

const again = pw.field("kart", "shoved");
// The same karts in the same order as "items: karts" (systems/items_field.ts), so a kart's place in field.karts is its place here.
pw.registerSystem("hazards: shoves", { includeComponents: ["kart", "kart_items", "rigid_body"] }, ({ objects }) => {
  let index = -1;
  for (const kart of objects) {
    const touch = touched.get(++index);
    const was = kart.get(again);
    let left = Math.max(0, was - objects.dt);
    if (touch !== undefined && left === 0) {
      left = COWS.again;
      kart.rigidBody.velocity = shoved(kart.rigidBody.velocity, touch.across, touch.past);
      kart.play(pw.sound("Hazard: cow shoves"));
    }
    if (left !== was) kart.set(again, left);
  }
});
