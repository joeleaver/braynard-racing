// When the billboards' lamps are lit and how they warm up (systems/sign_lamps.ts): plain functions, which
// tests/signboard_faces.ts checks without a game.
import { DAWN, wanted } from "./headlight_rules";
import type { LampSky } from "./headlight_rules";

/** How long the lamps take to warm up, in seconds. */
export const WARM = 1.5;

/** Whether the lamps are to be lit, being `lit` now: as the first kart's are, but never by full day. */
export const signsLit = (sky: LampSky, lit: boolean): boolean => sky.sunHeight < DAWN && wanted(sky, 0, lit);

/** How warm the lamps are `dt` seconds on: 0 out, 1 full. */
export const warmed = (glow: number, lit: boolean, dt: number): number =>
  lit ? Math.min(1, glow + dt / WARM) : Math.max(0, glow - dt / WARM);
