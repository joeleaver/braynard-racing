// The rules of the karts' lamps (systems/headlight_rules.ts), without a game: when they are lit, who has the last word,
// and how bright a beam is and how it dips. The game with the rules in it is tests/headlights.ts.
import { AUTO, DAWN, DIP, DIPPED, DUSK, FOG_OFF, FOG_ON, LIFT, KEPT_OFF, KEPT_ON, RIVAL, STRAGGLE, against, dip, heard, switched, tail, wanted } from "../systems/headlight_rules";
import type { LampSky } from "../systems/headlight_rules";

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
const at = (sunHeight: number, fog = 0, falls = "", hour = 12): LampSky => ({ hour, sunHeight, air: { fog, falls } });

test("the lamps are off by day, on by night, and off in a scene with no time of day", () => {
  for (const n of EIGHT) {
    expect(wanted(at(50), n, false)).toBe(false);
    expect(wanted(at(50), n, true)).toBe(false);
    expect(wanted(at(-40), n, false)).toBe(true);
    expect(wanted(at(-40, 0, "", -1), n, true)).toBe(false);
  }
});

test("they come on one after another as the sun goes down, and go off as it comes up, each changing once", () => {
  const came: number[] = [];
  for (const n of EIGHT) {
    let lit = false, changes = 0;
    const move = (sun: number): void => {
      const now = wanted(at(sun), n, lit);
      if (now !== lit) {
        changes++;
        if (now) came.push(sun);
      }
      lit = now;
    };
    for (let sun = 10; sun > -10; sun -= 0.05) move(sun);
    expect(lit).toBe(true);
    for (let sun = -10; sun < 10; sun += 0.05) move(sun);
    expect(lit).toBe(false);
    expect(changes).toBe(2);
  }
  expect(new Set(came.map((sun) => sun.toFixed(2))).size).toBe(8);
  expect(Math.max(...came)).toBeLessThan(DUSK);
  expect(Math.min(...came)).toBeGreaterThan(DUSK - STRAGGLE - 0.1);
  expect(DAWN - STRAGGLE).toBeGreaterThan(DUSK);
  // Between the two they stay as they are, so a sun that hangs there doesn't flicker them.
  expect(wanted(at((DUSK + DAWN) / 2), 0, false)).toBe(false);
  expect(wanted(at((DUSK + DAWN) / 2), 0, true)).toBe(true);
});

test("fog and rain bring them on by day, and a fog that comes and goes at the edge does not flicker them", () => {
  expect(wanted(at(50, 0, "rain"), 0, false)).toBe(true);
  expect(wanted(at(50, 0, "snow"), 0, false)).toBe(true);
  expect(wanted(at(50, FOG_ON), 0, false)).toBe(true);
  const between = (FOG_ON + FOG_OFF) / 2;
  expect(wanted(at(50, between), 0, false)).toBe(false);
  expect(wanted(at(50, between), 0, true)).toBe(true);
  expect(wanted(at(50, FOG_OFF - 0.01), 0, true)).toBe(false);
});

test("the player's switch has the last word until the dusk or the dawn agrees with it", () => {
  // Left alone, they do as they want.
  expect(switched(true, AUTO, false, false)).toEqual({ lit: true, by: AUTO });
  // Put on at noon, they stay on; night agrees, and the next morning puts them off.
  let s = switched(false, AUTO, false, true);
  expect(s).toEqual({ lit: true, by: KEPT_ON });
  s = switched(false, s.by, s.lit, false);
  expect(s).toEqual({ lit: true, by: KEPT_ON });
  s = switched(true, s.by, s.lit, false);
  expect(s).toEqual({ lit: true, by: AUTO });
  expect(switched(false, s.by, s.lit, false)).toEqual({ lit: false, by: AUTO });
  // Put off at night, they stay off; morning agrees, and the next night puts them on.
  s = switched(true, AUTO, true, true);
  expect(s).toEqual({ lit: false, by: KEPT_OFF });
  s = switched(false, s.by, s.lit, false);
  expect(s).toEqual({ lit: false, by: AUTO });
  expect(switched(true, s.by, s.lit, false).lit).toBe(true);
  // Pressed twice, it is as it was.
  s = switched(false, KEPT_ON, true, true);
  expect(s).toEqual({ lit: false, by: AUTO });
});

test("a player's word on the lamps goes with them: the game, or the next player, starts from the dusk", () => {
  expect(heard(KEPT_OFF, 1, 1)).toBe(KEPT_OFF);
  expect(heard(KEPT_ON, 3, 3)).toBe(KEPT_ON);
  expect(heard(KEPT_OFF, 0, 1)).toBe(AUTO);
  expect(heard(KEPT_OFF, 0, 0)).toBe(AUTO);
  expect(heard(KEPT_OFF, 2, 1)).toBe(AUTO);
});

test("a rival's beam is there to be seen by, well under a player's", () => {
  expect(RIVAL).toBeGreaterThan(0.2);
  expect(RIVAL).toBeLessThan(0.7);
});

test("a beam shows from dusk and not against the day, lifted while the cameras are stopped down", () => {
  expect(against(50, 10)).toBe(0);
  expect(against(DAWN + 1, 8)).toBe(0);
  expect(against(-40, 0)).toBe(1);
  expect(against(-3, 2)).toBe(4);
  expect(against(0, 9)).toBe(2 ** LIFT);
  // Every lamp that is lit by the dusk throws something.
  expect(against(DUSK, 7)).toBeGreaterThan(1);
});

test("a beam dips for a kart close in front, more the nearer it is, and not for one behind, beside or far ahead", () => {
  expect(dip(0, 0)).toBe(1);
  expect(dip(-5, 0)).toBe(1);
  expect(dip(DIP, 0)).toBe(1);
  expect(dip(3, 8)).toBe(1);
  expect(dip(2.5, 0)).toBeLessThan(0.2);
  expect(dip(2.5, 0)).toBeGreaterThan(DIPPED);
  expect(dip(8, 0)).toBeGreaterThan(dip(4, 0));
  // What falls on the kart in front is much the same at any distance the dip covers.
  const falls = (ahead: number): number => dip(ahead, 0) / ahead ** 2;
  expect(falls(10) / falls(DIP - 1)).toBeLessThan(1.5);
  expect(dip(4, 2)).toBeCloseTo(dip(4, -2), 6);
  // Somebody cutting in, or dropping back past the bumper, fades it: no step anywhere.
  for (let ahead = 0; ahead < DIP + 1; ahead += 0.05) expect(Math.abs(dip(ahead + 0.05, 0) - dip(ahead, 0))).toBeLessThan(0.08);
  for (let side = 0; side < 10; side += 0.05) expect(Math.abs(dip(4, side + 0.05) - dip(4, side))).toBeLessThan(0.06);
});

test("the tail lamps burn low at night and full when braking, day or night", () => {
  expect(tail(false, false)).toBe(0);
  expect(tail(true, false)).toBeGreaterThan(0);
  expect(tail(true, false)).toBeLessThan(0.5);
  expect(tail(true, true)).toBe(1);
  expect(tail(false, true)).toBe(1);
});
