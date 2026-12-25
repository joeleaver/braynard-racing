// The rules of the hazards on a course worked out without a race: that there is always a way past, what a touch is and
// does, where a rival goes, and what keeps clear of them. In a race: tests/hazards.ts.
import { COURSES } from "../data/courses";
import { COWS, HOIST } from "../data/hazards";
import { rowsOf } from "../systems/course_sacks";
import { DRIVERS } from "./hazard_drivers";
import { baleAt, baleDoes, cowAt, encounter, fileAt, laneClear, leapAt, leapFrom, meets, metresTo, openBeside, shoved, springing, takenBy } from "../systems/hazard_rules";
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

test("a cow or a bale touches only a kart in the race, and one that is safe only makes it get out of the way", () => {
  const box = { at: [0, 0, 0], across: [1, 0], half: [COWS.long, COWS.wide], high: COWS.high };
  const kart = (on, safe, x = 0) => ({ on, safe, at: [x, 0, 0], forward: [0, 0, -1], right: [1, 0, 0] });
  expect(encounter(box, kart(true, false))).toBe("hits");
  expect(encounter(box, kart(true, true))).toBe("dodges");
  for (const safe of [true, false]) {
    // Driving round the county, not off the line yet, or home.
    expect(encounter(box, kart(false, safe))).toBe("clear");
    expect(encounter(box, kart(true, safe, 5))).toBe("clear");
  }
});

test("a cow shoves a kart to the side it was on, and takes a third of its speed", () => {
  expect(shoved([0, 1, -20], [1, 0], 0.4)).toEqual([COWS.shove, 1, -20 * COWS.keeps]);
  expect(shoved([0, 1, -20], [1, 0], -0.4)[0]).toBe(-COWS.shove);
  // Dead in the middle: behind the cow, which walks to the left.
  expect(shoved([0, 0, 0], [1, 0], 0)[0]).toBeGreaterThan(0);
});

/** The chase camera is about this far behind its kart, in metres, and needs this much clear to each side of it. */
const FOLLOWS = 5.2;
const CLEAR = 0.5;
/** A kart's middle is no further than this from the road's, in metres. */
const ROAD = HALF - 0.55;
/** Checks that cow `i` of `file` (how all have leapt), just touched at `clock` by a kart in lane `kart`, gets out of the way of it and its camera, on the side of it the cow was on. */
function clears(file, i, clock, kart, side) {
  // The kart is shoved the other way; the camera is counted as if it weren't.
  const at = (t) => cowAt(i, clock + t, file);
  expect(at(0.1).up).toBeGreaterThan(0.8);
  expect(file[i].went).toBe(side);
  // From the slowest a kart that is racing has been left at by a cow's shove, up.
  for (const speed of [5.5, 10, 14, 20]) {
    const arrives = (FOLLOWS + 1.25) / speed;
    for (const t of [arrives - 0.05, arrives, arrives + 0.05, arrives + 0.1]) {
      const { lane, out } = at(t);
      if (out) expect(side * (lane - kart)).toBeGreaterThan(COWS.long + CLEAR);
    }
  }
}
/** Every place along a cow in lane `lane` where a kart on the road can touch it: [how far right of the cow's middle, the side of the kart the cow is on]. */
const touches = (lane) => [-1.6, -1.2, -0.8, -0.4, -0.05, 0.05, 0.4, 0.8, 1.2, 1.6].filter((past) => Math.abs(lane + past) <= ROAD).map((past) => [past, past < 0 ? 1 : -1]);

test("a touched cow is off the kart at once, on its own side of it, and out of the camera's way before that gets there", (game) => {
  let n = 0;
  for (let clock = 2; clock < 2 + COWS.apart / COWS.speed; clock += 0.1) {
    for (let i = 0; i < COWS.count; i++) for (const [past, side] of touches(cowAt(i, clock).lane)) {
      const file = [];
      file[i] = leapFrom(i, clock, file, past);
      clears(file, i, clock, cowAt(i, clock).lane + past, side);
      n++;
    }
    game.run(1);
  }
  expect(n).toBeGreaterThan(300);
});

test("so is one touched again, by another kart, at any moment and place until it is back in the file, from either side", (game) => {
  const n = { [-1]: 0, 1: 0 };
  for (let clock = 2; clock < 2 + COWS.apart / COWS.speed; clock += 1.1) for (let i = 0; i < COWS.count; i++) for (const past of [-1.5, -0.1, 0.1, 1.5].filter((by) => Math.abs(cowAt(i, clock).lane + by) <= ROAD)) {
    const once = [];
    once[i] = leapFrom(i, clock, once, past);
    for (let t = COWS.air + 0.01; t < 9 && leapAt(once[i], clock + t).aside !== 0; t += 0.17) {
      const lane = cowAt(i, clock + t, once).lane;
      for (const [again, side] of touches(lane)) {
        const file = [...once];
        file[i] = leapFrom(i, clock + t, file, again);
        // Not a jerk: it starts from where it is.
        expect(cowAt(i, clock + t, file).lane).toBeCloseTo(lane, 6);
        clears(file, i, clock + t, lane + again, side);
        n[side]++;
      }
      game.run(1);
    }
  }
  expect(Math.min(n[-1], n[1])).toBeGreaterThan(200);
});

/** The least from one cow's middle to the next one's, in metres, of those that are out. */
function closest(file) {
  const lanes = file.filter((cow) => cow.out).map((cow) => cow.lane).sort((a, b) => a - b);
  return Math.min(Infinity, ...lanes.slice(1).map((lane, i) => lane - lanes[i]));
}

test("two cows that leap towards each other come down clear of each other and of both karts", (game) => {
  let n = 0;
  // The one in front from a kart on its left and the one behind from one on its right, a moment apart, whichever is first.
  for (let clock = 2; clock < 25.3; clock += 0.04) for (const [first, apart] of [[0, 0], [0, 0.1], [1, 0.1], [0, 0.5], [1, 0.5]]) {
    const pair = [1, 0], pasts = [-0.05, 0.05], sides = [1, -1], file = [], karts = [];
    const at = [first === 0 ? clock : clock + apart, first === 0 ? clock + apart : clock];
    if (pair.some((i, k) => Math.abs(cowAt(i, at[k]).lane) > ROAD)) continue;
    for (const k of [first, 1 - first]) {
      karts[k] = cowAt(pair[k], at[k], file).lane + pasts[k];
      file[pair[k]] = leapFrom(pair[k], at[k], file, pasts[k]);
      // Half a second on, the first has left the second no room: that one goes over its kart, and is as clear of it.
      if (apart <= 0.1) expect(file[pair[k]].went).toBe(sides[k]);
    }
    n++;
    const both = Math.max(...at);
    for (let t = both; t < both + 5; t += DT) expect(closest(fileAt(t, file))).toBeGreaterThan(2 * COWS.long);
    for (const k of [0, 1]) expect(file[pair[k]].went * (cowAt(pair[k], both + COWS.air, file).lane - karts[k])).toBeGreaterThan(COWS.long + CLEAR);
    if (n % 5 === 0) game.run(1);
  }
  expect(n).toBeGreaterThan(8);
});

/**
 * The file from `clock` on for `seconds` with karts on its line: `karts(clock)` gives the lanes of those that are there.
 * Each cow that comes to one leaps, as in systems/hazards.ts. Checks all along that no cow jerks or is in another, and
 * that none is on the road when its place comes round. Gives { leaps: [{ i, at, kart, side, went, to (the lane) }], home (how many went into the left shed) }.
 */
function crossing(game, clock, seconds, karts) {
  const file = [], leaps = [];
  let was = fileAt(clock), home = 0;
  for (const end = clock + seconds; clock < end; clock += DT) {
    const now = fileAt(clock, file);
    now.forEach((cow, i) => {
      if (cow.out || was[i].out) expect(Math.abs(cow.lane - was[i].lane)).toBeLessThan(0.5);
      if (was[i].out && !cow.out && cow.lane < 0) home++;
      if (!cow.out || cow.up > 0) return;
      for (const kart of karts(clock)) {
        const past = kart - cow.lane;
        if (Math.abs(past) >= COWS.long + 0.55 || file[i]?.at === clock) continue;
        file[i] = leapFrom(i, clock, file, past);
        leaps.push({ i, at: clock, kart, side: past < 0 ? 1 : -1, went: file[i].went, to: cowAt(i, clock + COWS.air, file).lane });
      }
    });
    expect(closest(now)).toBeGreaterThan(2 * COWS.long);
    was = now;
    if (Math.floor(clock) !== Math.floor(clock - DT)) game.run(1);
  }
  return { leaps, home };
}

test("a cow doesn't walk home through a kart that stands there: it leaps back from it, and goes on when that has gone", (game) => {
  // As long as an item's hit leaves a kart standing and safe, and some more.
  const STANDS = 4;
  for (const lane of [-3, 0, 3]) for (let clock = 3; clock < 3 + COWS.apart / COWS.speed; clock += 0.8) {
    const { leaps, home } = crossing(game, clock, 24, (now) => (now < clock + STANDS ? [lane] : []));
    for (const { side, went, kart, to } of leaps) {
      expect(went).toBe(side);
      expect(Math.abs(to - kart)).toBeGreaterThan(COWS.long + CLEAR);
    }
    // And none is kept for good: 24 s is a whole round.
    expect(home).toBeGreaterThanOrEqual(COWS.count - 1);
  }
});

test("nor is the file held up for good by one that never goes: a cow it has kept too long leaps over it, and home", (game) => {
  for (const lane of [-3, 0, 3]) {
    const { leaps, home } = crossing(game, 5, 70, () => [lane]);
    const over = leaps.filter(({ side, went }) => went !== side);
    expect(over.length).toBeGreaterThan(5);
    for (const { went, kart, to } of leaps) expect(went * (to - kart)).toBeGreaterThan(COWS.long + CLEAR);
    expect(home).toBeGreaterThan(8);
  }
});

test("however often karts touch them, the cows stay near the road and go home", (game) => {
  // Far more than a race has: one kart after another, each at the crossing as long as a kart takes over it, in lanes all over the road.
  for (const every of [0.4, 0.7, 1.1]) {
    const laneOf = (n) => ROAD * Math.sin(n * n * 1.7);
    const { leaps, home } = crossing(game, 5, 60, (now) => (now < 45 && now % every < 0.12 ? [laneOf(Math.floor(now / every))] : []));
    expect(leaps.length).toBeGreaterThan(10);
    // On the verge at the furthest, and not at a shed's door.
    for (const { to } of leaps) expect(Math.abs(to)).toBeLessThan(ROAD + COWS.leaps + COWS.near);
    // Over a kart, and so the way that is shoved, only where the cow in front leaves no room.
    expect(leaps.filter(({ side, went }) => went !== side).length / leaps.length).toBeLessThan(0.15);
    expect(home).toBeGreaterThan(8);
  }
});

test("a cow that has leapt is soon back in its place in the file, without a jerk", () => {
  for (const past of [-1, 1]) {
    const leapt = leapFrom(0, 5, [], past);
    let was = leapAt(leapt, 5);
    expect(was).toEqual({ aside: 0, up: 0 });
    for (let t = 5 + DT; t < 5 + 4.5; t += DT) {
      const now = leapAt(leapt, t);
      expect(Math.abs(now.aside - was.aside)).toBeLessThan(0.25);
      was = now;
    }
    expect(was).toEqual({ aside: 0, up: 0 });
  }
  // Not one from later on, which is from before the race was begun again.
  expect(leapAt(leapFrom(0, 50, [], 1), 10)).toEqual({ aside: 0, up: 0 });
});

test("rivals keep clear of the cows where they have leapt or been crowded to, not where they would have been", () => {
  const h = of("cows"), clock = 11, leapt = [], then = clock + COWS.air;
  const lanes = (file) => takenBy({ ...h, leapt: file }, then, HALF).map(([a, b]) => (a + b) / 2).sort((a, b) => a - b);
  const kart = cowAt(1, clock).lane - 0.5;
  leapt[1] = leapFrom(1, clock, leapt, -0.5);
  expect(lanes(leapt).some((lane) => Math.abs(lane - kart - COWS.leaps) < 1e-6)).toBe(true);
  expect(lanes([]).some((lane) => Math.abs(lane - kart - COWS.leaps) < 0.5)).toBe(false);
  // Kept far behind, it has the next one wait for it.
  leapt[1] = { ...leapt[1], to: 6 };
  const [mine, next] = [1, 0].map((i) => cowAt(i, then, leapt).lane);
  expect(next - mine).toBeCloseTo(COWS.near, 6);
  expect(lanes(leapt).some((lane) => Math.abs(lane - next) < 1e-6)).toBe(true);
});

test("a bale that has struck a kart springs up off it, out of its driver's view, and next falls in its turn", () => {
  for (const side of [-1, 1]) {
    let strikes = 0;
    for (let struck = 4; struck < 12; struck += DT) {
      const from = baleAt(side, struck).up;
      if (from >= HOIST.clears) continue;
      strikes++;
      expect(baleAt(side, struck, struck).up).toBeCloseTo(from, 6);
      // Over the kart and the line the camera sees it along (from 2 m up, 5.2 m back) in a fifth of a second.
      expect(baleAt(side, struck + 0.2, struck).up).toBeGreaterThan(2.4);
      let t = struck;
      for (; springing(side, t, struck); t += DT) if (t > struck + HOIST.springs) expect(baleAt(side, t, struck).up).toBe(HOIST.top);
      // It creaks before it falls again.
      expect(baleAt(side, t + HOIST.creaks - 2 * DT, struck).up).toBe(HOIST.top);
      expect(baleAt(side, t + 1.7, struck).up).toBe(0);
    }
    expect(strikes).toBeGreaterThan(60);
  }
  expect(springing(1, 3, 50)).toBe(false);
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
