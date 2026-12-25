// How the items and a course's hazards get on, worked out without a race: what falls from above isn't taken by
// what a kart trails, and a rival that is muddied, on ice or just hit still finds its way past. In a race:
// tests/item_hazards.ts.
import { BALE, EGG, RULES } from "../data/items";
import { COWS, HOIST } from "../data/hazards";
import { COURSES } from "../data/courses";
import { takesBlow } from "../systems/chase_rules";
import { fromBehind, handsOf } from "../systems/item_rules";
import { baleAt, cowAt, encounter, laneClear } from "../systems/hazard_rules";
import { DRIVERS } from "./hazard_drivers";

const DT = 1 / 60, HALF = 4, UNTIL = 28;
const north = (at, more = {}) => ({ at, forward: [0, 0, -1], right: [1, 0, 0], on: true, safe: false, ...more });

test("a bale from above isn't taken by anything a kart trails, a hay bale neither; from behind it would be", () => {
  const kart = north([5, 2, -40]);
  for (const trails of [EGG, BALE]) {
    const blow = (from) => takesBlow({ trails: true, bale: trails === BALE, behind: fromBehind(from, kart), nest: false });
    // systems/hazards.ts gives the kart's own place for what falls on it.
    expect(blow(kart.at)).toBe(false);
    expect(blow([5, 2, -39])).toBe(true);
  }
});

test("mud in a rival's face makes it wander and ease off, but its hands steady before a hazard", () => {
  expect(handsOf(0, Infinity)).toEqual({ wanders: 1, eases: 1 });
  expect(handsOf(0, 5)).toEqual({ wanders: 1, eases: 1 });
  const open = handsOf(2, Infinity), near = handsOf(2, 20);
  expect(open.wanders).toBeGreaterThan(1);
  expect(open.eases).toBeLessThan(1);
  expect(handsOf(2, 100)).toEqual(open);
  expect(near).toEqual({ wanders: 1, eases: open.eases });
});

/** The things of hazard `h` on the road at `clock`, as boxes to touch, on a road going north with the hazard at 0. */
const things = (h, clock) => (h.kind === "cows"
  ? Array.from({ length: COWS.count }, (_, i) => cowAt(i, clock)).filter((c) => c.out).map((c) => ({ at: [c.lane, 0, 0], across: [1, 0], half: [COWS.long, COWS.wide], high: COWS.high }))
  : [-1, 1].map((side) => ({ side, up: baleAt(side, clock).up })).filter((b) => b.up < HOIST.clears).map((b) => ({ at: [b.side * HOIST.aside, b.up, 0], across: [1, 0], half: [HOIST.half, HOIST.half], high: HOIST.high })));

/**
 * Whether a racer that comes up to `h` from 100 m before it touches it. It steers and brakes as systems/rivals.ts does,
 * with hands that wander. `muddy`: all the way; `ice` and `struck`: this far before the hazard it crosses a slick, or is
 * hit; `looks`: whether it minds the hazard at all.
 */
function touched(h, { lane, pace, braking, wobble }, clock, chance, { muddy = false, ice = -99, struck = -99, looks = true } = {}) {
  const at = { x: lane, z: 100, a: 0, turning: 0, shake: 0, speed: 21 * pace };
  let spun = 0, safe = 0, done = false;
  while (at.z > -4) {
    const minds = looks ? laneClear([h], clock, { d: h.d - at.z, offset: at.x, speed: at.speed, lane, length: Infinity, half: () => HALF }) : { lane, most: Infinity };
    const hands = handsOf(muddy ? 1 : 0, at.z >= 0 ? at.z : 0);
    if (!done && at.z <= struck) { done = true; spun = RULES.spin; safe = RULES.spin + RULES.safe; at.speed *= RULES.slowed; }
    // On ice the wheels hardly turn it, or stop it.
    const grip = at.z < ice && at.z > ice - 4 ? 0.2 : 1;
    at.shake += -at.shake * 1.2 * DT + wobble * hands.wanders * 0.25 * Math.sqrt(DT) * (chance() * 2 - 1);
    const steer = Math.max(-1, Math.min(1, (Math.atan2(minds.lane - at.x, 5 + at.speed * 0.3) - at.a + at.shake) * 2.2));
    at.turning += ((spun > 0 ? 0 : steer * 2 * grip) - at.turning) * Math.min(1, DT / 0.12);
    at.a += at.turning * DT;
    if (spun === 0) at.speed += Math.max(-braking * grip * DT, Math.min(6 * grip * DT, Math.min(minds.most, 21 * pace * hands.eases) - at.speed));
    at.x += Math.sin(at.a) * at.speed * DT;
    at.z -= Math.cos(at.a) * at.speed * DT;
    clock += DT;
    spun = Math.max(0, spun - DT);
    safe = Math.max(0, safe - DT);
    const kart = { on: true, safe: safe > 0, at: [at.x, 0, at.z], forward: [Math.sin(at.a), 0, -Math.cos(at.a)], right: [Math.cos(at.a), 0, Math.sin(at.a)] };
    if (things(h, clock).some((box) => encounter(box, kart) === "hits")) return true;
  }
  return false;
}

/** The share of passes in which a racer touches `h`, over all of them and at all moments. */
function share(game, h, how) {
  let seed = 1, hits = 0, n = 0;
  const chance = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  DRIVERS.forEach((driver) => {
    for (let clock = 0; clock < UNTIL; clock += 0.7, n++) {
      if (touched(h, driver, clock, chance, how(n))) hits++;
      game.run(1);
    }
  });
  return hits / n;
}

for (const h of COURSES.flatMap((course) => course.hazards).filter((h) => h.kind !== "mud")) {
  test(`a rival that is muddied, on ice or just hit still gets round the ${h.kind}`, (game) => {
    const of = (how) => share(game, h, how);
    const all = {
      blind: of(() => ({ looks: false })), clean: of(() => ({})), muddy: of(() => ({ muddy: true })),
      iced: of((n) => ({ ice: 10 + (n * 7) % 60 })), stung: of((n) => ({ struck: 5 + (n * 7) % 60 })),
    };
    console.log(h.kind, Object.entries(all).map(([name, v]) => `${name} ${(v * 100).toFixed(1)}%`).join(", "));
    expect(all.blind).toBeGreaterThan(0.2);
    for (const name of ["clean", "muddy", "iced", "stung"]) expect(all[name]).toBeLessThan(0.06);
  });
}
