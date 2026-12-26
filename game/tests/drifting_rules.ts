// The rules of what drifts in the air (systems/drifting_rules.ts, data/air.ts), without a game: what is out when, how
// many are born, and where. The same in a running game is tests/drifting.ts.
import { KINDS, REGIONS } from "../data/air";
import { WEATHERS } from "../systems/weathers";
import { bornIn, busier, gustAt, luckFrom, placeFor, shareAt, shareOf, upTo } from "../systems/drifting_rules";

const FAIR = { region: "Home Farm", sun: 20, weather: "Clear", wind: 5 };
const DUSK = { ...FAIR, sun: -6 };
const out = (air) => Object.keys(KINDS).filter((kind) => shareOf(kind, air) > 0);

test("a share runs straight between its points and is flat past the ends", () => {
  const points = [[0, 0], [10, 1], [20, 0.5]];
  expect([-5, 0, 5, 10, 15, 20, 99].map((x) => shareAt(points, x))).toEqual([0, 0, 0.5, 1, 0.75, 0.5, 0.5]);
  expect(shareAt([[3, 0.4]], 7)).toBe(0.4);
});

test("by day there is pollen, seeds, leaves and straw; at dusk and all night only fireflies", () => {
  expect(out(FAIR)).toEqual(["pollen", "seeds", "leaves", "straw"]);
  expect(shareOf("pollen", FAIR)).toBe(1);
  expect(out(DUSK)).toEqual(["fireflies"]);
  expect(shareOf("fireflies", DUSK)).toBe(1);
  expect(out({ ...FAIR, sun: -60 })).toEqual(["fireflies"]);
});

test("rain clears all but a few leaves, snow everything, and cloud thins the pollen", () => {
  expect(out({ ...FAIR, weather: "Rain" })).toEqual(["leaves"]);
  expect(out({ ...DUSK, weather: "Rain" })).toEqual([]);
  expect([out({ ...FAIR, weather: "Snow" }), out({ ...DUSK, weather: "Snow" })]).toEqual([[], []]);
  expect(shareOf("pollen", { ...FAIR, weather: "Overcast" })).toBeLessThan(0.5);
});

test("more wind means more leaves and straw, still air none, and a gale thins the pollen", () => {
  for (const kind of ["leaves", "straw"]) {
    const by = [0, 5, 10, 15].map((wind) => shareOf(kind, { ...FAIR, wind }));
    expect(by[0]).toBe(0);
    expect(by[1]).toBeGreaterThan(0);
    expect(by[2]).toBeGreaterThan(by[1]);
    expect(by[3]).toBeGreaterThan(by[2]);
  }
  expect(shareOf("pollen", { ...FAIR, wind: 20 })).toBeLessThan(0.5);
});

test("a region has its own mix, there is less between regions, and none in one the data doesn't have", () => {
  const between = shareOf("pollen", { ...FAIR, region: "" });
  expect(between).toBeGreaterThan(0);
  expect(between).toBeLessThan(shareOf("pollen", FAIR));
  expect(shareOf("straw", { ...FAIR, region: "" })).toBe(0);
  expect(out({ ...FAIR, region: "Nowhere Yet" })).toEqual([]);
  expect(shareOf("bats", FAIR)).toBe(0);
});

test("the data names only real weathers and kinds, its points are in order and its shares are 0 to 1", () => {
  const weathers = WEATHERS.map((w) => w.name);
  for (const [name, k] of Object.entries(KINDS)) {
    for (const w of Object.keys(k.weather)) expect([name, weathers.includes(w)]).toEqual([name, true]);
    for (const points of [k.sun, k.wind]) {
      expect([name, points.every(([x], i) => i === 0 || x > points[i - 1][0])]).toEqual([name, true]);
      expect([name, points.every(([, s]) => s >= 0 && s <= 1)]).toEqual([name, true]);
    }
    expect([name, k.near < k.far && k.low < k.high]).toEqual([name, true]);
  }
  for (const mix of Object.values(REGIONS)) for (const [kind, s] of Object.entries(mix)) expect([kind, kind in KINDS && s >= 0 && s <= 1]).toEqual([kind, true]);
});

test("gusts swell round the usual wind and never blow backwards; a steady wind has none", () => {
  const over = [...Array(2000).keys()].map((i) => gustAt(i / 10, 1));
  expect(over.reduce((a, b) => a + b) / over.length).toBeCloseTo(1, 1);
  expect(Math.min(...over)).toBeGreaterThan(0);
  expect(Math.max(...over)).toBeGreaterThan(2);
  expect(gustAt(7, 0)).toBe(1);
});

test("over a second as many are born as the rate says, and the same moment always gives the same luck", () => {
  for (const kind of ["pollen", "seeds"]) {
    let n = 0;
    // An emitter's turn is every sixth tick.
    for (let i = 1; i <= 1000; i++) n += bornIn(KINDS[kind].rate, 6 / 60, luckFrom((i * 6) / 60, kind)());
    expect(Math.abs(n / 100 / KINDS[kind].rate - 1)).toBeLessThan(0.15);
  }
  const three = (t, kind) => { const luck = luckFrom(t, kind); return [luck(), luck(), luck()]; };
  expect(three(4.5, "straw")).toEqual(three(4.5, "straw"));
  expect(three(4.5, "straw")).not.toEqual(three(4.5, "leaves"));
  expect([busier(0), busier(7), busier(200)]).toEqual([1, 2, 4]);
});

test("they are born ahead of the camera, across the picture, and further on at speed", () => {
  for (const speed of [-5, 0, 25]) for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
    const [x, z] = placeFor("pollen", [100, 5, 200], [1, 0], speed, a, b);
    expect(x - 100).toBeGreaterThanOrEqual(KINDS.pollen.near - 1e-9);
    if (b === 0.5) expect(z).toBeCloseTo(200, 6);
  }
  const wide = [0, 1].map((b) => placeFor("pollen", [0, 0, 0], [0, -1], 0, 1, b)[0]);
  expect(wide[0]).toBeLessThan(-10);
  expect(wide[1]).toBeCloseTo(-wide[0], 6);
  // Not down the middle, however near the draw is to it.
  for (const b of [0.499, 0.501]) expect(Math.abs(placeFor("leaves", [0, 0, 0], [0, -1], 20, 1, b)[0])).toBeGreaterThanOrEqual(KINDS.leaves.clear);
  const nearest = (speed) => -placeFor("pollen", [0, 0, 0], [0, -1], speed, 0, 0.5)[1];
  expect(nearest(25)).toBeGreaterThan(nearest(0) + 10);
});

test("an emitter is turned so its up is the way it blows", () => {
  const long = Math.hypot(0.6, 0.2, 0.5);
  const way = [0.6 / long, 0.2 / long, 0.5 / long];
  const [x, y, z, w] = upTo(way);
  // Y turned by the quaternion.
  const up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  up.forEach((v, i) => expect(v).toBeCloseTo(way[i], 6));
});
