// The warning behind a player's kart in a race while something homes in on it (Design, "Items"). The rest of the race HUD
// is screens/race.ts, and the mud a pie leaves on the screen is screens/behind_hud.ts.
import { box, path, styles, svg } from "@pw/ui";
import { itemDrawing } from "../data/item_slot";

styles(`
.chased { width: 74px; height: 74px; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; }
.chasedsign { position: absolute; left: 0; top: 0; width: 74px; height: 74px; }
.chaseditem { position: absolute; left: 18px; top: 24px; width: 38px; height: 38px; }
`);

const I = pw.component("kart_items");
const [chaser, chaserIn, chaserYaw] = ["chaser", "chaserIn", "chaserYaw"].map((n) => I.property(n));
const position = pw.vec3("transform", "position");
/** The sign stands this far behind the kart's middle and this high, in metres. */
const BEHIND = 1.9;
const HIGH = 1.1;
const INK = "#3A1E08";

pw.screen("chased", { includeComponents: [pw.component("kart"), I], anchor: "fill" }, ({ seat }) => {
  const kart = seat.objects[0];
  const kind = kart?.get(chaser) ?? 0;
  if (kind === 0) return [];
  const at = kart.get(position), yaw = kart.get(chaserYaw);
  // It flashes, faster at the last.
  const left = kart.get(chaserIn);
  const lit = Math.floor(left * (left < 1 ? 10 : 4)) % 2 === 0;
  return box({ class: "chased", at: [at[0] + Math.sin(yaw) * BEHIND, at[1] + HIGH, at[2] + Math.cos(yaw) * BEHIND] }, [
    box({ class: "chasedsign" }, [svg({ width: 74, height: 74, viewBox: "0 0 74 74" }, [
      path({ d: "M37 5L71 66a4 4 0 0 1-3.500 5h-61A4 4 0 0 1 3 66z", fill: lit ? "#F0604A" : "#FFC531", stroke: INK, strokeWidth: 4, strokeLinejoin: "round" }),
    ])]),
    box({ class: "chaseditem" }, [itemDrawing(kind, 38)]),
  ]);
});
