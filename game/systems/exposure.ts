// The cameras open up as the light goes, as an eye does, but not all the way: the night stays dark
// blue and moonlit, still drivable, never a grey day. Every Daylit camera follows the sun's height (the
// Daylight card's day and night exposures), and a little less light under cloud and in fog. The sky's
// own night glow is set here too, once the sun is down.
//
// Runs in `act`, after systems/world.ts.
import { sky } from "./world";

const exposure = pw.field("camera", "exposure");
const night = pw.field("sky", "night");

/** How far toward the day exposure the cameras are, by the sun's height in degrees: they hold the day
 * exposure until the sun is low, open through sunset and the twilight after it, and settle at the night
 * exposure once it is dark. */
const CURVE = [
  [-20, 0],
  [-12, 0.01],
  [-6, 0.08],
  [-3, 0.26],
  [0, 0.55],
  [5, 0.72],
  [12, 0.84],
  [25, 0.95],
  [40, 1],
];
function along(curve: readonly (readonly number[])[], x: number): number {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i];
    if (x <= x1) {
      const [x0, y0] = curve[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return curve[curve.length - 1][1];
}

/** This tick's exposure under a clear sky, which is what the moon and ring are kept in step with (moon.ts). */
export const clearEV = () => sky.nightEV + (sky.dayEV - sky.nightEV) * along(CURVE, sky.sunHeight);

/** This tick's exposure, or null with no Daylight card (the cameras keep their own). */
function ev() {
  if (sky.hour < 0) return null;
  const day = sky.dayEV - sky.air.dull;
  return sky.nightEV + (day - sky.nightEV) * along(CURVE, sky.sunHeight);
}

const offset = pw.field("daylit", "offset");

// Only the cameras with a Daylit card (components/sky_lit.ts): the ones players look through.
pw.registerSystem("exposure", { includeComponents: ["camera", "daylit"] }, ({ objects }) => {
  const e = ev();
  if (e === null) return;
  for (const o of objects) o.set(exposure, e + o.get(offset));
});

pw.registerSystem("night sky", { includeComponents: ["sky"] }, ({ objects }) => {
  if (sky.hour < 0) return;
  for (const o of objects) o.set(night, sky.nightSky);
});
