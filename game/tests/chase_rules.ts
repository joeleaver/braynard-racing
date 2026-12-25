// The rules of what chases a kart, what a Honk does and the mud on a screen, worked out without a race.
import { GOOSE, RULES } from "../data/items";
import { awayFrom, flightTo, gapBetween, honkOf, inFront, justAhead, movedOver, onwards, passesOver, takesBlow } from "../systems/chase_rules";
import { spots } from "../data/splats";

const DT = 1 / 60;
const LOOP = { length: 1000, closed: true }, ROAD = { length: 1000, closed: false };
const close = (got, want, within) => expect(Math.abs(got - want)).toBeLessThanOrEqual(within);
const kart = (number, along, more = {}) => ({ on: true, number, along, course: 1, ...more });

test("how far one thing is from another goes round a loop's end, and not a road's", () => {
  expect(onwards(990, 10, LOOP)).toBe(20);
  expect(onwards(10, 990, LOOP)).toBe(980);
  expect(gapBetween(10, 990, LOOP)).toBe(-20);
  expect(gapBetween(990, 10, LOOP)).toBe(20);
  expect(gapBetween(990, 10, ROAD)).toBe(-980);
  // A leader most of a lap ahead is flown to the way the race goes; one just behind is turned back for.
  expect(flightTo(10, 900, LOOP)).toBe(890);
  expect(flightTo(10, 980, LOOP)).toBe(-30);
  expect(flightTo(500, 470, ROAD)).toBe(-30);
});

test("a tomato is after the next kart ahead, a nest after the leader and never its own thrower", () => {
  const field = [kart(1, 300), kart(2, 120), kart(3, 150), kart(4, 90), kart(5, 130, { on: false })];
  expect(justAhead(field, field[1])).toBe(3);
  expect(justAhead(field, field[3])).toBe(2);
  // Nobody ahead of the leader; one level with you isn't ahead; one in another race isn't in yours.
  expect(justAhead(field, field[0])).toBe(0);
  expect(justAhead([kart(1, 50), kart(2, 50)], kart(1, 50))).toBe(0);
  expect(justAhead([kart(2, 80, { course: 2 })], kart(1, 50))).toBe(0);
  expect(inFront(field, 4)).toBe(1);
  expect(inFront(field, 1)).toBe(0);
  // The leader finishes: the next one racing.
  expect(inFront([{ ...field[0], on: false }, ...field.slice(1)], 4)).toBe(3);
  expect(inFront([], 4)).toBe(0);
});

test("a tomato keeps up with a kart that swerves, early or late", () => {
  // The tomato starts `gap` metres behind, as the kart goes 3 m over at 6 m/s, `at` metres before it arrives.
  const missBy = (at) => {
    let gap = 40, lane = 0, mine = 0;
    while (gap > 0) {
      gap -= (RULES.tomatoSpeed - 21) * DT;
      if (gap < at) mine = Math.min(3, mine + 6 * DT);
      lane = movedOver(lane, mine, RULES.tomatoTurn * DT);
    }
    return Math.abs(mine - lane);
  };
  close(missBy(30), 0, 0.2);
  expect(movedOver(0, 5, 0.1)).toBe(0.1);
  expect(movedOver(0, -5, 0.1)).toBe(-0.1);
  expect(movedOver(0, 0.05, 0.1)).toBe(0.05);
  // So swerving won't save you: a boost, something trailed or a Honk will.
  close(missBy(3), 0, 0.2);
});

test("a pie passes over a kart on some tick, however fast the two close", () => {
  for (let from = 5; from < 6; from += 0.05) {
    let gap = from, over = 0;
    // The kart comes the other way in a boost.
    for (let i = 0; i < 60; i++) { gap -= (RULES.pieSpeed + 26) * DT; if (passesOver(gap)) over++; }
    expect(over).toBeGreaterThan(0);
  }
  expect(passesOver(3)).toBe(false);
});

test("a Honk pushes straight away, and The Major's goes further and harder", () => {
  expect(honkOf(1)).toEqual({ reach: RULES.honkReach, push: RULES.honkPush });
  expect(honkOf(GOOSE).reach).toBeGreaterThan(honkOf(1).reach);
  expect(honkOf(GOOSE).push).toBeGreaterThan(honkOf(1).push);
  expect(awayFrom([0, 0, 0], [3, 2, 0], [0, 0, -1])).toEqual([1, 0, 0]);
  // One right on top of the other still goes some way.
  expect(awayFrom([0, 0, 0], [0, 0, 0], [0, 0, -1])).toEqual([0, 0, -1]);
});

test("what trails takes one from behind; only a hay bale takes a nest", () => {
  const it = { trails: true, bale: false, behind: true, nest: false };
  expect(takesBlow(it)).toBe(true);
  expect(takesBlow({ ...it, behind: false })).toBe(false);
  expect(takesBlow({ ...it, trails: false })).toBe(false);
  expect(takesBlow({ ...it, nest: true })).toBe(false);
  expect(takesBlow({ ...it, nest: true, bale: true })).toBe(true);
  // Down from above: whichever side it came by.
  expect(takesBlow({ ...it, nest: true, bale: true, behind: false })).toBe(true);
  expect(takesBlow({ ...it, nest: true, bale: true, trails: false })).toBe(false);
});

test("mud keeps off the middle of the screen, fades out, and is less and fainter when softened", () => {
  const covers = (s, wide) => ({ left: s.x * wide - s.size / 2, right: s.x * wide + s.size / 2, top: s.y - s.size / 2, bottom: s.y + s.size / 2 });
  // On a wide screen and a squarer one: the middle third across, from a fifth of the way down.
  for (const wide of [16 / 9, 4 / 3]) for (const soft of [false, true]) for (let left = RULES.splat; left > 0; left -= 0.1) for (const s of spots(left, soft)) {
    const b = covers(s, wide);
    expect(b.right <= wide * 33 || b.left >= wide * 67 || b.bottom <= 28).toBe(true);
    expect(s.opacity).toBeGreaterThanOrEqual(0);
    expect(s.opacity).toBeLessThanOrEqual(1);
  }
  expect(spots(0, false)).toEqual([]);
  const area = (list) => list.reduce((sum, s) => sum + s.size * s.size * s.opacity, 0);
  expect(area(spots(3, true))).toBeLessThan(area(spots(3, false)) / 4);
  expect(spots(0.3, false)[0].opacity).toBeLessThan(spots(2, false)[0].opacity / 2);
});
