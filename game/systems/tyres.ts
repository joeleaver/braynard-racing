// A drifting kart's tyres let go: a tyre on a kart that is drifting takes its drift grip sideways, and
// its own grip again once the drift ends. The slide that follows is the engine's tyre physics. Fitted
// wheels change the grip by their share (the kart's Kart Build card, systems/kart_build.ts).
import { put } from "./put";

const T = pw.component("tyre");
const kartOf = pw.object("tyre", "kart");
const grip = T.property("grip");
const slideGrip = T.property("slideGrip");
const driftGrip = T.property("driftGrip");
const driftSlideGrip = T.property("driftSlideGrip");
const peak = pw.field("wheel", "sideways_peak_grip");
const slide = pw.field("wheel", "sideways_slide_grip");
const driftDir = pw.field("kart", "driftDir");
const spun = pw.field("kart_items", "spun");
const share = pw.field("kart_build", "grip");

pw.registerSystem("tyres", { includeComponents: ["tyre", "wheel"] }, ({ objects }) => {
  for (const tyre of objects) {
    const kart = tyre.get(kartOf);
    const here = kart !== null && kart.exists;
    // A kart an item has hit slides round on its drift grip too.
    const drifting = here && (kart.get(driftDir) !== 0 || kart.get(spun) > 0);
    const k = here ? kart.get(share) || 1 : 1;
    put(tyre, peak, tyre.get(drifting ? driftGrip : grip) * k);
    put(tyre, slide, tyre.get(drifting ? driftSlideGrip : slideGrip) * k);
  }
});
