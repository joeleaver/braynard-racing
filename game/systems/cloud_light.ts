// The light from a cloud deck: under cloud the sun is dimmed hard (systems/weathers.ts, `sun`) and the
// Ambient Light with a Cloud Light card (components/sky_lit.ts) gives the flat grey light that comes from the whole sky instead, so the
// shadows go soft as they do on a dull day. It follows the daylight, so the deck darkens through dusk
// and gives nothing at night; on a clear day it is off and the sky lights the shade by itself.
//
// Runs in `act`, after systems/world.ts.
import { daylightShare, sky } from "./world";

const brightness = pw.field("ambient_light", "brightness");

const share = pw.field("cloudLight", "share");

pw.registerSystem("cloud light", { includeComponents: ["ambient_light", "cloudLight"] }, ({ objects }) => {
  // No clock or no Weather card: the card keeps its own brightness.
  if (sky.hour < 0 || sky.weather < 0) return;
  const lit = sky.fill * sky.air.fill * daylightShare(sky.sunHeight);
  for (const o of objects) o.set(brightness, lit * Math.max(0, o.get(share)));
});
