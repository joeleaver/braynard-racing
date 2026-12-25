// Mud on a player's own screen (screens/behind_hud.ts): how much is left on the kart they drive, copied to their
// seat, where the screen can read it beside their settings.
//
// Runs in `react`, once systems/items.ts has said whom a pie passed.
import { drivenKart } from "./players";

const mud = pw.field("kart_items", "splat");
const splat = pw.field("seat", "splat");

pw.registerSystem("splats", { phase: "react", includeComponents: ["seat", "controls"] }, ({ objects }) => {
  for (const rig of objects) {
    const left = drivenKart(rig)?.get(mud) ?? 0;
    if (rig.get(splat) !== left) rig.set(splat, left);
  }
});
