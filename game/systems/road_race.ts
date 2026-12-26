// A race on the county's roads, from start to finish (Design, "From free roam to a race"). A player who has
// stopped in a course's race-start area says start: the rivals' karts are spawned on the grid, the player's
// is put on it, and once all have landed the countdown runs, with free roam still going on around them. When
// every player in it has finished, and the rest are in or have had long enough, the results show; then, or
// whenever a player gives it up, they roam on from where they are and the rivals go.
//
// The Race object's road_race card holds where it has got to. A kart is in the race when its card's `course`
// is set, a seat when its `raceCourse` is; those carry the race's phase, and everyone else keeps free roam's,
// so more players can join one later. The race itself is the track race's: systems/kart.ts, rivals.ts and
// laps.ts read the same cards. One course is raced at a time.
//
// Runs in `act`, after the start areas (systems/pull_ups.ts) and before the karts are sent anywhere
// (systems/dev_hold.ts). A finish is paid in `react`, after the laps are counted (systems/race_finish.ts).
import { race, dev, seats, host, RACING, RESULTS, ROAM } from "./state";
import { drivenKart } from "./players";
import { START_AREA } from "./pull_ups";
import { lineOfCourse, placeOn } from "./race_line";
import { regionAt } from "./regions";
import { courseAt, gridPlace, outOfTime } from "../data/courses";
import { kartOf } from "../data/karts";
import { keepSpot, recordOn } from "../data/save";
import { put } from "./put";
import type { Course, CourseLine, Vec3 } from "../data/shapes";

/** The stages on the road_race card. */
const NONE = 0, GATHER = 1, RACE = 2, RESULT = 3;
/** How long the grid sits still, the course's name up, before the countdown, in seconds. */
const SETTLE = 1.6;
/** Karts are put this far above the road, so their wheels settle onto it. */
const DROP = 0.12;
/** A race whose karts haven't all landed by now is called off, in seconds. */
const GIVE_UP = 3;
const RIVALS = 7;

const fieldsOf = (component: PwComponent, names: string[]): Record<string, PwField> => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const r = fieldsOf(pw.component("road_race"), ["course", "stage", "clock", "finishedFor", "wait", "limit", "longest", "resultsFor", "shared", "firstFinish"]);
const links = [...Array(RIVALS).keys()].map((i) => pw.object("road_race", `rival${i + 1}`));
const S = pw.component("seat");
const s = fieldsOf(S, ["raceCourse", "racePrize", "raceMedal", "raceBest", "raceNew", "raceBlocked", "phase", "racerShown", "placeOpen", "placeKind", "placeDone", "placeCourse", "menuOpen"]);
const K = pw.component("kart");
const ZEROES = ["progress", "raceTime", "lapStart", "lastLap", "bestLap", "lapsDone", "finished", "boost", "driftDir", "charge", "held", "airborne", "place", "penalty", "rolledFor",
  "steerAsk", "gasAsk", "brakeAsk", "driftAsk", "respawnAsk", "checks", "lost", "parked", "turn", "turnIn"];
const k = fieldsOf(K, [...ZEROES, "course", "laps", "lastT", "phase", "clock", "human"]);
const player = pw.field("controls", "player");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** What a seat reports: the course it races (0 for none), its racer, the course it is offered, and when it finished. */
type Player = { racing: number; racer: number; offered: number; finished: number };
type Order = { join?: number; slot?: number; on?: number; results?: boolean; leave?: boolean; again?: boolean };

/**
 * Objects belong to the system they are handed to, so the race works in steps each tick, passing plain
 * values: the seats report (`players`), the race decides (`orders`), and the seats and karts carry it out.
 */
const players = new Map<number, Player>();
/** What each seat and its kart are to do this tick: { join (a course), slot, on (its course), results, leave, again }. */
const orders = new Map<number, Order>();
/** The course whose spawned rivals are to be readied this tick, 0 for none. */
let ready = 0;
/** Whether a race is on this tick, so another can't start. */
let busy = false;
const order = (n: number, what: Order) => orders.set(n, { ...orders.get(n), ...what });

pw.registerSystem("road race seats", { includeComponents: ["seat", "controls"] }, ({ objects }) => {
  players.clear();
  orders.clear();
  ready = 0;
  busy = false;
  for (const rig of objects) {
    const n = rig.get(player);
    const kart = (seats.get(n)?.here ?? false) ? drivenKart(rig) : null;
    if (kart === null || !kart.active) continue;
    const offered = rig.get(s.placeOpen) === 1 && rig.get(s.placeKind) === START_AREA ? rig.get(s.placeCourse) : 0;
    players.set(n, { racing: rig.get(s.raceCourse), racer: rig.get(s.racerShown), offered, finished: kart.get(k.finished) });
  }
});

/** Where grid place `slot` is, and which way it faces. */
function standAt(line: CourseLine, course: Course, slot: number): { to: Vec3; heading: number } {
  const { d, side } = gridPlace(course, slot);
  const [x, y, z] = line.at(d);
  const [hx, hz] = line.headingAt(d);
  return { to: [x - hz * side, y, z + hx * side], heading: Math.atan2(-hx, -hz) };
}

/** A kart's card put back to the start of a race on course `n`, or, for 0, to free roam. */
function reset(kart: PwObject, n: number) {
  for (const name of ZEROES) kart.set(k[name], 0);
  kart.set(k.lastT, -1);
  kart.set(k.course, n);
  kart.set(k.laps, n > 0 ? courseAt(n).laps : 3);
  kart.set(k.phase, n > 0 ? RACING : ROAM);
  kart.set(k.clock, n > 0 ? -SETTLE : 0);
}

const rivalsOf = (o: PwObject) => links.map((l) => o.get(l)).filter((kart): kart is PwObject => kart !== null && kart.exists);
/** The seats in the race whose player is still here, with a kart. */
const racersIn = () => [...players].filter(([, p]) => p.racing > 0);
/** The grid places the rivals take, front first: all but the player's. */
const rivalSlots = (course: Course) => [...Array(course.field).keys()].map((i) => i + 1).filter((i) => i !== course.slot);

/** Spawn the rivals on the grid, shuffled: every racer but `racer`, the player's own, as many as the course has room for. */
function gather(o: PwObject, racer: number, n: number) {
  const course = courseAt(n), line = lineOfCourse(n);
  if (line === null) return;
  const others = [1, 2, 3, 4, 5, 6, 7, 8].filter((i) => i !== racer);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  rivalSlots(course).slice(0, RIVALS).forEach((slot, i) => {
    const { to: [x, y, z], heading } = standAt(line, course, slot);
    o.set(links[i], pw.spawn(pw.blueprint(kartOf(others[i]).blueprint), { position: { x, y: y + DROP, z }, rotation: pw.axisAngle([0, 1, 0], heading) }));
  });
  o.set(r.course, n);
  o.set(r.stage, GATHER);
  o.set(r.clock, 0);
}

/** Everyone to their places on the grid, and the countdown from the top. */
function lineUp(o: PwObject) {
  const n = o.get(r.course);
  const course = courseAt(n);
  // The rivals were spawned in theirs.
  ready = n;
  // The first player on the course's own place; any more behind the field.
  racersIn().forEach(([seat], i) => order(seat, { slot: i === 0 ? course.slot : course.field + i, on: n }));
  o.set(r.stage, RACE);
  for (const f of [r.clock, r.finishedFor, r.firstFinish]) o.set(f, 0);
}

/** The race is over: the rivals go, and whoever is left in it roams. */
function end(o: PwObject) {
  for (const [n] of racersIn()) order(n, { leave: true });
  for (const kart of rivalsOf(o)) kart.despawn();
  for (const l of links) o.set(l, null);
  o.set(r.stage, NONE);
  o.set(r.course, 0);
  for (const f of [r.clock, r.finishedFor, r.firstFinish]) o.set(f, 0);
}

pw.registerSystem("road race", { includeComponents: ["road_race"], events: ["race"] }, ({ objects, events }) => {
  if (race.phase !== ROAM) return;
  for (const o of objects) {
    // The race to gather once everything said this tick is heard: { seat, racer, course }. Spawned karts can't be
    // taken away until they land, a tick later, so a race started and left in one tick spawns none.
    let begin: { seat: number; racer: number; course: number } | null = null;
    for (const e of events) {
      const p = players.get(e.seat);
      if (p === undefined) continue;
      const stage = o.get(r.stage);
      if (e.what === "start" && p.racing === 0 && p.offered > 0 && stage === NONE && begin === null && lineOfCourse(p.offered) !== null) {
        p.racing = p.offered;
        order(e.seat, { join: p.offered, leave: false });
        begin = { seat: e.seat, racer: p.racer, course: p.offered };
      } else if (e.what === "leave" && p.racing > 0) {
        p.racing = 0;
        order(e.seat, { leave: true });
        if (begin?.seat === e.seat) begin = null;
      } else if (e.what === "again" && p.racing > 0 && stage >= RACE && racersIn().length === 1) {
        // Only alone: nobody else is taken back to the grid.
        order(e.seat, { again: true });
        begin = { seat: e.seat, racer: p.racer, course: p.racing };
      }
    }
    if (begin !== null) {
      for (const kart of rivalsOf(o)) kart.despawn();
      gather(o, begin.racer, begin.course);
    }

    const stage = o.get(r.stage);
    busy = stage !== NONE;
    if (stage === NONE) continue;
    const playing = racersIn();
    if (playing.length === 0) {
      end(o);
      busy = false;
      continue;
    }
    const clock = o.get(r.clock) + objects.dt;
    o.set(r.clock, clock);
    if (stage === GATHER) {
      if (rivalsOf(o).length === rivalSlots(courseAt(o.get(r.course))).length) lineUp(o);
      else if (clock > GIVE_UP) end(o);
    } else if (stage === RACE) {
      const finished = playing.filter(([, p]) => p.finished > 0).length;
      const rivals = rivalsOf(o).map((kart) => kart.get(k.finished) > 0);
      if ((finished > 0 || rivals.includes(true)) && o.get(r.firstFinish) === 0) o.set(r.firstFinish, clock);
      const first = o.get(r.firstFinish);
      const all = finished === playing.length;
      const since = all ? o.get(r.finishedFor) + objects.dt : 0;
      o.set(r.finishedFor, since);
      const over = outOfTime(clock, first, { limit: o.get(r.limit), longest: o.get(r.longest) });
      if ((since > 1.5 && !rivals.includes(false)) || since > o.get(r.wait) || over) {
        o.set(r.stage, RESULT);
        o.set(r.clock, 0);
        o.set(r.shared, 0);
        for (const [n] of playing) order(n, { results: true });
      }
    } else if (stage === RESULT) {
      // Alone in the county they stay up as long as you like: the time runs from when somebody else is there.
      const shared = players.size > playing.length ? o.get(r.shared) + objects.dt : 0;
      o.set(r.shared, shared);
      if (shared > o.get(r.resultsFor)) {
        end(o);
        busy = false;
      }
    }
  }
});

/** The race's own marks on a seat, as a race starts. */
function freshCard(n: number, rig: PwObject, course: Course) {
  rig.set(s.racePrize, -1);
  rig.set(s.raceMedal, 0);
  rig.set(s.raceNew, 0);
  rig.set(s.raceBest, recordOn(n, course).best);
}

pw.registerSystem("road race seats' orders", { includeComponents: ["seat", "controls"] }, ({ objects }) => {
  for (const rig of objects) {
    const n = rig.get(player);
    // At a start area, whether its race can start, and if not why (screens/pull_up.ts says it).
    const seat = players.get(n), offered = seat?.offered ?? 0;
    put(rig, s.raceBlocked, seat === undefined || offered === 0 || seat.racing > 0 ? 0 : busy ? 1 : lineOfCourse(offered) === null ? 2 : 0);
    const o = orders.get(n);
    if (o === undefined) continue;
    const kart = drivenKart(rig);
    if (kart === null) continue;
    if (o.leave) {
      rig.set(s.raceCourse, 0);
      rig.set(s.phase, ROAM);
      // Still beside the start area, its board waits until they have driven off.
      rig.set(s.placeDone, 1);
      rig.set(s.menuOpen, 0);
      continue;
    }
    if (o.join !== undefined && o.join > 0) {
      // Where they stopped is what their save keeps, until they are back in free roam.
      if (n === host()) {
        const at = kart.get(position);
        const nose = pw.rotateVector([0, 0, -1], kart.get(rotation));
        keepSpot(n, at, Math.atan2(-nose[0], -nose[2]), regionAt(at[0], at[2]));
      }
      rig.set(s.raceCourse, o.join);
      rig.set(s.placeOpen, 0);
      freshCard(n, rig, courseAt(o.join));
    }
    if (o.again) rig.set(s.menuOpen, 0);
    if (o.slot !== undefined && o.on !== undefined && o.slot > 0) freshCard(n, rig, courseAt(o.on));
  }
});

/** A kart back to free roam, from where it is; or, if that's off the road or on its side, from the road beside it. */
function release(n: number, kart: PwObject) {
  const near = kart.get(k.course) > 0 ? placeOn(kart) : null;
  const q = kart.get(rotation);
  const upright = 1 - 2 * (q[0] * q[0] + q[2] * q[2]);
  if (near !== null && (upright < 0.7 || near.off > near.line.halfAt(near.d) + 4)) {
    const last = kart.get(k.lastT);
    const d = last < 0 ? near.d : last * near.line.length;
    const [hx, hz] = near.line.headingAt(d);
    dev.sends.set(n, { to: near.line.at(d), heading: Math.atan2(-hx, -hz) });
  }
  reset(kart, 0);
}

pw.registerSystem("road race karts' orders", { includeComponents: ["kart", "controls"] }, ({ objects }) => {
  if (orders.size === 0 && ready === 0) return;
  const line = ready > 0 ? lineOfCourse(ready) : null;
  const spots = line !== null ? rivalSlots(courseAt(ready)).map((slot) => standAt(line, courseAt(ready), slot).to) : [];
  for (const kart of objects) {
    const n = kart.get(player);
    if (n === 0) {
      // A rival is a kart nobody drives standing in a rival's place.
      const at = kart.get(position);
      if (spots.some((p) => Math.hypot(p[0] - at[0], p[2] - at[2]) < 1)) reset(kart, ready);
      continue;
    }
    const o = orders.get(n);
    if (o === undefined || !kart.active) continue;
    if (o.leave) release(n, kart);
    else if (o.slot !== undefined && o.on !== undefined && o.slot > 0) {
      const course = lineOfCourse(o.on);
      reset(kart, o.on);
      if (course !== null) dev.sends.set(n, { ...standAt(course, courseAt(o.on), o.slot), lift: DROP });
    } else if (o.results) kart.set(k.phase, RESULTS);
  }
});
