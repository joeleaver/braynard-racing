// A stand-in for moonlight (components/moonlight.ts): a dim, cool directional light that rises in the
// east as the sun sets, rides over the night sky opposite where the sun went, and sets as it rises,
// so the night has a light to drive by.
//
// It goes when Playweft's sky bodies land (a real moon that lights the night): delete the Moonlight
// object, components/moonlight.ts and this file together.
//
// Runs in `act`, after systems/world.ts.
import { lightFrom, sky } from "./world";

const M = pw.component("moonlight");
const lux = M.property("lux");
const high = M.property("height");
const intensity = pw.field("light", "intensity");
const rotation = pw.quat("transform", "rotation");
const RAD = Math.PI / 180;

pw.registerSystem("moonlight", { includeComponents: ["moonlight", "light"] }, ({ objects }) => {
  for (const o of objects) {
    if (sky.hour < 0 || sky.nightT <= 0) {
      o.set(intensity, 0);
      continue;
    }
    // Opposite the sun, round the night: up at sunset, highest at midnight, down at sunrise.
    const height = o.get(high) * Math.sin(Math.PI * sky.nightT);
    o.set(rotation, lightFrom(sky.sunCompass + 180, Math.max(1, height)));
    // Faded in through dusk and out before dawn, so it never shines with the sun.
    const share = Math.max(0, Math.min(1, Math.sin(height * RAD) * 4)) * Math.max(0, Math.min(1, -sky.sunHeight / 4));
    o.set(intensity, o.get(lux) * share * sky.air.sun);
  }
});
