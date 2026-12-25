// The rules of the hazards on a course worked out without a race: that there is always a way past, what a touch is and
// does, where a rival goes, and what keeps clear of them. In a race: tests/hazards.ts.
import { COURSES } from "../data/courses";
import { COWS, HOIST } from "../data/hazards";
import { rowsOf } from "../systems/course_sacks";
import { DRIVERS } from "./hazard_drivers";
import { baleAt, baleDoes, cowAt, laneClear, meets, metresTo, openBeside, shoved, takenBy } from "../systems/hazard_rules";
import { NO_SACKS, clearOfHazards, hazardGround, hazardProblem, placeAt, signsOf } from "../systems/hazard_places";

const DT = 1 / 60;
const HALF = 4;
/** A kart and a half, in metres. */
const ENOUGH = 1.65;
const all = COURSES.flatMap((course) => (course.hazards ?? []).map((h) => ({ course, h })));
const of = (kind) => all.find(({ h }) => h.kind === kind).h;
/** A straight road going north, `length` long. */
const road = (length, closed = false) => ({ length, closed, turns: [], at: (d) => [0, 0, -d], headingAt: () => [0, -1], halfAt: () => HALF });
test("each of the three stands where a hazard may", () => {
  expect(all.map(({ h }) => h.kind).sort()).toEqual(["cows", "hoist", "mud"]);
  for (const { course, h } of all) expect(hazardProblem(road(course.closed ? 1244 : 1700, course.closed), course, h)).toBe(null);
  const [course] = COURSES, line = road(1700);
  for (const d of [course.start, course.start + 60, course.finish - 50, 1800]) expect(typeof hazardProblem(line, course, { kind: "cows", d })).toBe("string");
});

test("there is a way past every hazard at every moment, wide enough for a kart and a half", () => {
  for (const { h } of all) {
    let least = Infinity;
    for (let t = 0; t < 60; t += DT) least = Math.min(least, Math.max(0, ...openBeside(takenBy(h, t, HALF), HALF).map(([a, b]) => b - a)));
    expect(least).toBeGreaterThanOrEqual(ENOUGH);
  }
});

test("cows walk one behind another, right to left, out of one shed and into the other", () => {
  for (let i = 0; i < COWS.count; i++) {
    let was = cowAt(i, 0);
    for (let t = DT; t < 40; t += DT) {
      const now = cowAt(i, t);
      if (now.lane > was.lane) expect([now.out, was.out]).toEqual([false, false]);
      else expect(Math.abs(was.lane - now.lane - COWS.speed * DT)).toBeLessThan(1e-6);
      was = now;
    }
  }
  const lanes = [...Array(COWS.count).keys()].map((i) => cowAt(i, 3).lane).sort((a, b) => a - b);
  for (let i = 1; i < lanes.length; i++) expect(lanes[i] - lanes[i - 1]).toBeCloseTo(COWS.apart, 6);
});

test("the bales fall by turns, each after a second's creak, and never lie or hang low at once", () => {
  for (const side of [-1, 1]) {
    let creaked = null, lands = 0;
    for (let i = 1; i <= 60 * 40; i++) {
      const t = i * DT, does = baleDoes(side, t, DT);
      if (does.creaks) creaked = t;
      if (does.lands) {
        lands++;
        expect(baleAt(side, t).up).toBeLessThan(0.4);
        if (creaked !== null) expect(t - creaked).toBeGreaterThanOrEqual(HOIST.creaks - 1e-6);
      }
      if (creaked !== null && t - creaked < HOIST.creaks - DT) expect(baleAt(side, t).up).toBe(HOIST.top);
    }
    expect(lands).toBe(40 / HOIST.every);
  }
  for (let t = 0; t < 20; t += DT) expect([-1, 1].every((side) => baleAt(side, t).up < HOIST.clears)).toBe(false);
});

test("a touch counts from every side, but not from over it or under it", () => {
  const box = { at: [0, 0, 0], across: [1, 0], half: [COWS.long, COWS.wide], high: COWS.high };
  const kart = (at, a = 0) => ({ at, forward: [Math.sin(a), 0, -Math.cos(a)], right: [Math.cos(a), 0, Math.sin(a)] });
  expect(meets(box, kart([0, 0, 1.2]))).toBe(true);
  expect(meets(box, kart([0, 0, 1.3]))).toBe(false);
  expect(meets(box, kart([1.6, 0, 0]))).toBe(true);
  expect(meets(box, kart([1.7, 0, 0]))).toBe(false);
  // Sideways on it reaches further across.
  expect(meets(box, kart([1.9, 0, 0], Math.PI / 2))).toBe(true);
  expect(meets(box, kart([0, COWS.high + 0.1, 0]))).toBe(false);
  expect(meets(box, kart([0, COWS.high - 0.1, 0]))).toBe(true);
  // A bale still up.
  expect(meets({ ...box, at: [0, HOIST.clears, 0] }, kart([0, 0, 0]))).toBe(false);
});

test("a cow shoves a kart to the side it was on, and takes a third of its speed", () => {
  expect(shoved([0, 1, -20], [1, 0], 0.4)).toEqual([COWS.shove, 1, -20 * COWS.keeps]);
  expect(shoved([0, 1, -20], [1, 0], -0.4)[0]).toBe(-COWS.shove);
  // Dead in the middle: behind the cow, which walks to the left.
  expect(shoved([0, 0, 0], [1, 0], 0)[0]).toBeGreaterThan(0);
});

test("a hazard is ahead until a kart is past it, round a loop's end too", () => {
  const h = { kind: "cows", d: 20 };
  expect(metresTo(h, 5, 1000)).toBe(15);
  expect(metresTo(h, 21, 1000)).toBe(0);
  expect(metresTo(h, 990, 1000)).toBe(30);
  expect(metresTo(h, 30, Infinity)).toBe(null);
  expect(metresTo(of("mud"), 570, 1244)).toBe(0);
});

/** A racer coming up to a hazard from 100 m before, at whatever moment `clock` is: { hit, slowest }. It changes lane and speed as a kart can. */
function past(h, driver, clock, minds = true) {
  let d = h.d - 100, offset = driver.lane, speed = 21 * driver.pace, slowest = Infinity, hit = false;
  const deep = h.kind === "cows" ? COWS.wide : HOIST.half;
  while (d < (h.to ?? h.d) + 5) {
    const { lane, most } = minds ? laneClear([h], clock, { d, offset, speed, lane: driver.lane, length: Infinity, half: () => HALF }) : { lane: driver.lane, most: Infinity };
    offset += Math.max(-3.5 * DT, Math.min(3.5 * DT, (lane - offset) * 0.1));
    speed += Math.max(-driver.braking * DT, Math.min(6 * DT, Math.min(most, 21 * driver.pace) - speed));
    slowest = Math.min(slowest, speed);
    d += speed * DT;
    clock += DT;
    const near = h.kind === "mud" ? d >= h.d && d <= h.to : Math.abs(d - h.d) < deep + 0.85;
    if (near && takenBy(h, clock, HALF).some(([a, b]) => offset + 0.55 > a && offset - 0.55 < b)) hit = true;
  }
  return { hit, slowest };
}

// The game takes a turn between passes only because a test may do so much work between two turns of it.
for (const { h } of all) test(`every racer finds a clear lane past the ${h.kind}, whenever it gets there, and hardly slows`, (game) => {
  // How many of them would have been hit, had they not looked: some keep right of the mud, or between the bales, anyway.
  let would = 0;
  for (const driver of DRIVERS) {
    let slow = 0, blind = 0, n = 0;
    for (let clock = 0; clock < 23.4; clock += 0.1, n++) {
      const { hit, slowest } = past(h, driver, clock);
      expect(hit).toBe(false);
      if (slowest < 0.7 * 21 * driver.pace) slow++;
      if (past(h, driver, clock, false).hit) blind++;
      game.run(1);
    }
    expect(slow / n).toBeLessThan(0.1);
    if (blind > 0) would++;
  }
  expect(would).toBeGreaterThanOrEqual(4);
});

test("a lane that is clear is kept, and nothing far off or behind is minded", () => {
  const at = { offset: 0, speed: 20, lane: 1, length: Infinity, half: () => HALF };
  expect(laneClear([], 0, { ...at, d: 0 })).toEqual({ lane: 1, most: Infinity });
  for (const h of [of("cows"), of("hoist")]) for (const d of [h.d - 70, h.d + 10]) for (let t = 0; t < 10; t += 0.5) expect(laneClear([h], t, { ...at, d })).toEqual({ lane: 1, most: Infinity });
  expect(laneClear([of("mud")], 0, { ...at, d: 540 }).lane).toBe(1);
});

test("no feed sacks within 40 m of a hazard, and a course has as many rows as without", () => {
  for (const course of COURSES) for (const dry of [course.hazards, [{ kind: "cows", d: 412 }], [{ kind: "mud", d: 600, to: 800, side: 1 }]]) {
    const line = road(course.closed ? 1244 : 1700, course.closed), mine = { ...course, hazards: dry };
    const rows = rowsOf(line, mine);
    expect(rows.length).toBe(rowsOf(line, { ...course, hazards: [] }).length);
    for (const { d } of rows) for (const h of dry) expect(d < h.d - NO_SACKS || d > (h.to ?? h.d) + NO_SACKS).toBe(true);
  }
  // Round a loop's end.
  expect(clearOfHazards(road(1000, true), { hazards: [{ kind: "cows", d: 10 }] }, 980)).toBe(false);
  expect(clearOfHazards(road(1000, true), { hazards: [{ kind: "cows", d: 10 }] }, 960)).toBe(true);
});

test("a warning sign stands about 100 m before each hazard, on the right, and moves for what is in the way", () => {
  const line = road(1700), course = { ...COURSES[0], hazards: [{ kind: "cows", d: 800 }] };
  const [sign, ...more] = signsOf(line, course, () => true);
  expect(more.length).toBe(0);
  expect([sign.piece, sign.at[0], sign.at[2]]).toEqual(["warnCows", HALF + 2.6, -700]);
  expect(signsOf(line, course, (p) => p.at[2] !== -700)[0].at[2]).toBe(-695);
  expect(signsOf(line, course, (p) => p.at[0] < 0)[0].at[0]).toBe(-HALF - 2.6);
  expect(signsOf(line, course, () => false)).toEqual([]);
});

test("the ground of a crossing and a hoist is kept clear; mud is only ground", () => {
  const ground = COURSES.flatMap((course) => hazardGround(road(1700), course));
  expect(ground.length).toBe(2);
  // Sheds and all, and the frame's feet.
  expect(ground.map((g) => g.half[0] > COWS.shed || g.half[0] > HOIST.aside + 4)).toEqual([true, true]);
  // Right of a road going north is east.
  expect(placeAt(road(100), 10, 3).at).toEqual([3, 0, -10]);
});
