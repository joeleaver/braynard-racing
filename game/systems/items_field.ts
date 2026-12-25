// The karts, the sacks and the loose items of a race as this tick's systems share them. Objects belong to the
// system they are handed to, so they pass plain values: here is where the karts are and how the race stands, the
// sacks (systems/feed_sacks.ts) and the loose items (systems/loose_items.ts) add what became of them, and
// systems/items.ts carries that out. All of it is made afresh every tick.
//
// Runs in `act`, before the rivals read the road and before the three of those.
import { courseAt, lapOf } from "../data/courses";
import { RACING } from "./state";
import { lineOfCourse } from "./race_line";

export const field = {
  /** The course being raced, counted from 1, and the race's stage (components/road_race.ts); 0 and 0 for no race. */
  course: 0,
  stage: 0,
  /** Seconds into that stage. */
  clock: 0,
  /**
   * Every kart, in the order its systems are handed them: { on (whether items count for it now), at, forward, right,
   * up, velocity, course, along (metres driven since the start), place, human, trails (holds something behind it),
   * safe (nothing hits it now), row (of sacks, that it took one from and is still at), own (where the thing it let go
   * of last is, while that can't hit it yet; or null) }.
   */
  karts: [],
  /** The karts, by their place in `karts`, that drove through a sack this tick. */
  taken: new Set(),
  /** The row each kart is at now, having taken a sack of it: 0 for none (systems/item_rules.ts, `sharedOut`). */
  rows: [],
  /** The karts that have been apart from what they let go of last: from now on it hits them too. */
  apart: new Set(),
  /** The karts hit this tick, and those whose held item took the hit. */
  hit: new Set(),
  blocked: new Set(),
  /** How many sacks there are, how many of them are taken, and how many loose items, for the race's card. */
  sacks: 0,
  empty: 0,
  loose: 0,
  /** The sacks there for the taking: { d (metres along the course's line), lane (metres right of it) }, for the rivals. */
  standing: [],
};

/** The stages of a race on the road_race card: gathering on its grid, then racing, then its results. */
export const GATHER = 1, RACE = 2;

/** What tells a kart from the ground and from a wall: every kart has a top speed, and a card that isn't there reads 0. */
const topSpeed = pw.field("kart", "topSpeed");
export const isKart = (o) => o !== null && o.get(topSpeed) > 0;

const fieldsOf = (component, names) => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const r = fieldsOf(pw.component("road_race"), ["course", "stage", "clock"]);
const k = fieldsOf(pw.component("kart"), ["course", "phase", "clock", "startDelay", "finished", "progress", "place", "human"]);
const safe = pw.field("kart_items", "safe");
const row = pw.field("kart_items", "row");
const trail = pw.object("kart_items", "trail");
const letGo = pw.object("kart_items", "letGo");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

pw.registerSystem("items: race", { includeComponents: ["road_race"] }, ({ objects }) => {
  Object.assign(field, { course: 0, stage: 0, clock: 0, karts: [], sacks: 0, empty: 0, loose: 0, standing: [], rows: [] });
  for (const set of [field.taken, field.apart, field.hit, field.blocked]) set.clear();
  for (const o of objects) {
    field.stage = o.get(r.stage);
    field.clock = o.get(r.clock);
    field.course = field.stage > 0 ? o.get(r.course) : 0;
  }
});

pw.registerSystem("items: karts", { includeComponents: ["kart", "kart_items", "rigid_body"] }, ({ objects }) => {
  field.karts = [...objects].map((kart) => {
    const n = kart.get(k.course);
    const line = n > 0 ? lineOfCourse(n) : null;
    const q = kart.get(rotation);
    const held = kart.get(trail);
    const own = kart.get(letGo);
    return {
      // Not while the grid gathers, for a race begun again: what was let go of then would land in the new one.
      on: kart.active && field.stage >= RACE && line !== null && kart.get(k.phase) === RACING && kart.get(k.clock) >= kart.get(k.startDelay) && kart.get(k.finished) === 0,
      at: kart.get(position), forward: pw.rotateVector([0, 0, -1], q), right: pw.rotateVector([1, 0, 0], q), up: pw.rotateVector([0, 1, 0], q),
      velocity: kart.rigidBody.velocity,
      course: n, along: line === null ? 0 : kart.get(k.progress) * lapOf(courseAt(n), line),
      place: kart.get(k.place), human: kart.get(k.human),
      trails: held !== null && held.exists,
      safe: kart.get(safe) > 0,
      row: kart.get(row),
      own: own !== null && own.exists ? own.get(position) : null,
    };
  });
});

