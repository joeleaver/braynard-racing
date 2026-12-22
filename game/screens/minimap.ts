// The free-roam HUD's two extras, each off until switched on in Settings (Design, "The HUD"): the minimap,
// bottom left, and your speed, bottom right (above the radio's card while that shows). The minimap is a round window on the county map's own sheet
// (data/map.ts), north up like the map, with you in the middle, the route's breadcrumbs, your waypoint
// (held at the edge while it's further off) and the other players near you.
import { box, circle, image, path, styles, svg } from "@pw/ui";
import { numerals, NUMERAL_CSS } from "../data/hud";
import { SHEET, unpackCrumbs } from "../data/map";
import { heldOn, MINI, sheetBehind, spotOn } from "../data/minimap";
import { isOn } from "../data/options";

styles(`
${NUMERAL_CSS}
.mini { position: relative; width: ${MINI.px}px; height: ${MINI.px}px; border-radius: ${MINI.px / 2}px; box-shadow: 0 0 0 5px #C9CED1, 0 0 0 9px #3A1E08, 0 7px 0 9px #3A1E08; }
.miniglass { position: absolute; left: 0; top: 0; width: 100%; height: 100%; border-radius: ${MINI.px / 2}px; overflow: hidden; background: #7EBA60; }
.minisheet { position: absolute; }
.miniat { position: absolute; width: 0; height: 0; }
.minicrumb { position: absolute; left: -4px; top: -4px; width: 8px; height: 8px; border-radius: 4px; background: #FFC531; box-shadow: 0 0 0 1.5px #1D4426; }
.miniother { position: absolute; left: -8px; top: -8px; width: 16px; height: 16px; border-radius: 8px; background: #7DB8FF; border: 3px solid #FFF8E7; }
.minipin { position: absolute; left: -13px; top: -28px; width: 26px; height: 30px; }
.minime { position: absolute; left: -18px; top: -18px; width: 36px; height: 36px; }
.speedo.above { margin-bottom: 140px; }
.speedo { display: flex; flex-direction: row; align-items: flex-end; gap: 8px; }
`);

const V = pw.component("map_view");
const f = Object.fromEntries(["on", "open", "atX", "atZ", "heading", "speed", "wpOn", "wpX", "wpZ"].map((n) => [n, V.property(n)]));
const near = V.text("near");
const S = pw.component("seat");
const [opts, menuOpen, gateDone, radioShow] = ["opts", "menuOpen", "gateDone", "radioShow"].map((n) => S.property(n));
const player = pw.field("controls", "player");
const sheet = pw.image(SHEET.image);
const draw = numerals();
const INK = "#3A1E08";

/** The viewer's card while they drive with this option on, or undefined. */
function driving(seat, objects, option) {
  const me = objects.find((o) => o.get(player) === seat.player);
  return me !== undefined && me.get(f.on) === 1 && me.get(f.open) !== 1 && me.get(menuOpen) !== 1 && me.get(gateDone) === 1 && isOn(me.get(opts), option) ? me : undefined;
}
const at = (s, what) => box({ class: "miniat", style: `left: ${s.left}px; top: ${s.top}px` }, [what]);

pw.screen("minimap", { includeComponents: [V], anchor: "bottom-left", margin: 40 }, ({ seat, objects }) => {
  const me = driving(seat, objects, "minimap");
  if (me === undefined) return [];
  const x = me.get(f.atX);
  const z = me.get(f.atZ);
  const back = sheetBehind(x, z);
  const marks = unpackCrumbs(me.get(near)).map(([cx, cz]) => spotOn(cx, cz, x, z)).filter((s) => s.inside).map((s) => at(s, box({ class: "minicrumb" }, [])));
  for (const o of objects) {
    if (o === me || o.get(f.on) !== 1) continue;
    const s = spotOn(o.get(f.atX), o.get(f.atZ), x, z);
    if (s.inside) marks.push(at(s, box({ class: "miniother" }, [])));
  }
  if (me.get(f.wpOn) === 1) marks.push(at(heldOn(me.get(f.wpX), me.get(f.wpZ), x, z), box({ class: "minipin" }, [
    svg({ width: 26, height: 30, viewBox: "0 0 24 28" }, [
      path({ d: "M12 26C5 17 3 14 3 10a9 9 0 0 1 18 0c0 4-2 7-9 16z", fill: "#FFC531", stroke: INK, strokeWidth: 2.2, strokeLinejoin: "round" }),
      circle({ cx: 12, cy: 10, r: 3.5, fill: INK }),
    ]),
  ])));
  marks.push(at(spotOn(x, z, x, z), box({ class: "minime", style: `transform: rotate(${Math.round(me.get(f.heading))}deg)` }, [
    svg({ width: 36, height: 36, viewBox: "0 0 36 36" }, [path({ d: "M18 3l11 28-11-7-11 7z", fill: "#D63B2F", stroke: "#FFF8E7", strokeWidth: 3, strokeLinejoin: "round" })]),
  ])));
  return box({ class: "mini" }, [
    box({ class: "miniglass" }, [image(sheet, { class: "minisheet", style: `left: ${back.left}px; top: ${back.top}px; width: ${back.size}px; height: ${back.size}px` }), ...marks]),
  ]);
});

pw.screen("speed", { includeComponents: [V], anchor: "bottom-right", margin: 40 }, ({ seat, objects }) => {
  const me = driving(seat, objects, "showSpeed");
  if (me === undefined) return [];
  const mph = isOn(me.get(opts), "mph");
  return box({ class: me.get(radioShow) > 0 ? "speedo above" : "speedo" }, [draw(`${Math.round(me.get(f.speed) * (mph ? 2.23694 : 3.6))}`, "gold", 84), draw(mph ? "mph" : "km/h", "cream", 36, 1)]);
});
