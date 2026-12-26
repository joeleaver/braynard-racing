// The items that find their own way along a course: a tomato after the kart ahead of whoever threw it, a mud pie
// over everyone on the way, a hornet nest after the leader. They follow the course's line (systems/race_line.ts), so
// a corner doesn't stop them; each says in the loose item's card how far along it is, how far to the right, and whom
// it is after. systems/loose_items.ts moves each one once a tick and settles what it touches.
import type { CourseLine } from "../data/shapes";
import { NEST, PIE, RULES, TOMATO } from "../data/items";
import { courseAt } from "../data/courses";
import { field, isKart } from "./items_field";
import { lineOfCourse } from "./race_line";
import { flightTo, gapBetween, inFront, justAhead, movedOver, passesOver } from "./chase_rules";

const L = pw.component("loose_item");
const l: Record<string, PwField> = Object.fromEntries(["age", "by", "way", "d", "lane", "chases", "over"].map((n) => [n, L.property(n)]));
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

const SPEED: Record<number, number> = { [TOMATO]: RULES.tomatoSpeed, [PIE]: RULES.pieSpeed, [NEST]: RULES.nestSpeed };
/** How high over the road each flies, in metres: a tomato and a nest into the karts, a pie over them. */
const RUNS: Record<number, number> = { [TOMATO]: 0.45, [PIE]: 1.8, [NEST]: 0.9 };
/** Whether item `kind` flies along the course. */
export const fliesCourse = (kind: number) => SPEED[kind] !== undefined;

/** It moves over to the lane of the kart it is after from this far off, and a nest this fast (m, m/s). */
const LINES_UP = 45;
const NEST_TURN = 12;
/** A tomato stays on the road or this near its edge, in metres. */
const VERGE = 1;
/** A nest this near the leader along the course has come to them: further than the two can pass in a tick. */
const ARRIVED = 2;
/** How high over the leader it hangs, in metres, and how fast it closes up to there (the share of the way in a second). */
const HANGS = 2;
const CLOSES = 10;

const numbered = (n: number) => (n > 0 ? field.karts.findIndex((k) => k.on && k.number === n) : -1);

/** Something of kind `kind` arrives at kart `index` in `seconds`: the soonest of several is the one it is warned of. */
function chase(index: number, kind: number, seconds: number) {
  const now = field.chasers.get(index);
  if (now === undefined || seconds < now.in) field.chasers.set(index, { kind, in: seconds });
}

/** Sets it off from where it was let go of: along the course one way or the other, by the way it faces. */
function setOff(o: PwObject, kind: number, line: CourseLine) {
  const by = o.get(l.by);
  const owner = by > 0 ? field.karts.find((k) => k.number === by) : undefined;
  const near = line.closest(o.get(position), owner === undefined ? null : owner.d);
  const nose = pw.rotateVector([0, 0, -1], o.get(rotation));
  const [hx, hz] = line.headingAt(near.d);
  const way = nose[0] * hx + nose[2] * hz < 0 && kind !== NEST ? -1 : 1;
  o.set(l.way, way);
  o.set(l.d, near.d);
  o.set(l.lane, near.offset);
  o.set(l.chases, kind === TOMATO && way > 0 && owner !== undefined ? justAhead(field.karts, owner) : 0);
  return { way, d: near.d, lane: near.offset };
}

/** What `flyCourse` gives. */
export type Flight = { strikes: number; over: boolean };

/** A nest that has come to the leader: over them while they move, then down on them. Gives what flyCourse does. */
function hang(o: PwObject, dt: number): Flight | null {
  const index = numbered(o.get(l.chases));
  // Whoever it hung over has finished, or gone.
  if (index < 0) return null;
  const kart = field.karts[index];
  const was = o.get(l.over), over = was + dt;
  if (over >= RULES.nestHovers + RULES.nestSwarms) return null;
  o.set(l.over, over);
  const high = over < RULES.nestHovers ? HANGS : HANGS / 2;
  const at = o.get(position), close = Math.min(1, CLOSES * dt);
  o.set(position, [0, 1, 2].map((c) => {
    const carried = at[c] + kart.velocity[c] * dt;
    return carried + (kart.at[c] + (c === 1 ? high : 0) - carried) * close;
  }));
  if (over < RULES.nestHovers) chase(index, NEST, RULES.nestHovers - over);
  return { strikes: was < RULES.nestHovers && over >= RULES.nestHovers ? index : -1, over: true };
}

/**
 * Moves a tomato, a pie or a nest on by a tick. Gives null once it is done for, or { strikes (the kart, by its place
 * in field.karts, that a nest comes down on this tick; -1 for none), over (a nest is over its kart: it touches nobody else) }.
 */
export function flyCourse(o: PwObject, kind: number, dt: number, physics: PwPhysics): Flight | null {
  const line = field.course > 0 ? lineOfCourse(field.course) : null;
  if (line === null || courseAt(field.course) === undefined) return null;
  if (o.get(l.over) > 0) return hang(o, dt);
  let { way, d, lane } = o.get(l.way) === 0 ? setOff(o, kind, line) : { way: o.get(l.way), d: o.get(l.d), lane: o.get(l.lane) };

  // Whom it is after: a nest whoever leads by now, a tomato the kart it was thrown at, for as long as that races.
  if (kind === NEST) o.set(l.chases, inFront(field.karts, o.get(l.by)));
  const index = numbered(o.get(l.chases));
  const speed = SPEED[kind];
  // A nest with nobody to go for flies on the way the race goes, though it had turned back for somebody.
  if (kind === NEST && index < 0 && way < 0) {
    way = 1;
    o.set(l.way, way);
  }
  if (index >= 0) {
    const kart = field.karts[index];
    const there = line.closest(kart.at, kart.d);
    const gap = kind === NEST ? flightTo(d, there.d, line) : gapBetween(d, there.d, line);
    if (kind === NEST) {
      if (Math.abs(gap) <= ARRIVED) {
        o.set(l.over, dt);
        chase(index, NEST, RULES.nestHovers);
        return { strikes: -1, over: true };
      }
      // The leader can be behind it, when the one it was after has just finished.
      way = gap < 0 ? -1 : 1;
      o.set(l.way, way);
    }
    if (kind === TOMATO && gap < -ARRIVED) o.set(l.chases, 0); // Past them: it missed, and flies on.
    else {
      const [hx, hz] = line.headingAt(there.d);
      const closing = Math.max(3, speed - way * (kart.velocity[0] * hx + kart.velocity[2] * hz));
      chase(index, kind, Math.abs(gap) / closing + (kind === NEST ? RULES.nestHovers : 0));
      if (Math.abs(gap) < LINES_UP) lane = movedOver(lane, there.offset, (kind === NEST ? NEST_TURN : RULES.tomatoTurn) * dt);
    }
  }

  d += way * speed * dt;
  if (line.closed) d = ((d % line.length) + line.length) % line.length;
  else if (d <= 0 || d >= line.length) return null;
  const edge = line.halfAt(d) + VERGE;
  lane = Math.max(-edge, Math.min(edge, lane));
  const p = line.at(d);
  // The line's heading goes by steps of a metre: half way between two, it turns more smoothly.
  const [a, b] = [line.headingAt(d - 0.5), line.headingAt(d + 0.5)];
  const h = [a[0] + b[0], a[1] + b[1]], long = Math.hypot(h[0], h[1]) || 1;
  const [hx, hz] = [h[0] / long, h[1] / long];
  const x = p[0] - hz * lane, z = p[2] + hx * lane;
  const ground = physics.ray([x, p[1] + 2, z], [0, -1, 0], 6, { exclude: o });
  const y = ground !== null && !isKart(ground.object) ? ground.point[1] : p[1];
  o.set(position, [x, y + RUNS[kind], z]);
  o.set(rotation, pw.axisAngle([0, 1, 0], Math.atan2(-hx * way, -hz * way)));
  o.set(l.d, d);
  o.set(l.lane, lane);

  if (kind === PIE) field.karts.forEach((k, i) => {
    if (k.on && k.number !== o.get(l.by) && passesOver(gapBetween(d, k.d, line))) field.splatted.add(i);
  });
  return { strikes: -1, over: false };
}
