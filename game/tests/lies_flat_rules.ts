// The rules of plants that lie down under a kart (systems/lies_flat_rules.ts), without a game: who goes down, and
// that nothing a kart does lifts a plant that is down. `lie` is what materials/plant.material.wgsl draws from it.
import { UPRIGHT, driveOver, forget, moverOf, pushed, sameKart } from "../systems/lies_flat_rules";

const REACH = 1.5, WIDTH = 1.3, DT = 1 / 60;
const NORTH = [0, 0, -1], SOUTH = [0, 0, 1], EAST = [1, 0, 0];

/** One plant at the origin, one just inside the lane's edge, one just outside it. */
const ROW = [{ plant: 1, place: [0, 0, 0] }, { plant: 2, place: [0.64, 0, 0] }, { plant: 3, place: [0.66, 0, 0] }];

/** A field as the game has it, and what its plants were told: `told` is only ever written by a telling. */
function field(plants = ROW) {
  const hits = new Map(), told = new Map();
  return {
    hits, told,
    drive(at, way, now) {
      const near = plants.filter(({ place }) => Math.hypot(place[0] - at[0], place[2] - at[2]) <= REACH);
      const tellings = driveOver(hits, near, { at, way }, now, REACH, WIDTH);
      for (const t of tellings) {
        for (const p of t.plants) told.set(p, { ...told.get(p), time: now, ...(t.from && { from: t.from }), ...(t.way && { way: t.way }) });
      }
      return tellings;
    },
    /** How far over a plant is drawn, 0 to 1, for one that lies `stays` seconds. */
    lie(plant, now, stays = 1.2) {
      const t = told.get(plant);
      if (t === undefined) return 0;
      const rise = now - t.time - stays;
      if (rise > 2.5) return 0;
      const place = plants.find((p) => p.plant === plant).place;
      return pushed(place, t.from, t.way, REACH) * (rise < 0 ? 1 : Math.exp(-3 * rise) * Math.cos(7 * rise));
    },
  };
}
/** Drives a kart straight over the origin at 12 m/s from 3 m before it to 3 m past, telling `each` of every tick. Answers the time it ends. */
function pass(f, way, start, each = (_now) => {}, speed = 12) {
  let now = start;
  for (let d = -3; d <= 3; d += speed * DT) {
    now += DT;
    f.drive([way[0] * d, 0, way[2] * d], way, now);
    each(now);
  }
  return now;
}

test("plants in a kart's lane go down, and one just outside it doesn't", () => {
  const f = field();
  const now = pass(f, NORTH, 1);
  expect([1, 2, 3].map((p) => f.lie(p, now))).toEqual([1, 1, 0]);
  expect(f.told.has(3)).toBe(false);
});

test("a kart standing still, or only dropping, puts nothing down, and one on the move goes one long along the ground", () => {
  expect(moverOf([1, 2, 3], [0, 0, 0], undefined, 1 / 60)).toBe(null);
  expect(moverOf([1, 2, 3], [0.3, -4, 0.3], undefined, 1 / 60)).toBe(null);
  expect(moverOf([1, 2, 3], [0, 5, -8], undefined, 1 / 60)).toEqual({ at: [1, 2, 3], way: [0, 0, -1], bend: 0 });
});

test("a kart is known again by where it was a tick ago, and one put somewhere else is a new one", () => {
  const were = [[0, 0, 0], [1.4, 0, 0]].map((at) => moverOf(at, [0, 0, -9], undefined, 1 / 60)!);
  expect(sameKart([0.1, 0, -0.5], were)).toBe(were[0]);
  expect(sameKart([1.3, 0, -0.5], were)).toBe(were[1]);
  expect(sameKart([30, 0, 0], were)).toBe(undefined);
});

test("a kart's bend is its path's, both ways round, and no tighter than a circle of 2 m", () => {
  // `metres` along a circle at 6 m/s, tick by tick.
  const round = (bend, metres) => {
    let is: any;
    for (let d = 0; d < metres; d += 0.1) is = moverOf([0, 0, 0], [-6 * Math.sin(bend * d), 0, -6 * Math.cos(bend * d)], is, 1 / 60);
    return is.bend;
  };
  expect(round(0, 3)).toBeCloseTo(0, 5);
  expect(round(0.4, 3)).toBeCloseTo(0.4, 3);
  expect(round(-0.25, 3)).toBeCloseTo(-0.25, 3);
  expect(round(3, 3)).toBeCloseTo(0.5, 3);
  // Within a metre and a half of turning in it is most of the way there.
  expect(round(0.4, 1.5)).toBeGreaterThan(0.38);
});

test("a plant goes over as the kart comes, not before it is in reach", () => {
  const f = field();
  let last = 0;
  pass(f, NORTH, 1, (now) => {
    expect(f.lie(1, now)).toBeGreaterThanOrEqual(last);
    last = f.lie(1, now);
  });
  expect(pushed([0, 0, 0], [0, 0, 1.5], NORTH, REACH)).toBe(0);
  expect(pushed([0, 0, 0], [0, 0, 0.75], NORTH, REACH)).toBe(1);
});

for (const [name, way] of [["the same way", NORTH], ["back the other way", SOUTH], ["across", EAST]] as const) {
  test(`a second kart going ${name} never lifts a plant that is down, nor turns it over`, () => {
    for (const later of [0.1, 0.5, 1]) {
      const f = field();
      const first = pass(f, NORTH, 1);
      const lay = f.told.get(1).way;
      let over = false;
      const end = pass(f, way, first - 0.25 + later, (now) => {
        // Down until it would have risen by itself, and down again from when the second kart is at its foot.
        if (now < f.told.get(1).time + 1.2) expect(f.lie(1, now)).toBe(1);
        expect(f.told.get(1).way).toEqual(lay);
        over = over || f.told.get(1).time > first;
      });
      expect(over).toBe(true);
      expect(f.lie(1, end)).toBe(1);
    }
  });
}

test("a plant getting up again rises as it would have until the next kart is at its foot", () => {
  const f = field(), g = field();
  const first = pass(f, NORTH, 1);
  pass(g, NORTH, 1);
  let down = false;
  pass(f, SOUTH, first + 1.2, (now) => {
    down = down || f.lie(1, now) === 1;
    if (!down) expect(f.lie(1, now)).toBe(g.lie(1, now));
    else expect(f.lie(1, now)).toBe(1);
  });
  expect(down).toBe(true);
});

test("a plant half down before one kart goes on down that way when another comes from elsewhere", () => {
  const f = field();
  f.drive([0, 0, 1.1], NORTH, 1);
  const half = f.lie(1, 1);
  expect(half).toBeGreaterThan(0.1);
  expect(half).toBeLessThan(0.9);
  let last = half;
  pass(f, SOUTH, 1, (now) => {
    expect(f.lie(1, now)).toBeGreaterThanOrEqual(last);
    last = f.lie(1, now);
  });
  expect(last).toBe(1);
  expect(f.told.get(1).way).toEqual(NORTH);
});

test("a plant half down before one kart is left as it is by another that is further off, whichever way it comes", () => {
  for (const [at, way] of [[[0, 0, 1.3], NORTH], [[0, 0, -1.1], SOUTH], [[-1.1, 0, 0], EAST]] as const) {
    const f = field();
    f.drive([0, 0, 1.1], NORTH, 1);
    const was = { ...f.told.get(1) };
    f.drive(at, way, 1 + DT);
    expect(f.told.get(1)).toEqual(was);
  }
});

test("two karts in one field put down their own lanes", () => {
  const f = field([{ plant: 1, place: [0, 0, 0] }, { plant: 2, place: [2, 0, 0] }, { plant: 3, place: [4, 0, 0] }]);
  f.drive([0, 0, 0], NORTH, 1);
  f.drive([4, 0, 0], SOUTH, 1);
  expect([1, 2, 3].map((p) => f.lie(p, 1))).toEqual([1, 0, 1]);
  expect(f.told.get(1).way).toEqual(NORTH);
  expect(f.told.get(3).way).toEqual(SOUTH);
});

test("one kart across two fields puts down its lane in both, each remembering its own plants", () => {
  const a = field([{ plant: 1, place: [-0.4, 0, 0] }]), b = field([{ plant: 1, place: [0.4, 0, 0] }]);
  for (const f of [a, b]) f.drive([0, 0, 0], NORTH, 1);
  expect([a.lie(1, 1), b.lie(1, 1)]).toEqual([1, 1]);
  expect([a.hits.size, b.hits.size]).toEqual([1, 1]);
});

test("a plant stands again and is forgotten, and goes down the new way next time", () => {
  const f = field();
  const first = pass(f, NORTH, 1);
  forget(f.hits, first + UPRIGHT - 0.5);
  expect(f.hits.size).toBe(2);
  forget(f.hits, first + UPRIGHT + 0.1);
  expect(f.hits.size).toBe(0);
  // The longest any plant stays down: it is upright by then.
  expect(f.lie(1, first + UPRIGHT + 0.1, 2.8)).toBe(0);
  pass(f, EAST, first + 6);
  expect(f.told.get(1).way).toEqual(EAST);
});
