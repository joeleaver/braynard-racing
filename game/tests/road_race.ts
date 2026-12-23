// A race on the county's roads (systems/road_race.ts), driven as a player would, in the scene that has
// one: pulling in at the start area, the grid, giving up, starting again, leaving the road, and that
// free roam comes back as it was; and, on the Barnyard Loop, what only a lapped race has. The line itself is
// tests/course_line.ts.
import { courseAt, courseNumber, gridPlace } from "../data/courses";
import { KARTS } from "./driver";

const RACING = 1, ROAM = 3;
const MINE = KARTS[0];

const kart = (game, field) => game.object(MINE).get("kart", field);
const race = (game, field) => game.object("Race").get("road_race", field);
const say = (game, what) => { game.say(1, "race", { what }); game.run(12); };
/** How many rivals are in the world: karts nobody drives, counted from the karts themselves (systems/race_finish.ts). */
const rivals = (game) => race(game, "karts");
/** How many of the race's closed roads, arrow boards and arches are standing, counted the same way. */
const pieces = (game) => race(game, "pieces");
const far = (game, [x, , z]) => { const p = game.object(MINE).position; return Math.hypot(p[0] - x, p[2] - z); };

/** Put the kart at one of the county's places, standing. */
function goTo(game, place) {
  game.say(1, "dev", { what: "goto", place });
  game.run(90);
}
/** Roaming in the county, at one of its places. */
function roam(game, place) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  // Off the front gate card, into the county.
  game.say(1, "menu", { what: "continue" });
  game.run(3);
  goTo(game, place);
}
const pullIn = (game) => roam(game, "The Milk Run start");
const LOOP = courseNumber("barnyard-loop");
const pullInAtLoop = (game) => roam(game, "The Barnyard Loop start");
/** A second player arrives in the county. */
function join(game) {
  game.hold(2, "drive", "stick", [0, 0]);
  game.run(5);
  game.say(2, "menu", { what: "continue" });
  game.run(60);
}

test("a race starts only from its start area, once stopped there", (game) => {
  roam(game, "Home Farm junction");
  say(game, "start");
  expect(race(game, "stage")).toBe(0);
  goTo(game, "The Milk Run start");
  say(game, "start");
  expect(race(game, "stage")).toBe(2);
  expect(rivals(game)).toBe(7);
  expect(kart(game, "course")).toBe(1);
  expect(kart(game, "phase")).toBe(RACING);
  // Started again while it is on: nothing more happens.
  const clock = race(game, "clock");
  say(game, "start");
  expect(race(game, "clock")).toBeGreaterThan(clock);
  expect(rivals(game)).toBe(7);
  // Everyone is held through the countdown, then the rivals go.
  const from = game.object(KARTS[1]).position;
  game.run(60);
  const still = game.object(KARTS[1]).position;
  expect(Math.hypot(still[0] - from[0], still[2] - from[2])).toBeLessThan(0.5);
  game.run(420);
  const gone = game.object(KARTS[1]).position;
  expect(Math.hypot(gone[0] - from[0], gone[2] - from[2])).toBeGreaterThan(15);
});

test("giving up leaves you roaming where you are, with the race cleared away", (game) => {
  pullIn(game);
  expect([rivals(game), pieces(game)]).toEqual([0, 0]);
  say(game, "start");
  game.run(400);
  // Up for the race: two turns' boards and the finish arch at the least.
  expect(pieces(game)).toBeGreaterThan(3);
  const at = game.object(MINE).position;
  say(game, "leave");
  expect(race(game, "stage")).toBe(0);
  expect(rivals(game)).toBe(0);
  expect(pieces(game)).toBe(0);
  expect(kart(game, "course")).toBe(0);
  expect(kart(game, "phase")).toBe(ROAM);
  expect(far(game, at)).toBeLessThan(2);
  // Giving up twice, or starting over a race that isn't on, does nothing.
  say(game, "leave");
  say(game, "again");
  expect(race(game, "stage")).toBe(0);
  // The kart drives, and the same race can be had again.
  game.hold(1, "drive", "stick", [0, 1]);
  game.run(120);
  game.hold(1, "drive", "stick", [0, 0]);
  expect(far(game, at)).toBeGreaterThan(5);
  goTo(game, "Home Farm junction");
  goTo(game, "The Milk Run start");
  say(game, "start");
  expect(race(game, "stage")).toBe(2);
  expect(rivals(game)).toBe(7);
});

test("starting over puts everyone back on the grid", (game) => {
  pullIn(game);
  say(game, "start");
  const grid = game.object(MINE).position;
  const standing = pieces(game);
  game.hold(1, "drive", "stick", [0, 1]);
  game.run(600);
  game.hold(1, "drive", "stick", [0, 0]);
  expect(far(game, grid)).toBeGreaterThan(20);
  for (let i = 0; i < 2; i++) {
    say(game, "again");
    expect(race(game, "stage")).toBe(2);
    expect(rivals(game)).toBe(7);
    expect(pieces(game)).toBe(standing);
    expect(far(game, grid)).toBeLessThan(1);
    expect(kart(game, "raceTime")).toBe(0);
    expect(kart(game, "progress")).toBeLessThan(0);
    expect(kart(game, "place")).toBeGreaterThan(0);
  }
});

/** From the grid of course `n`: off the road into the field, and put back where it was left, no further on. */
function leaveTheRoad(game, n) {
  say(game, "start");
  game.run(340);
  game.hold(1, "drive", "stick", [0, 1]);
  game.run(400);
  // Off to the right, out into the field.
  game.hold(1, "drive", "stick", [1, 0.6]);
  game.run(50);
  game.hold(1, "drive", "stick", [0, 1]);
  let at = game.object(MINE).position, progress = kart(game, "progress"), moved = 0;
  for (let i = 0; i < 400 && moved < 2; i++) {
    game.run(1);
    moved = far(game, at);
    if (moved < 2) [at, progress] = [game.object(MINE).position, kart(game, "progress")];
  }
  expect(moved).toBeGreaterThan(2);
  game.run(2);
  expect(kart(game, "speed")).toBeLessThan(1);
  expect(Math.abs(kart(game, "progress") - progress)).toBeLessThan(0.01);
  expect(kart(game, "lost")).toBe(0);
  expect(kart(game, "course")).toBe(n);
  expect(race(game, "stage")).toBe(2);
}

test("leaving the road puts you back where you left it, still racing", (game) => {
  pullIn(game);
  leaveTheRoad(game, 1);
});

test("leaving a loop's track puts you back where you left it, still racing", (game) => {
  pullInAtLoop(game);
  leaveTheRoad(game, LOOP);
});

test("the player starts in the course's place on the grid, facing down the road", (game) => {
  pullIn(game);
  say(game, "start");
  const course = courseAt(1);
  const long = course.finish - course.start;
  expect(Math.abs(kart(game, "progress") * long - (gridPlace(course, course.slot).d - course.start))).toBeLessThan(1);
  game.run(60);
  expect(kart(game, "place")).toBe(course.slot);
});

/**
 * Drive the race to its finish, following the way the leading rival went: its place is noted as it goes, and
 * aimed at from behind at the speed it had there. Ends on the very tick the finish is crossed, or sooner, on
 * the tick `enough` says so.
 */
function driveToFinish(game, enough = () => false) {
  const others = KARTS.filter((name) => name !== MINE);
  const trail = [];
  let on = 0;
  for (let t = 0; t < 18000; t++) {
    if (kart(game, "finished") > 0 || enough()) {
      game.hold(1, "drive", "stick", [0, 0]);
      return true;
    }
    if (t % 5 === 0) {
      const leader = others.map((name) => game.object(name)).sort((a, b) => a.get("kart", "place") - b.get("kart", "place"))[0];
      const [x, , z] = leader.position;
      const last = trail[trail.length - 1];
      if (last === undefined || Math.hypot(x - last.x, z - last.z) > 1.5) trail.push({ x, z, speed: leader.get("kart", "speed") });
      const me = game.object(MINE);
      const [px, , pz] = me.position;
      const away = (p) => Math.hypot(p.x - px, p.z - pz);
      while (on + 1 < trail.length && away(trail[on + 1]) <= away(trail[on])) on++;
      const speed = me.get("kart", "speed");
      let ahead = on;
      while (ahead + 1 < trail.length && away(trail[ahead]) < 5 + speed * 0.4) ahead++;
      const aim = trail[ahead];
      const [qx, qy, qz, qw] = me.rotation;
      const have = Math.atan2(-2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
      const turn = Math.atan2(aim.x - px, -(aim.z - pz)) - have;
      const wrong = Math.atan2(Math.sin(turn), Math.cos(turn));
      const gas = away(aim) < 4 ? 0 : speed < aim.speed + 1 ? 1 : speed > aim.speed + 3 ? -1 : 0;
      game.hold(1, "drive", "stick", [Math.max(-1, Math.min(1, wrong * 2.5)), gas]);
    }
    game.run(1);
  }
  return false;
}

test("a finish is paid once and its time kept, the results show, and the race can be had again or driven away from", (game) => {
  pullIn(game);
  say(game, "start");
  expect(driveToFinish(game)).toBe(true);
  const place = kart(game, "place");
  const time = Math.round(kart(game, "finished") * 1000) / 1000;
  const prize = courseAt(1).prize[place - 1];
  expect(prize).toBeGreaterThan(0);
  expect(race(game, "paid")).toBe(prize);
  expect(race(game, "record")).toBeCloseTo(time, 4);
  expect(kart(game, "checks")).toBe(courseAt(1).checkpoints.length);
  // The results, once the rest are in or have had their wait; still paid only once.
  for (let i = 0; i < 40 && race(game, "stage") !== 3; i++) game.run(30);
  expect(race(game, "stage")).toBe(3);
  expect(kart(game, "phase")).toBe(2);
  game.run(300);
  expect(race(game, "paid")).toBe(prize);
  // Again, from the results: a whole new race, with nothing won in it yet.
  say(game, "again");
  expect(race(game, "stage")).toBe(2);
  expect([rivals(game), race(game, "paid"), kart(game, "finished"), kart(game, "phase")]).toEqual([7, 0, 0, RACING]);
  expect(kart(game, "place")).toBeGreaterThan(0);
  say(game, "leave");
  expect([race(game, "stage"), rivals(game), pieces(game), kart(game, "phase")]).toEqual([0, 0, 0, ROAM]);
  game.hold(1, "drive", "stick", [0, 1]);
  const at = game.object(MINE).position;
  game.run(120);
  expect(far(game, at)).toBeGreaterThan(5);
});

test("a loop is raced its laps round, each counted once, and its finish is paid once", (game) => {
  pullInAtLoop(game);
  say(game, "start");
  const course = courseAt(LOOP);
  expect([course.closed, kart(game, "course"), kart(game, "laps"), rivals(game)]).toEqual([true, LOOP, 3, 7]);
  // On the grid it is just short of the line, not nearly a lap round.
  expect(kart(game, "progress")).toBeLessThan(0);
  expect(kart(game, "progress")).toBeGreaterThan(-0.05);
  // The tick each lap is done, and how far round that was.
  const done = [];
  expect(driveToFinish(game, () => {
    if (kart(game, "lapsDone") > done.length) done.push(kart(game, "progress"));
    return false;
  })).toBe(true);
  expect(done.length).toBe(2);
  done.forEach((at, i) => expect(Math.abs(at - (i + 1))).toBeLessThan(0.01));
  expect(kart(game, "lapsDone")).toBe(3);
  expect(Math.abs(kart(game, "progress") - 3)).toBeLessThan(0.01);
  const finished = kart(game, "finished");
  expect(kart(game, "bestLap")).toBeGreaterThan(30);
  expect(kart(game, "bestLap") * 3).toBeLessThan(finished + 0.1);
  const prize = course.prize[kart(game, "place") - 1];
  expect(race(game, "paid")).toBe(prize);
  expect(race(game, "record")).toBeCloseTo(Math.round(finished * 1000) / 1000, 4);
  expect(kart(game, "checks")).toBe(course.checkpoints.length);
  for (let i = 0; i < 40 && race(game, "stage") !== 3; i++) game.run(30);
  expect(race(game, "stage")).toBe(3);
  game.run(300);
  expect(race(game, "paid")).toBe(prize);
  expect(kart(game, "finished")).toBe(finished);
});

/** Reverse until `enough` says so, `most` ticks at the longest; true if it did. */
function reverse(game, enough, most) {
  game.hold(1, "drive", "stick", [0, -1]);
  for (let t = 0; t < most && !enough(); t += 5) game.run(5);
  return enough();
}

test("driving backwards round a loop earns nothing", (game) => {
  pullInAtLoop(game);
  say(game, "start");
  game.run(340);
  // Back past where the line's own metres begin: further behind, not nearly a lap ahead.
  const from = kart(game, "progress");
  expect(reverse(game, () => kart(game, "progress") < -0.06, 3000)).toBe(true);
  expect(kart(game, "progress")).toBeLessThan(from);
  expect([kart(game, "lapsDone"), kart(game, "lastLap"), kart(game, "finished"), race(game, "paid")]).toEqual([0, 0, 0, 0]);
});

test("back over a loop's line and across it again is not another lap", (game) => {
  pullInAtLoop(game);
  say(game, "start");
  expect(driveToFinish(game, () => kart(game, "lapsDone") === 1)).toBe(true);
  const lap = kart(game, "lastLap");
  expect(reverse(game, () => kart(game, "progress") < 0.995, 3000)).toBe(true);
  game.hold(1, "drive", "stick", [0, 1]);
  for (let t = 0; t < 1200 && kart(game, "progress") < 1.005; t += 5) game.run(5);
  expect(kart(game, "progress")).toBeGreaterThan(1.005);
  expect([kart(game, "lapsDone"), kart(game, "lastLap"), kart(game, "finished")]).toEqual([1, lap, 0]);
});

test("leaving on the very tick after the finish still pays and keeps the time", (game) => {
  pullIn(game);
  say(game, "start");
  expect(driveToFinish(game)).toBe(true);
  const time = Math.round(kart(game, "finished") * 1000) / 1000;
  const prize = courseAt(1).prize[kart(game, "place") - 1];
  game.say(1, "race", { what: "leave" });
  game.run(20);
  expect([race(game, "stage"), rivals(game), pieces(game), kart(game, "phase")]).toEqual([0, 0, 0, ROAM]);
  expect(race(game, "paid")).toBe(prize);
  expect(race(game, "record")).toBeCloseTo(time, 4);
});

test("a race started and given up in one tick leaves no rivals behind", (game) => {
  pullIn(game);
  game.say(1, "race", { what: "start" });
  game.say(1, "race", { what: "leave" });
  game.run(30);
  expect([race(game, "stage"), rivals(game), pieces(game), kart(game, "course")]).toEqual([0, 0, 0, 0]);
  // And from the grid, both ways out in one tick.
  goTo(game, "Home Farm junction");
  goTo(game, "The Milk Run start");
  say(game, "start");
  game.say(1, "race", { what: "again" });
  game.say(1, "race", { what: "leave" });
  game.run(30);
  expect([race(game, "stage"), rivals(game), pieces(game), kart(game, "course")]).toEqual([0, 0, 0, 0]);
});

test("the race ends for a player who never finishes, with nothing won", (game) => {
  pullIn(game);
  say(game, "start");
  // They never leave the grid. Nobody else is home for the first minute, so nothing ends yet.
  game.run(60 * 60);
  expect(race(game, "stage")).toBe(2);
  expect(race(game, "firstFinish")).toBe(0);
  for (let i = 0; i < 120 && race(game, "firstFinish") === 0; i++) game.run(60);
  const first = race(game, "firstFinish"), limit = race(game, "limit");
  expect(first).toBeGreaterThan(60);
  game.run(Math.floor((first + limit - race(game, "clock") - 2) * 60));
  expect(race(game, "stage")).toBe(2);
  game.run(240);
  expect(race(game, "stage")).toBe(3);
  expect([kart(game, "finished"), race(game, "paid"), race(game, "record")]).toEqual([0, 0, 0]);
  say(game, "leave");
  expect([race(game, "stage"), rivals(game), pieces(game)]).toEqual([0, 0, 0]);
});

// `hearing` counts the seats told they hear it (raceHeard), not how loud it plays: only a screen can read a
// player's volumes (its `volume`), and a test has no screen. A wrong bus name is said in the Console.
test("with somebody else in the county, only the racer hears the race song, and the other is told why they can't start", (game) => {
  pullIn(game);
  join(game);
  expect([race(game, "hearing"), race(game, "waiting")]).toEqual([0, 0]);
  say(game, "start");
  expect([race(game, "stage"), race(game, "hearing")]).toEqual([2, 1]);
  // They stop at the same start area, and ask: the race that is on goes on, and theirs waits.
  game.say(2, "dev", { what: "goto", place: "The Milk Run start" });
  game.run(120);
  expect(race(game, "waiting")).toBe(1);
  const clock = race(game, "clock");
  game.say(2, "race", { what: "start" });
  game.run(12);
  expect(race(game, "clock")).toBeGreaterThan(clock);
  expect([rivals(game), race(game, "hearing"), race(game, "waiting")]).toEqual([7, 1, 1]);
  // Once it is over they can.
  say(game, "leave");
  expect([race(game, "stage"), race(game, "hearing"), race(game, "waiting")]).toEqual([0, 0, 0]);
  game.say(2, "race", { what: "start" });
  game.run(12);
  expect([race(game, "stage"), rivals(game), race(game, "hearing")]).toEqual([2, 7, 1]);
});

test("results read alone stay up, and for a minute more once somebody else is in the county", (game) => {
  pullIn(game);
  // The ten minutes a race may last at the very most (data/courses.ts, outOfTime) are the card's.
  expect([race(game, "longest"), race(game, "limit")]).toEqual([600, 120]);
  say(game, "start");
  expect(driveToFinish(game)).toBe(true);
  for (let i = 0; i < 40 && race(game, "stage") !== 3; i++) game.run(30);
  game.run(70 * 60);
  expect([race(game, "stage"), race(game, "shared")]).toEqual([3, 0]);
  expect(race(game, "clock")).toBeGreaterThan(race(game, "resultsFor"));
  join(game);
  game.run(50 * 60);
  expect(race(game, "stage")).toBe(3);
  game.run(12 * 60);
  expect([race(game, "stage"), rivals(game), pieces(game), race(game, "hearing")]).toEqual([0, 0, 0, 0]);
});

test("a closed road's bales wait for a kart parked in its mouth", (game) => {
  pullIn(game);
  join(game);
  say(game, "start");
  const all = pieces(game);
  say(game, "leave");
  expect([all > 3, pieces(game)]).toEqual([true, 0]);
  // The second player as another racer, so their kart can be told from the first's until the rivals come out.
  game.say(2, "dev", { what: "unlock" });
  game.run(2);
  game.say(2, "menu", { what: "racer", n: 5 });
  game.run(30);
  game.say(2, "dev", { what: "goto", place: "Home Farm junction" });
  game.run(90);
  // Into the mouth of the road off the junction that the course closes.
  const [x, z] = [137.7, -73.5];
  let gap = 99;
  for (let t = 0; t < 1200 && gap > 1.2; t += 3) {
    const me = game.object(KARTS[4]);
    const [px, , pz] = me.position;
    const [qx, qy, qz, qw] = me.rotation;
    gap = Math.hypot(x - px, z - pz);
    const turn = Math.atan2(x - px, -(z - pz)) - Math.atan2(-2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
    const wrong = Math.atan2(Math.sin(turn), Math.cos(turn));
    const speed = me.get("kart", "speed");
    game.hold(2, "drive", "stick", [Math.max(-1, Math.min(1, wrong * 2.5)), speed < Math.min(5, gap) ? 0.6 : speed > Math.min(6, gap + 1) ? -1 : 0]);
    game.run(3);
  }
  expect(gap).toBeLessThan(1.3);
  for (let i = 0; i < 60 && Math.abs(game.object(KARTS[4]).get("kart", "speed")) > 0.3; i++) {
    game.hold(2, "drive", "stick", [0, game.object(KARTS[4]).get("kart", "speed") > 0 ? -1 : 0]);
    game.run(2);
  }
  game.hold(2, "drive", "stick", [0, 0]);
  game.run(60);
  goTo(game, "Home Farm junction");
  goTo(game, "The Milk Run start");
  say(game, "start");
  game.run(60);
  const without = pieces(game);
  expect(without).toBeLessThan(all);
  expect(without).toBeGreaterThan(all - 4);
  // They can drive off, and it goes up behind them.
  game.hold(2, "drive", "stick", [0, 1]);
  game.run(240);
  expect(pieces(game)).toBe(all);
});
