// The rules of stands, several tufts in one plant (systems/lies_flat_stands.ts), without a game: only the tufts in a
// kart's lane go down, and nothing a kart does lifts one that is down or turns it over.
// A test may only do so much work before the engine stops it, so the long ones are split, a case to a test.
import { UPRIGHT, moverOf } from "../systems/lies_flat_rules";
import { LANES, driveThrough, forgetStands, tuftLying } from "../systems/lies_flat_stands";

const REACH = 1.5, WIDTH = 1.3, SPREAD = 1.25, DT = 1 / 60, SPEED = 12;
const NORTH = [0, 0, -1], SOUTH = [0, 0, 1], EAST = [1, 0, 0];
/** A stand's tufts, as the wheat's are: three by three, .62 m apart. */
const TUFTS = [-0.62, 0, 0.62].flatMap((x) => [-0.62, 0, 0.62].map((z) => [x, 0, z]));

/** One stand at the origin, and what it was told of its lanes: `told` is only ever written by a telling. */
function stand() {
  const known = new Map(), told: any[] = [];
  return {
    known, told,
    drive(at, way, now, bend = 0) {
      if (Math.hypot(at[0], at[2]) > REACH + SPREAD) return;
      for (const t of driveThrough(known, [{ plant: 1, place: [0, 0, 0] }], { at, way, bend }, now, REACH, WIDTH, SPREAD)) {
        told[t.lane] = { ...told[t.lane], time: now, ...t.line, ...(t.began && { began: now }) };
      }
    },
    /** How a tuft is drawn, for a stand that lies `stays` seconds: anywhere from 1.2 to 2.8. */
    tuft: (foot, now, stays = 1.2) => tuftLying(told, foot, now, stays, REACH, WIDTH),
    over: (foot, now, stays = 1.2) => tuftLying(told, foot, now, stays, REACH, WIDTH).over,
  };
}
const straight = (way, by = [0, 0, 0]) => (d) => ({ at: [by[0] + way[0] * d, 0, by[2] + way[2] * d], way });
/** Round a circle of `radius`, through the origin going north. */
const round = (radius) => (d) => ({ at: [radius - radius * Math.cos(d / radius), 0, -radius * Math.sin(d / radius)], way: [Math.sin(d / radius), 0, -Math.cos(d / radius)], bend: -1 / radius });
/** Drives a kart along `path` at 12 m/s, from 4 m before the origin to 4 m past, telling `each` of every tick. Answers the time it ends. */
function pass(s, path, start, each = (_now) => {}) {
  let now = start;
  for (let d = -4; d <= 4; d += SPEED * DT) {
    now += DT;
    const { at, way, bend } = path(d);
    s.drive(at, way, now, bend);
    each(now);
  }
  return now;
}
/** When a kart that starts at `start` is at the origin. */
const AT = 4 / SPEED;
const turned = (a, b) => a[0] * b[0] + a[2] * b[2];

/**
 * Drives the karts, each `[path, start]`, all at once, and watches every tuft: one that is down stays down and lies the
 * way it lay until it rises by itself, and one that stands or is getting up goes down as a kart comes, not at once.
 */
function watch(karts, stays, drop = 0.5, feet = TUFTS) {
  const s = stand();
  const was = feet.map(() => ({ over: 0, way: NORTH }));
  const end = Math.max(...karts.map(([, start]) => start)) + 1;
  // The worst of the whole run: a check a tick is more than a test may do.
  let lifted = 0, turnedOver = 1, rose = 0, dropped = 0;
  for (let now = 1; now < end; now += DT) {
    for (const [path, start] of karts) {
      const d = (now - start) * SPEED - 4;
      if (d >= -4 && d <= 4) s.drive(path(d).at, path(d).way, now, path(d).bend);
    }
    for (let i = 0; i < feet.length; i++) {
      const is = s.tuft(feet[i], now, stays), last = was[i];
      if (last.over > 0.99) {
        lifted = Math.max(lifted, last.over - is.over);
        turnedOver = Math.min(turnedOver, turned(is.way, last.way));
      }
      rose = Math.max(rose, last.over - is.over);
      dropped = Math.max(dropped, is.over - Math.max(last.over, 0));
      was[i] = is;
    }
  }
  expect(lifted).toBeLessThan(0.06); // rising by itself is up to 0.055 a tick
  expect(turnedOver).toBeGreaterThan(0.99);
  // Getting up by itself, a tuft rises no faster than this.
  expect(rose).toBeLessThan(0.15);
  // A kart at 12 m/s puts one down over three ticks or so; it doesn't drop at once.
  expect(dropped).toBeLessThan(drop);
  return s;
}

test("only the tufts in the kart's lane go down, from the stand's near edge to its far one", () => {
  const s = stand();
  const now = pass(s, straight(NORTH), 1);
  for (const z of [-1.2, -0.5, 0, 0.5, 1.2]) {
    expect(s.over([0, 0, z], now)).toBe(1);
    expect(s.over([0.5, 0, z], now)).toBe(1);
    expect(s.over([0.75, 0, z], now)).toBe(0);
    expect(s.over([-0.75, 0, z], now)).toBe(0);
  }
});

test("a lane beside a stand's middle puts down that side, and one that would only brush its edge is not taken", () => {
  const s = stand();
  const now = pass(s, straight(NORTH, [1.4, 0, 0]), 1);
  expect([1, 0.9, 0.6, 0].map((x) => s.over([x, 0, 0], now))).toEqual([1, 1, 0, 0]);
  const t = stand();
  pass(t, straight(NORTH, [1.7, 0, 0]), 1);
  expect(t.known.size).toBe(0);
});

test("a stand goes over from its near edge as the kart comes", () => {
  const s = stand();
  const last = [0, 0, 0];
  let one = false;
  pass(s, straight(NORTH), 1, (now) => {
    [1.2, 0, -1.2].forEach((z, i) => {
      const is = s.over([0, 0, z], now);
      expect(is).toBeGreaterThanOrEqual(last[i]);
      last[i] = is;
    });
    one = one || (last[0] === 1 && last[2] === 0);
  });
  expect(last).toEqual([1, 1, 1]);
  expect(one).toBe(true);
});

test("a tuft goes down before the kart is at it, on a first pass and on every later one along the same line", () => {
  for (const gap of [0.3, 1, 1.5, 2, 2.7, 3.5, 4.5, 6]) {
    for (const back of [NORTH, SOUTH]) {
      const s = stand();
      pass(s, straight(NORTH), 1);
      let d = -4;
      pass(s, straight(back), 1 + gap, (now) => {
        for (const z of [-0.62, 0, 0.62]) if (d > z * back[2] - 0.5 && d < z * back[2] + 0.5) expect(s.over([0, 0, z], now)).toBeGreaterThan(0.95);
        d += SPEED * DT;
      });
    }
  }
});

for (const [name, path] of [
  ["the same way", straight(NORTH)], ["back the other way", straight(SOUTH)], ["beside it", straight(NORTH, [0.9, 0, 0])],
  ["beside it, the other way", straight(SOUTH, [0.6, 0, 0])], ["across", straight(EAST)], ["round a bend", round(6)],
] as const) {
  test(`a second kart going ${name} never lifts a tuft that is down, nor turns it over`, () => {
    for (const stays of [1.2, 2, 2.79]) for (const later of [0.05, 0.2, 0.6, 1.1]) watch([[straight(NORTH, [-0.3, 0, 0]), 1], [path, 1 + later]], stays);
  });
}

test("a kart in a tight turn never lifts its own tufts, and those along its way are down", () => {
  for (const radius of [4, 6, 8, 20]) {
    // It leaves its first lane for the stand's other one part way, which starts right beside it: those do drop at once.
    const s = watch([[round(radius), 1]], 2, 1.01);
    expect(s.over([0, 0, 0], 1 + AT + 0.4)).toBe(1);
    const { at } = round(radius)(-0.6);
    expect(s.over(at, 1 + AT + 0.4)).toBe(1);
  }
});

test("a kart just past another, a little to its side, lifts nothing the first one put down", () => {
  const s = stand();
  s.drive([0, 0, 0.6], NORTH, 1);
  expect(s.over([-0.55, 0, 0.62], 1)).toBe(1);
  s.drive([0.2, 0, 0.4], NORTH, 1 + DT);
  expect(s.over([-0.55, 0, 0.62], 1 + DT)).toBe(1);
});

test("a kart that turns tighter and tighter, or out of its turn, never lifts its own tufts", () => {
  for (const [from, to] of [[0, 0.4], [0.4, 0], [-0.3, 0.3], [0.1, -0.4]]) for (const by of [-0.5, 0, 0.5]) {
    // Its line, worked out step by step from the origin both ways.
    const bendAt = (e) => from + ((to - from) * (e + 4)) / 8;
    const line: any[] = [];
    for (const side of [1, -1]) {
      let x = by, z = 0, a = 0;
      for (let n = 0; n <= 200; n++) {
        line[200 + side * n] = { at: [x, 0, z], way: [-Math.sin(a), 0, -Math.cos(a)], bend: bendAt(side * n * 0.02) };
        a += bendAt(side * n * 0.02) * side * 0.02;
        x -= Math.sin(a) * side * 0.02;
        z -= Math.cos(a) * side * 0.02;
      }
    }
    const path = (d) => line[200 + Math.round(d / 0.02)];
    watch([[path, 1]], 2, 1.01);
  }
});

test("a kart further off, on its way down the same lane, lifts nothing", () => {
  // Both before any of the lane is down and after.
  for (const [first, second] of [[2.05, 2.6], [1, 2.4]]) {
    const s = stand();
    const feet = [...TUFTS, [0, 0, 1.2]];
    s.drive([0, 0, first], NORTH, 1);
    const was = feet.map((foot) => s.over(foot, 1));
    expect(was.some((v) => v > 0.1 && v < 1)).toBe(true);
    s.drive([0, 0, second], NORTH, 1 + DT);
    s.drive([0, 0, second - 0.2], NORTH, 1 + 2 * DT);
    feet.forEach((foot, i) => expect(s.over(foot, 1 + 2 * DT)).toBeGreaterThanOrEqual(was[i]));
  }
});

test("a kart coming the other way along a lane that was left half made puts the rest down", () => {
  const s = stand();
  s.drive([0, 0, 1], NORTH, 1);
  let d = -4;
  const last = TUFTS.map((foot) => s.over(foot, 1));
  pass(s, straight(SOUTH), 1, (now) => {
    TUFTS.forEach((foot, i) => {
      const is = s.over(foot, now);
      expect(is - last[i]).toBeLessThan(0.5);
      last[i] = is;
    });
    for (const z of [-0.62, 0, 0.62]) if (Math.abs(d - z) < 0.5) expect(s.over([0, 0, z], now)).toBeGreaterThan(0.95);
    d += SPEED * DT;
  });
});

test("each tuft lies the way of the kart that put it down, also where only the second one's lane is", () => {
  const s = stand();
  pass(s, straight(NORTH, [-0.6, 0, 0]), 1);
  const now = pass(s, straight(SOUTH, [0.6, 0, 0]), 1.3);
  expect(s.tuft([-0.62, 0, 0], now)).toEqual({ over: 1, way: NORTH });
  expect(s.tuft([0.62, 0, 0], now)).toEqual({ over: 1, way: SOUTH });
});

test("where two lanes cross, a tuft lies the first one's way", () => {
  const s = stand();
  pass(s, straight(NORTH), 1);
  const now = pass(s, straight(EAST), 1.3);
  expect(s.tuft([0, 0, 0], now)).toEqual({ over: 1, way: NORTH });
  expect(s.tuft([1.1, 0, 0], now)).toEqual({ over: 1, way: EAST });
});

test("a kart back along a lane that is down keeps it down longer, and takes no second lane", () => {
  const s = stand();
  const first = pass(s, straight(NORTH), 1);
  const end = pass(s, straight(SOUTH), first + 0.2);
  expect(s.told[1]).toBe(undefined);
  expect(s.told[0].way).toEqual(NORTH);
  for (const z of [-0.62, 0.62]) expect(s.over([0, 0, z], end)).toBe(1);
});

test("a fifth kart leaves a stand whose four lanes are down as it is", () => {
  const s = stand();
  let now = 1;
  const way = (turn) => [Math.sin(turn), 0, -Math.cos(turn)];
  for (const turn of [0, 0.6, 1.2, 1.8]) now = pass(s, straight(way(turn)), now);
  expect(s.told.length).toBe(LANES);
  const was = s.told.map((t) => ({ ...t }));
  pass(s, straight(way(2.4)), now);
  expect(s.told).toEqual(was);
});

const PATHS = { north: straight(NORTH), "east, a little south": straight(EAST, [0, 0, 0.4]), "south, a little east": straight(SOUTH, [0.6, 0, 0]), aslant: straight([Math.sin(2), 0, -Math.cos(2)]) };
/** Of a stand's tufts, the middle one and those at the corners. */
const FIVE = TUFTS.filter((_, i) => i % 2 === 0);

for (const [a, first] of Object.entries(PATHS)) for (const [b, second] of Object.entries(PATHS)) for (const [c, third] of Object.entries(PATHS)) {
  test(`three karts, one going ${a}, one ${b} and one ${c}: none lifts a tuft that is down, nor turns it over`, () => {
    for (const [then, last, stays] of [[0.3, 0.6, 1.2], [1.1, 2.2, 1.2], [1.5, 4, 2.79], [2.7, 5.4, 1.2], [3.5, 5.7, 2.79]]) {
      watch([[first, 1], [second, 1 + then], [third, 1 + last]], stays, 0.5, FIVE);
    }
  });
}

for (const from of [2.6, 3.1, 3.6, 4.1]) {
  test(`a third kart ${from} to ${from + 0.4} s after the first, whose lane is getting up, lifts nothing and turns nothing over`, () => {
    // The first two go side by side. The third may be in the stand already when the first one's lane comes free, and
    // what is beside it then drops at once.
    for (let last = from; last < from + 0.45; last += 0.1) watch([[straight(NORTH), 1], [straight(NORTH, [0.6, 0, 0]), 2.5], [straight(EAST), 1 + last]], 2.79, 1.3, FIVE);
  });
}

test("a lane that has long been upright no longer says which way a tuft lies", () => {
  // The third kart gets the first one's lane, so what the second one left is all there is to forget.
  const s = stand(), way = (turn) => [Math.sin(turn), 0, -Math.cos(turn)];
  pass(s, straight(way(1.2)), pass(s, straight(way(0)), 1));
  const now = pass(s, straight(way(2)), 20);
  expect(s.told.length).toBe(2);
  const { over, way: lies } = s.tuft([0, 0, 0], now);
  expect(over).toBe(1);
  expect(turned(lies, way(2))).toBeCloseTo(1, 5);
});

test("a stand stands again and is forgotten, and goes down the new way next time", () => {
  const s = stand();
  const first = pass(s, straight(NORTH), 1);
  forgetStands(s.known, first + UPRIGHT - 0.5);
  expect(s.known.size).toBe(1);
  forgetStands(s.known, first + UPRIGHT + 0.1);
  expect(s.known.size).toBe(0);
  expect(s.over([0, 0, 0], first + UPRIGHT, 2.8)).toBeCloseTo(0, 2);
  const now = pass(s, straight(EAST), first + UPRIGHT + 1);
  expect(s.tuft([0.9, 0, 0], now)).toEqual({ over: 1, way: EAST });
});

/**
 * A field of stands, each its own way round, size and time lying, with a kart driven through it at 5 m/s, its bend
 * worked out from its way tick by tick, as in the game: of the tufts right under the kart, the share that still
 * stands, and of those that are down, the share well outside its lane.
 */
function field(path, metres) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all: any[] = [];
  for (let x = -8; x < 8; x += 1.118) for (let z = -8; z < 8; z += 1.118) {
    const place = [x + random() * 0.8 - 0.4, 0, z + random() * 0.8 - 0.4], turn = random() * 6.28, size = 0.85 + random() * 0.35;
    const c = Math.cos(turn) * size, s = Math.sin(turn) * size;
    const feet = TUFTS.map(([a, , b]) => [place[0] + c * a + s * b, 0, place[2] - s * a + c * b]);
    all.push({ plant: all.length + 1, place, feet, stays: 1.2 + 1.6 * random(), told: [] });
  }
  const known = new Map(), been: any[] = [];
  let under = 0, standing = 0, down = 0, outside = 0;
  let kart: any;
  for (let d = 0, now = 1, tick = 0; d < metres; d += 5 * DT, now += DT, tick++) {
    const { at, way } = path(d);
    kart = moverOf(at, [way[0] * 5, 0, way[2] * 5], kart, DT);
    // Newest first: what is down is mostly near where the kart is, or half a metre and a metre ahead of there.
    if (tick % 2 === 0) been.unshift([at[0] + way[0], at[2] + way[2]], [at[0] + way[0] * 0.5, at[2] + way[2] * 0.5], [at[0], at[2]]);
    if (tick % 30 === 0) forgetStands(known, now);
    const near = all.filter(({ place }) => Math.hypot(place[0] - at[0], place[2] - at[2]) <= REACH + SPREAD);
    for (const t of driveThrough(known, near, kart, now, REACH, WIDTH, SPREAD)) {
      for (const n of t.plants) {
        const s = all[n - 1];
        s.told[t.lane] = { ...s.told[t.lane], time: now, ...t.line, ...(t.began && { began: now }) };
      }
    }
    if (tick % 3 === 0) for (const { feet, told, stays } of near) for (const foot of feet) {
      const { over } = tuftLying(told, foot, now, stays, REACH, WIDTH);
      const on = [foot[0] - at[0], foot[2] - at[2]];
      if (Math.abs(on[0] * way[0] + on[1] * way[2]) < 0.7 && Math.abs(on[0] * way[2] - on[1] * way[0]) < 0.5) {
        under++;
        if (over < 0.8) standing++;
      }
      if (over > 0.5) {
        down++;
        if (!been.some(([x, z]) => Math.hypot(x - foot[0], z - foot[2]) < WIDTH / 2 + 0.4)) outside++;
      }
    }
  }
  expect(under).toBeGreaterThan(200);
  return { standing: standing / under, outside: outside / down };
}

// The kart's own tightest circle is about 2.5 m.
for (const radius of [2.5, 4, 6]) for (const [hand, side] of [["left", 1], ["right", -1]] as const) {
  test(`a kart going round a ${radius} m circle to the ${hand} leaves next to nothing standing under it, and a lane as wide as itself`, () => {
    const circle = (d) => ({
      at: [side * radius * Math.cos(d / radius), 0, -radius * Math.sin(d / radius)],
      way: [-side * Math.sin(d / radius), 0, -Math.cos(d / radius)],
    });
    const { standing, outside } = field(circle, 25);
    // It starts all at once in the middle of the bend, so a few stand at first.
    expect(standing).toBeLessThan(0.06);
    expect(outside).toBeLessThan(0.04);
  });
}

test("a kart that weaves leaves next to nothing standing under it", () => {
  const k = (2 * Math.PI) / 14;
  const weave = (d) => {
    const slope = 2 * k * Math.cos(k * d), long = Math.hypot(1, slope);
    return { at: [2 * Math.sin(k * d), 0, 7 - d], way: [slope / long, 0, -1 / long] };
  };
  const { standing, outside } = field(weave, 14);
  expect(standing).toBeLessThan(0.03);
  expect(outside).toBeLessThan(0.04);
});

test("a kart that swings from lock to lock leaves next to nothing standing under it", () => {
  // Its bend goes from .35 one way to .35 the other, every five metres, about as a kart's wheels take to turn.
  const steps: any[] = [];
  let x = 0, z = 7, turn = 0.7;
  for (let d = 0; d < 26; d += 0.01) {
    steps.push({ at: [x, 0, z], way: [-Math.sin(turn), 0, -Math.cos(turn)] });
    turn += Math.max(-0.35, Math.min(0.35, 0.7 * Math.sin((2 * Math.PI * (d + 2.5)) / 10))) * 0.01;
    x -= Math.sin(turn) * 0.01;
    z -= Math.cos(turn) * 0.01;
  }
  const { standing, outside } = field((d) => steps[Math.round(d / 0.01)], 20);
  expect(standing).toBeLessThan(0.05);
  expect(outside).toBeLessThan(0.04);
});

test("a kart that comes while a stand is still springing up doesn't turn its tufts over", () => {
  // The longest a stand stays down, and four tenths of a second into its rising.
  const s = stand(), stays = 2.8;
  const now = pass(s, straight(NORTH), 1) + stays + 0.4 - (4 - REACH) / SPEED;
  pass(s, straight(EAST), now, (t) => {
    if (Math.abs(s.over([0, 0, 0], t, stays)) > 0.1) expect(turned(s.tuft([0, 0, 0], t, stays).way, NORTH)).toBeGreaterThan(0.99);
  });
  expect(s.over([0, 0, 0], now + 2 * AT, stays)).toBeGreaterThan(0.95);
});
