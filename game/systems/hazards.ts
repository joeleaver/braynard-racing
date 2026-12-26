// The hazards along a course while it is raced (Design, "Track hazards"): the cows that cross for milking are put up as
// the grid gathers and gone with the race, and the hay hoist, which always stands there, works. Both go by one clock on
// the road_race card, back to nothing when a race is begun again. A cow shoves a kart that touches it aside and slows
// it; a bale spins it out, as any hit does (systems/being_hit.ts). Then both get out of the way, so that neither is
// ever between a kart and the camera behind it: the cow leaps clear, on its own side of the kart, and the bale springs
// back up. They do that for a kart that is safe too, which they do nothing else to. Mud is only ground: nothing here
// looks after it.
//
// Runs in `act`, after the race's stage and where its karts are is known (systems/items_field.ts), before the rivals
// look for a way past and before systems/items.ts carries out the hits.
import { COWS, HOIST } from "../data/hazards";
import { courseAt } from "../data/courses";
import { lineOfCourse } from "./race_line";
import { groundUnder } from "./course_dressing";
import { baleAt, baleDoes, encounter, fileAt, leapFrom, shoved, springing } from "./hazard_rules";
import { placeAt } from "./hazard_places";
import { RACE, field, isKart } from "./items_field";
import { hitKart } from "./being_hit";
import { axesOf } from "./axes";
import type { LiveHazard } from "./hazard_rules";
import type { CourseLine } from "../data/shapes";

/** The hazards of the course being raced, for the rivals: its list, and the clock they go by. Made afresh every tick. */
export const hazards = { list: [] as LiveHazard[], clock: 0 };

/**
 * This tick's: the course's line; the karts a cow has touched, by their place in field.karts (the way across the road,
 * and which side of the cow they are shoved to, below 0 the left); and how many cows there are.
 */
let line: CourseLine | null = null;
const touched = new Map<number, { across: readonly number[]; past: number }>();
let cows = 0;

const clockOf = pw.field("road_race", "hazardClock");
const cowsOf = pw.field("road_race", "cows");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
const theCows = () => hazards.list.find((h) => h.kind === "cows");

pw.registerSystem("hazards", { includeComponents: ["road_race"] }, ({ objects }) => {
  line = field.course > 0 ? lineOfCourse(field.course) : null;
  // How each cow has leapt is added below, for the rivals.
  hazards.list = line === null ? [] : (courseAt(field.course).hazards ?? []).map((h) => (h.kind === "cows" ? { ...h, leapt: [] } : h));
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

/** How much a cow bobs as it walks, in metres, and rolls from side to side, in radians. */
const BOB = 0.04;
const WADDLE = 0.06;
const cow: Record<string, PwField> = Object.fromEntries(["number", "leaptAt", "leaptFrom", "leaptTo"].map((n) => [n, pw.field("crossing_cow", n)]));
const look = pw.object("crossing_cow", "look");
/** A kart whose middle is further than this from a cow's, either way along the ground, can't be touching it, in metres: more than half of each, corner to corner. */
const TOUCHING = COWS.long + COWS.wide + 1.5;

pw.registerSystem("hazards: cows", { includeComponents: ["crossing_cow"] }, ({ objects, physics }) => {
  const all = [...objects];
  cows = all.length;
  const h = theCows(), way = line;
  if (h === undefined || way === null) {
    for (const o of all) o.despawn();
    return;
  }
  const numbers = all.map((o) => o.get(cow.number));
  // How all have leapt first: where one is depends on the one in front.
  all.forEach((o, i) => {
    for (let n = 1; numbers[i] === 0; n++) if (!numbers.includes(n)) o.set(cow.number, (numbers[i] = n));
    // A leap from before the race was begun again is over.
    if (o.get(cow.leaptAt) > hazards.clock) o.set(cow.leaptAt, 0);
    h.leapt[numbers[i] - 1] = { at: o.get(cow.leaptAt), from: o.get(cow.leaptFrom), to: o.get(cow.leaptTo) };
  });
  // A leap of this tick moves nobody before the next.
  const file = fileAt(hazards.clock, h.leapt);
  all.forEach((o, i) => {
    const n = numbers[i] - 1;
    const { lane, up, out } = file[n];
    const seen = o.get(look);
    // Indoors and put away: nobody sees it or meets it until it comes out.
    if (!out && seen !== null && seen.exists && !seen.active) return;
    const { at: [x, y, z], across, heading } = placeAt(way, h.d, lane);
    const ground = groundUnder([x, y + 3, z], (from) => physics.ray(from, [0, -1, 0], from[1] - y + 4), isKart) ?? y;
    o.set(position, [x, ground, z]);
    // It walks to the left of the way the race goes.
    o.set(rotation, pw.axisAngle([0, 1, 0], heading + Math.PI / 2));
    if (out && up === 0) {
      const box = { at: [x, ground, z], across, half: [COWS.long, COWS.wide], high: COWS.high };
      field.karts.forEach((kart, k) => {
        if (Math.abs(kart.at[0] - x) > TOUCHING || Math.abs(kart.at[2] - z) > TOUCHING) return;
        const met = encounter(box, kart);
        if (met === "clear") return;
        const past = (kart.at[0] - x) * across[0] + (kart.at[2] - z) * across[1];
        // It leaps from the first kart that touches it, which is shoved the other way.
        const leapt = h.leapt[n].at !== hazards.clock ? leapFrom(n, hazards.clock, h.leapt, past) : null;
        if (met === "hits" && !touched.has(k)) touched.set(k, { across, past: leapt !== null ? -leapt.went : past });
        if (leapt === null) return;
        h.leapt[n] = leapt;
        o.set(cow.leaptAt, leapt.at);
        o.set(cow.leaptFrom, leapt.from);
        o.set(cow.leaptTo, leapt.to);
      });
    }
    if (seen === null || !seen.exists) return;
    if (seen.active !== out) seen.active = out;
    if (!out) return;
    const step = Math.sin(hazards.clock * 5 + i);
    seen.set(position, [0, BOB * Math.abs(step) + up, 0]);
    // It waddles, from the feet: its legs don't move.
    seen.set(rotation, pw.axisAngle([0, 0, 1], WADDLE * step));
  });
});

/** This many cows are put up in a tick at most, so a grid gathers without a hitch. */
const AT_ONCE = 1;
pw.registerSystem("hazards up", { includeComponents: ["road_race"] }, ({ objects }) => {
  const h = theCows();
  for (const o of objects) if (o.get(cowsOf) !== cows) o.set(cowsOf, cows);
  if (h === undefined || line === null || cows >= COWS.count || [...objects].length === 0) return;
  // In the shed they come from; the next tick each is told its number and stands in its place.
  const { at: [x, y, z], heading } = placeAt(line, h.d, COWS.shed);
  for (let i = 0; i < Math.min(AT_ONCE, COWS.count - cows); i++) pw.spawn(pw.blueprint("Crossing cow"), { position: { x, y, z }, rotation: pw.axisAngle([0, 1, 0], heading + Math.PI / 2) });
});

const bales = ([[-1, "left"], [1, "right"]] satisfies [number, string][]).map(([side, name]) => ({ side, struck: pw.field("hay_hoist", `${name}Struck`), link: pw.object("hay_hoist", name), rope: pw.object("hay_hoist", `${name}Rope`) }));
const scale = pw.vec3("transform", "scale");
const working = pw.field("hay_hoist", "working");
/** A frame this near where a course says one is, in metres, is that course's. */
const NEAR = 5;

pw.registerSystem("hazards: hoists", { includeComponents: ["hay_hoist"] }, ({ objects }) => {
  for (const o of objects) {
    const [x, y, z] = o.get(position);
    const on = field.stage >= RACE && hazards.list.some((h) => {
      if (h.kind !== "hoist" || line === null) return false;
      const at = line.at(h.d);
      return Math.hypot(at[0] - x, at[2] - z) < NEAR;
    });
    // At rest nothing is touched, so a county full of players pays nothing for it.
    if (!on && o.get(working) === 0) continue;
    if (o.get(working) !== (on ? 1 : 0)) o.set(working, on ? 1 : 0);
    const { right } = axesOf(o.get(rotation));
    for (const { side, struck, link, rope } of bales) {
      // One from before the race was begun again is over.
      if (o.get(struck) > (on ? hazards.clock : 0)) o.set(struck, 0);
      const { up, swing } = on ? baleAt(side, hazards.clock, o.get(struck)) : { up: HOIST.top, swing: 0 };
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
        if (on && does.lands && !springing(side, hazards.clock, o.get(struck))) bale.play(pw.sound("Hazard: bale lands"));
      }
      // On its way back up it touches nobody.
      if (!on || up >= HOIST.clears || springing(side, hazards.clock, o.get(struck))) continue;
      const box = { at: [x + right[0] * side * HOIST.aside, y + up, z + right[2] * side * HOIST.aside], across: [right[0], right[2]], half: [HOIST.half, HOIST.half], high: HOIST.high };
      // From above, not from behind: what a kart trails is no help.
      field.karts.forEach((kart, k) => {
        const met = encounter(box, kart);
        if (met === "clear") return;
        if (met === "hits") hitKart(k, kart.at);
        if (o.get(struck) !== hazards.clock) {
          o.set(struck, hazards.clock);
          if (bale !== null && bale.exists) bale.play(pw.sound("Hazard: bale lands"));
        }
      });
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
