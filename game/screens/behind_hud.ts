// The mud a pie leaves on a player's screen in a race (Design, "Items"), under the HUD. **The file's name matters:** screens
// are drawn in the order of their files' names, each over the one before, so this one's has to come before those
// of the HUD (screens/compass.ts, screens/race.ts).
//
// The mud keeps to the edges: the road ahead, in the middle, always shows. "Softer mud splats" in Settings,
// Accessibility leaves smaller, fainter spots in the corners only.
import { box, path, styles, svg } from "@pw/ui";
import { isOn } from "../data/options";
import { SPLATS, spots } from "../data/splats";

styles(`
.mudscreen { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; overflow: hidden; }
.mudspot { position: absolute; }
`);

const S = pw.component("seat");
const [mud, opts] = ["splat", "opts"].map((n) => S.property(n));
const player = pw.field("controls", "player");

pw.screen("mud", { includeComponents: [S], anchor: "fill" }, ({ seat, objects }) => {
  const me = objects.find((o) => o.get(player) === seat.player);
  const left = me?.get(mud) ?? 0;
  if (left <= 0) return [];
  return box({ class: "mudscreen" }, spots(left, isOn(me.get(opts), "softSplats")).map((s) =>
    box({ class: "mudspot", style: `left: ${s.x}vw; top: ${s.y}vh; width: ${s.size}vh; height: ${s.size}vh; margin-left: ${-s.size / 2}vh; margin-top: ${-s.size / 2}vh; opacity: ${s.opacity.toFixed(2)}` }, [
      svg({ width: "100%", height: "100%", viewBox: "0 0 100 100" }, [
        path({ d: SPLATS[s.shape], fill: "#5B3A22" }),
        path({ d: SPLATS[s.shape], fill: "#7A4A24", transform: "translate(12 9) scale(.72)" }),
      ]),
    ])));
});
