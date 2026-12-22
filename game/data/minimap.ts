// Where things go on the minimap (screens/minimap.ts): a round window on the county map's sheet with you
// in the middle, north up like the county map. Pure, so the tests read it (tests/minimap.ts).
import { SHEET } from "./map";

/** How wide it is on screen, in pixels, and how much of the county it shows, in metres. */
export const MINI = { px: 230, across: 360 };
const SCALE = MINI.px / MINI.across;
/** Marks held at the edge sit this far inside it, in pixels. */
const INSET = 16;

/** The sheet's place behind the window with [x, z] in the middle, in pixels: { left, top, size }. */
export function sheetBehind(x, z) {
  return { left: MINI.px / 2 - (x - SHEET.x0) * SCALE, top: MINI.px / 2 - (z - SHEET.z0) * SCALE, size: SHEET.size * SCALE };
}

/** Where [x, z] shows with [atX, atZ] in the middle, in pixels from the top left, and whether it's inside the window. */
export function spotOn(x, z, atX, atZ) {
  const dx = (x - atX) * SCALE;
  const dz = (z - atZ) * SCALE;
  return { left: MINI.px / 2 + dx, top: MINI.px / 2 + dz, inside: Math.hypot(dx, dz) <= MINI.px / 2 };
}

/** As spotOn, but what lies outside is held at the window's edge, the way to it. */
export function heldOn(x, z, atX, atZ) {
  const s = spotOn(x, z, atX, atZ);
  const mid = MINI.px / 2;
  const most = mid - INSET;
  const d = Math.hypot(s.left - mid, s.top - mid);
  if (d <= most) return s;
  return { left: mid + ((s.left - mid) * most) / d, top: mid + ((s.top - mid) * most) / d, inside: s.inside };
}
