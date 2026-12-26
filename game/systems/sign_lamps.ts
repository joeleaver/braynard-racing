// The billboards' lamps: every board's come on together as the sun goes down, sooner in fog or rain, and go off after it
// is up. No real light is lit: the pictures glow by the shared shader value `sign_lamps` (materials/signboard.material.wgsl),
// so a county full of boards costs what one does.
//
// The rules are systems/sign_lamp_rules.ts. Runs in `act`, after the sky. Visual only.
import { signsLit, warmed } from "./sign_lamp_rules";
import { sky } from "./world";

let lit = false;
let glow = 0;
let told = -1;

pw.registerSystem("sign lamps", { includeComponents: ["daylight"] }, ({ objects }) => {
  lit = signsLit(sky, lit);
  glow = warmed(glow, lit, objects.dt);
  if (glow === told) return;
  pw.shaderValues.set("sign_lamps", glow);
  told = glow;
});
