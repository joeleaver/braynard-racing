// The top of the free-roam HUD (Design, "The HUD"): the compass strip, and under it the next turn and how
// far your waypoint is. Kept by systems/map.ts; hidden behind the county map, the pause menu and the gate.
// - The strip: the quarter you face in gold and the others small; your waypoint's pin, held at the end when
//   it's behind you; the nearest start arch as a flag; other players as their racers' faces.
// - The next turn: an arrow and how far it is, only when the route leaves the road you're on.
// - The waypoint's name and how far it is by road.
import { box, image, path, circle, styles, svg } from "@pw/ui";
import { far, numerals, NUMERAL_CSS } from "../data/hud";
import { RACERS } from "../data/racers";

styles(`
${NUMERAL_CSS}
.roamtop { display: flex; flex-direction: column; align-items: center; }
.strip { position: relative; width: 580px; height: 54px; border-radius: 27px; background: linear-gradient(180deg, #243027CC, #0E1510E6); box-shadow: inset 0 0 0 2px #FFFFFF33, 0 5px 0 #0007; overflow: hidden; }
.stripat { position: absolute; top: 0; width: 60px; height: 54px; margin-left: -30px; display: flex; align-items: center; justify-content: center; }
.striptick { width: 3px; height: 10px; border-radius: 2px; background: #FFF8E788; }
.stripface { width: 32px; height: 32px; border-radius: 16px; border: 3px solid #7DB8FF; overflow: hidden; }
.stripimg { width: 100%; height: 100%; }
.turnrow { display: flex; flex-direction: row; align-items: center; gap: 14px; margin-top: 14px; }
.turnarrow { width: 58px; height: 58px; filter: drop-shadow(0 3px 0 #3A1E08); }
.torow { display: flex; flex-direction: row; align-items: center; gap: 8px; margin-top: 8px; }
`);

const V = pw.component("map_view");
const f = Object.fromEntries(["on", "open", "heading", "atX", "atZ", "wpOn", "bearing", "dist", "turn", "turnDist", "archOn", "archBearing"].map((n) => [n, V.property(n)]));
const wpName = V.text("wpName");
const S = pw.component("seat");
const [menuOpen, gateDone, racerOf] = ["menuOpen", "gateDone", "racer"].map((n) => S.property(n));
const player = pw.field("controls", "player");
const heads = RACERS.map((r) => pw.image(`${r.name} headshot`));
const draw = numerals();

/** Degrees across the strip. */
const SPAN = 225;
const HALF = SPAN / 2;
/** Marks fade over the last degrees before the ends, and the waypoint is held this far inside them. */
const FADE = 14;
const HOLD = 12;
const QUARTERS = [[0, "N"], [90, "E"], [180, "S"], [270, "W"]];
const TICK = 22.5;

const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const mark = (rel, what, opacity = 1) => box({ class: "stripat", style: `left: ${50 + (rel / SPAN) * 100}%; opacity: ${opacity * Math.max(0, Math.min(1, (HALF - Math.abs(rel)) / FADE))}` }, [what]);

const INK = "#3A1E08";
const flag = () => svg({ width: 30, height: 30, viewBox: "0 0 24 24" }, [path({ d: "M6 22V3h13l-3 4.5 3 4.5H6", fill: "#FFF8E7", stroke: INK, strokeWidth: 2, strokeLinejoin: "round" })]);
const pin = () => svg({ width: 32, height: 36, viewBox: "0 0 24 28" }, [
  path({ d: "M12 26C5 17 3 14 3 10a9 9 0 0 1 18 0c0 4-2 7-9 16z", fill: "#FFC531", stroke: INK, strokeWidth: 2.2, strokeLinejoin: "round" }),
  circle({ cx: 12, cy: 10, r: 3.5, fill: INK }),
]);
/** The arrow for each size of turn, drawn to the right: a bear, a turn, and a turn sharply back. */
const ARROWS = [
  "M6 22V15.5a5 5 0 0 1 1.5-3.5l4.6-4.6L9.3 4.6H19v9.7l-2.8-2.8-4.7 4.7V22z",
  "M7 21V12a4 4 0 0 1 4-4h4V3l7 7-7 7v-5h-3.5v9z",
  "M3 21V9a5.5 5.5 0 0 1 11 0v3.5h4.5L11.7 21 5 12.5h4.5V9a1 1 0 0 0-2 0v12z",
];
const arrow = (turn) =>
  box({ class: "turnarrow", style: turn < 0 ? "transform: scaleX(-1)" : "" }, [
    svg({ width: 58, height: 58, viewBox: "0 0 24 24" }, [path({ d: ARROWS[Math.abs(turn) - 1], fill: "#FFC531", stroke: INK, strokeWidth: 1.8, strokeLinejoin: "round" })]),
  ]);

function strip(me, others) {
  const heading = me.get(f.heading);
  const marks = [];
  const quarters = QUARTERS.map(([deg, letter]) => [wrap(deg - heading), letter]);
  const nearest = Math.min(...quarters.map(([rel]) => Math.abs(rel)));
  const things = [];
  if (me.get(f.archOn) === 1) things.push([me.get(f.archBearing), flag(), 1]);
  for (const o of others) {
    const bearing = wrap((Math.atan2(o.get(f.atX) - me.get(f.atX), me.get(f.atZ) - o.get(f.atZ)) * 180) / Math.PI - heading);
    const head = heads[o.get(racerOf) - 1];
    if (head !== undefined) things.push([bearing, box({ class: "stripface" }, [image(head, { class: "stripimg" })]), 1]);
  }
  if (me.get(f.wpOn) === 1) {
    const b = me.get(f.bearing);
    const held = Math.max(-HALF + HOLD, Math.min(HALF - HOLD, b));
    things.push([held, pin(), held === b ? 1 : 0.6]);
  }
  // Small things give way to what matters: a tick or a letter under a mark isn't drawn.
  const free = (rel, gap) => things.every(([at]) => Math.abs(at - rel) > gap);
  for (let deg = 0; deg < 360; deg += TICK) {
    const rel = wrap(deg - heading);
    if (deg % 90 !== 0 && Math.abs(rel) < HALF && free(rel, 7)) marks.push(mark(rel, box({ class: "striptick" }, [])));
  }
  for (const [rel, letter] of quarters) {
    const facing = Math.abs(rel) === nearest;
    if (Math.abs(rel) < HALF && (facing || free(rel, 9))) marks.push(mark(rel, facing ? draw(letter, "gold", 43) : draw(letter, "cream", 28), facing ? 1 : 0.75));
  }
  for (const [rel, what, opacity] of things) if (Math.abs(rel) < HALF) marks.push(mark(rel, what, opacity));
  return box({ class: "strip" }, marks);
}

pw.screen("compass", { includeComponents: [V], anchor: "top", margin: 26 }, ({ seat, objects }) => {
  const here = [...objects].filter((o) => o.get(f.on) === 1);
  const me = here.find((o) => o.get(player) === seat.player);
  if (me === undefined || me.get(f.open) === 1 || me.get(menuOpen) === 1 || me.get(gateDone) !== 1) return [];
  const rows = [strip(me, here.filter((o) => o !== me))];
  if (me.get(f.wpOn) === 1) {
    const turn = me.get(f.turn);
    if (turn !== 0) rows.push(box({ class: "turnrow" }, [arrow(turn), draw(far(me.get(f.turnDist)), "gold", 61, 1)]));
    const name = me.get(wpName) || "Waypoint";
    rows.push(box({ class: "torow" }, [draw(name, "cream", 28, 1), draw(far(me.get(f.dist)), "cream", 28, 1)]));
  }
  return box({ class: "roamtop" }, rows);
});
