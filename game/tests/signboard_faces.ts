// The signs' pictures and lamps without a game: every picture lies on its sheet and on no other's, has a board to go on,
// and the boards of a Braynardshave rhyme are all there. The signs a kart can hit are tests/signboards.ts.
import { BILLBOARDS, BLANK_SIZES, HAND_SIGNS } from "../data/signboard_faces";
import { LAMPS, MODELS, SHEETS, UPRIGHTS } from "../data/signboards";
import type { Face } from "../data/signboards";
import { DAWN, DUSK } from "../systems/headlight_rules";
import type { LampSky } from "../systems/headlight_rules";
import { WARM, signsLit, warmed } from "../systems/sign_lamp_rules";

const faces: [string, Face][] = [...Object.entries<Face>(BILLBOARDS), ...Object.entries<Face>(HAND_SIGNS)];
const at = (sunHeight: number, falls = ""): LampSky => ({ hour: 12, sunHeight, air: { fog: 0, falls } });

test("every picture lies wholly on its sheet, and no two on one sheet overlap", () => {
  for (const [, { rect: [x, y, w, h], sheet }] of faces) {
    expect(Boolean(SHEETS[sheet])).toBe(true);
    expect(Math.min(x, y)).toBeGreaterThan(0);
    expect(Math.min(w, h)).toBeGreaterThan(0);
    expect(Math.max(x + w, y + h)).toBeLessThan(1);
  }
  const over: string[] = [];
  faces.forEach(([a, p], i) => faces.slice(i + 1).forEach(([b, q]) => {
    if (p.sheet !== q.sheet) return;
    const apart = [0, 1].some((k) => p.rect[k] + p.rect[k + 2] <= q.rect[k] || q.rect[k] + q.rect[k + 2] <= p.rect[k]);
    if (!apart) over.push(`${a} on ${b}`);
  }));
  expect(over).toEqual([]);
});

test("every picture has a board: billboards a frame that is solid and lamps, country signs a board of known size", () => {
  for (const face of Object.values(BILLBOARDS)) {
    expect(Boolean(MODELS[face.model])).toBe(true);
    expect(UPRIGHTS[face.model].length).toBeGreaterThan(0);
    expect(LAMPS[face.model]).toBeGreaterThan(0);
  }
  for (const face of Object.values(HAND_SIGNS)) {
    expect(Boolean(MODELS[face.model])).toBe(true);
    expect(Math.min(...BLANK_SIZES[face.model])).toBeGreaterThan(0.3);
  }
});

test("a Braynardshave rhyme is four boards, and one last board serves them all", () => {
  const rhymes = new Map<string, number>();
  for (const name of Object.keys(HAND_SIGNS)) {
    const [, rhyme] = /^shave_(\w+)_\d$/.exec(name) ?? [];
    if (rhyme) rhymes.set(rhyme, (rhymes.get(rhyme) ?? 0) + 1);
  }
  expect(rhymes.size).toBeGreaterThan(2);
  for (const boards of rhymes.values()) expect(boards).toBe(4);
  expect(BLANK_SIZES[HAND_SIGNS.shave_name.model][0]).toBeGreaterThan(BLANK_SIZES.shave[0]);
});

test("the billboards' lamps come on once at dusk, go off once at dawn, and stay out by full day", () => {
  let lit = false, changes = 0;
  const move = (sun: number): void => { const now = signsLit(at(sun), lit); if (now !== lit) changes++; lit = now; };
  for (let sun = 20; sun > -20; sun -= 0.05) move(sun);
  expect(lit).toBe(true);
  for (let sun = -20; sun < 20; sun += 0.05) move(sun);
  expect(lit).toBe(false);
  expect(changes).toBe(2);
  expect(signsLit(at(DUSK - 10), false)).toBe(true);
  expect(signsLit(at(DAWN + 1, "rain"), true)).toBe(false);
});

test("the lamps warm up and cool down over a second and a half, and stop at full and at out", () => {
  let glow = 0;
  for (let t = 0; t < WARM / 2; t += 1 / 60) glow = warmed(glow, true, 1 / 60);
  expect(glow).toBeGreaterThan(0.45);
  expect(glow).toBeLessThan(0.55);
  expect(warmed(glow, true, 10)).toBe(1);
  expect(warmed(glow, false, 10)).toBe(0);
});
