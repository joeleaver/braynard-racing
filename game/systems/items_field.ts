// The karts, the sacks and the loose items of a race as this tick's systems share them. Objects belong to the
// system they are handed to, so they pass plain values: here is where the karts are and how the race stands, the
// sacks (systems/feed_sacks.ts) and the loose items (systems/loose_items.ts) add what became of them, and
// systems/items.ts carries that out. All of it is made afresh every tick.
//
// Runs in `act`, before the rivals read the road and before the three of those.
import { courseAt, lapOf } from "../data/courses";
import { RULES } from "../data/items";
import { RACING } from "./state";
import { lineOfCourse } from "./race_line";
import { axesOf } from "./axes";
import type { Chaser, FieldKart, StandingSack } from "../data/shapes";

export const field = {
  /** The course being raced, counted from 1, and the race's stage (components/road_race.ts); 0 and 0 for no race. */
  course: 0,
  stage: 0,
  /** Seconds into that stage. */
  clock: 0,
  /**
   * Every kart, in the order its systems are handed them: { on (whether items count for it now), at, forward, right,
   * up, velocity, course, along (metres driven since the start), d (metres along the course's line), number (which
   * kart of the race it is, from 1; 0 out of one), place, human, racer, trails (the item trailing behind it, 0 for
   * none), safe (nothing hits it now), row (of sacks, that it took one from and is still at), honks (its Honk is
   * knocking things away), honked (since last tick), own (where the thing it let go of last tick is; or null) }.
   */
  karts: [] as FieldKart[],
  /**  The karts, by their place in `karts`, that drove through a sack this tick. */
  taken: new Set<number>(),
  /** The row each kart is at now, having taken a sack of it: 0 for none (systems/item_rules.ts, `sharedOut`). */
  rows: [] as number[],
  /**  The karts hit this tick, and those whose trailed item took the hit: systems/being_hit.ts puts them here. */
  hit: new Set<number>(),
  blocked: new Set<number>(),
  /** The karts a pie is passing over this tick. */
  splatted: new Set<number>(),
  /** What is after each kart that something is after, by the kart's place in `karts`: { kind, in (seconds until it arrives) }, the soonest of several. */
  chasers: new Map<number, Chaser>(),
  /** How many sacks there are, how many of them are taken, and how many loose items, for the race's card. */
  sacks: 0,
  empty: 0,
  loose: 0,
  /** The sacks there for the taking: { d (metres along the course's line), lane (metres right of it) }, for the rivals. */
  standing: [] as StandingSack[],
};

/** The stages of a race on the road_race card: gathering on its grid, then racing, then its results. */
export const GATHER = 1, RACE = 2;

/** What tells a kart from the ground and from a wall: every kart has a top speed, and a card that isn't there reads 0. */
const topSpeed = pw.field("kart", "topSpeed");
export const isKart = (o: PwObject | null) =>  o !== null && o.get(topSpeed) > 0;

const fieldsOf = (component: PwComponent, names: string[]): Record<string, PwField> => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const r = fieldsOf(pw.component("road_race"), ["course", "stage", "clock"]);
const k = fieldsOf(pw.component("kart"), ["course", "phase", "clock", "startDelay", "finished", "progress", "place", "human", "racer"]);
const safe = pw.field("kart_items", "safe");
const row = pw.field("kart_items", "row");
const number = pw.field("kart_items", "number");
const trailKind = pw.field("kart_items", "trailKind");
const honk = pw.field("kart_items", "honk");
const trail = pw.object("kart_items", "trail");
const letGo = pw.object("kart_items", "letGo");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

pw.registerSystem("items: race", { includeComponents: ["road_race"] }, ({ objects }) => {
  Object.assign(field, { course: 0, stage: 0, clock: 0, karts: [], sacks: 0, empty: 0, loose: 0, standing: [], rows: [] });
  for (const set of [field.taken, field.hit, field.blocked, field.splatted, field.chasers]) set.clear();
  for (const o of objects) {
    field.stage = o.get(r.stage);
    field.clock = o.get(r.clock);
    field.course = field.stage > 0 ? o.get(r.course) : 0;
  }
});

pw.registerSystem("items: karts", { includeComponents: ["kart", "kart_items", "rigid_body"] }, ({ objects }) => {
  // Each kart of a race has a number of its own for as long as it is in it, whoever else leaves.
  const all = [...objects];
  const courses = all.map((kart) => kart.get(k.course));
  const had = all.map((kart) => kart.get(number));
  const numbers = had.map((n, i) => (courses[i] > 0 ? n : 0));
  all.forEach((kart, i) => {
    for (let n = 1; courses[i] > 0 && numbers[i] === 0; n++) if (!numbers.includes(n)) numbers[i] = n;
    if (had[i] !== numbers[i]) kart.set(number, numbers[i]);
  });
  field.karts = all.map((kart, i) => {
    const n = courses[i];
    const line = n > 0 ? lineOfCourse(n) : null;
    const { forward, right, up } = axesOf(kart.get(rotation));
    const honking = kart.get(honk);
    const held = kart.get(trail);
    const own = kart.get(letGo);
    const along = line === null ? 0 : kart.get(k.progress) * lapOf(courseAt(n), line);
    const d = line === null ? 0 : courseAt(n).start + along;
    return {
      // Not while the grid gathers, for a race begun again: what was let go of then would land in the new one.
      on: kart.active && field.stage >= RACE && line !== null && kart.get(k.phase) === RACING && kart.get(k.clock) >= kart.get(k.startDelay) && kart.get(k.finished) === 0,
      at: kart.get(position), forward, right, up,
      velocity: kart.rigidBody.velocity,
      course: n, along, d: line !== null && line.closed ? ((d % line.length) + line.length) % line.length : d,
      number: numbers[i], place: kart.get(k.place), human: kart.get(k.human), racer: kart.get(k.racer),
      trails: held !== null && held.exists ? kart.get(trailKind) : 0,
      safe: kart.get(safe) > 0,
      row: kart.get(row),
      honks: honking > 0, honked: honking > RULES.honkLasts - 1 / 120,
      own: own !== null && own.exists ? own.get(position) : null,
    };
  });
});

