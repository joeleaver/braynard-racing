// Where things go on the minimap (data/minimap.ts), and the packed breadcrumbs it draws (data/map.ts).
import { SHEET, packCrumbs, unpackCrumbs } from "../data/map";
import { MINI, heldOn, sheetBehind, spotOn } from "../data/minimap";

const close = (a, b, within = 0.01) => expect(Math.abs(a - b)).toBeLessThan(within);
const mid = MINI.px / 2;

test("you are in the middle, north up", () => {
  const me = spotOn(100, -50, 100, -50);
  close(me.left, mid);
  close(me.top, mid);
  const north = spotOn(100, -150, 100, -50);
  close(north.left, mid);
  expect(north.top).toBeLessThan(mid);
  expect(spotOn(200, -50, 100, -50).left).toBeGreaterThan(mid);
});

test("the sheet lies under the marks", () => {
  // The same spot, by way of the sheet's own corner.
  const back = sheetBehind(100, -50);
  const s = spotOn(140, 20, 100, -50);
  close(back.left + ((140 - SHEET.x0) / SHEET.size) * back.size, s.left);
  close(back.top + ((20 - SHEET.z0) / SHEET.size) * back.size, s.top);
});

test("what's further off than the window is held at its edge, the way to it", () => {
  expect(spotOn(100 + MINI.across, -50, 100, -50).inside).toBe(false);
  const s = heldOn(100 + 3000, -50, 100, -50);
  close(s.top, mid);
  expect(s.left).toBeGreaterThan(mid);
  expect(s.left).toBeLessThan(MINI.px);
  const near = heldOn(110, -50, 100, -50);
  close(near.left, spotOn(110, -50, 100, -50).left);
});

test("packed breadcrumbs come back where they were", () => {
  const spots = [[-800, -800], [0, 0], [612.3, -77.7], [1200, 1200]];
  unpackCrumbs(packCrumbs(spots)).forEach(([x, z], i) => {
    close(x, spots[i][0], 0.3);
    close(z, spots[i][1], 0.3);
  });
});
