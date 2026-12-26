// The light from a cloud deck: under cloud the sun is dimmed hard (systems/weathers.ts, `sun`) and the
// Ambient Light with a Cloud Light card (components/sky_lit.ts) gives the flat grey light that comes from the whole sky instead, so the
// shadows go soft as they do on a dull day. It goes down in step with the cameras' exposure and a good deal
// further, so the deck darkens through dusk and leaves a faint glow at night, enough to drive by; on a clear
// day it is off and the sky lights the shade by itself.
//
// Runs in `act`, after systems/world.ts and systems/exposure.ts.
import { clearEV } from "./exposure";
import { sky } from "./world";

const brightness = pw.field("ambient_light", "brightness");

const share = pw.field("cloudLight", "share");

/** The deck's light by the sun's height, on top of what the exposure takes off: all of it by day, down to this
 * share at night, so a wet midnight can still be driven. (On screen the drop is larger: by day the cameras also open
 * up under cloud, `dull` in systems/weathers.ts, and at night they don't.) */
const NIGHT = 0.4;
function look(height: number) {
  const t = Math.max(0, Math.min(1, (height + 8) / 23));
  return NIGHT + (1 - NIGHT) * t * t * (3 - 2 * t);
}

pw.registerSystem("cloud light", { includeComponents: ["ambient_light", "cloudLight"] }, ({ objects }) => {
  // No clock or no Weather card: the card keeps its own brightness.
  if (sky.hour < 0 || sky.weather < 0) return;
  const lit = sky.fill * sky.air.fill * 2 ** (clearEV() - sky.dayEV) * look(sky.sunHeight);
  for (const o of objects) o.set(brightness, lit * Math.max(0, o.get(share)));
});
