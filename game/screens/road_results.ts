// After a race on the county's roads (systems/road_race.ts): under the finishing order (screens/results.ts),
// what this player's race earned: the medal egg, their time and best, the prize, already paid; then on
// into free roam from where they stopped, or the race again.
import { box, label, button, styles } from "@pw/ui";
import { MEDALS } from "../data/courses";
import { coin, egg, numerals, NUMERAL_CSS } from "../data/hud";
import { clock } from "../data/racers";

styles(`
${NUMERAL_CSS}
.earned { position: fixed; bottom: 24px; left: 0; width: 100vw; display: flex; flex-direction: row; justify-content: center; }
.earnedrow { display: flex; flex-direction: row; align-items: center; gap: 26px; padding: 12px 20px; }
.earnedbit { display: flex; flex-direction: row; align-items: center; gap: 10px; }
.earnedsays { display: flex; flex-direction: column; font-size: 15px; color: #B9D6B4; }
.earnedbig { font-family: ${pw.font("Lilita One")}; font-size: 22px; color: #FFFBF2; }
.earnedrow .go { padding: 12px 24px; font-size: 22px; margin-top: 0; }
`);

const S = pw.component("seat");
const f = Object.fromEntries(["phase", "raceCourse", "racePrize", "raceMedal", "raceBest", "raceNew", "alone", "menuOpen"].map((n) => [n, S.property(n)]));
const player = pw.field("controls", "player");
const draw = numerals();

pw.screen("road results", { includeComponents: [S] }, ({ seat, objects }) => {
  const me = objects.find((o) => o.get(player) === seat.player);
  if (me === undefined || me.get(f.phase) !== 2 || me.get(f.raceCourse) === 0 || me.get(f.menuOpen) === 1) return [];
  const medal = me.get(f.raceMedal);
  const best = me.get(f.raceBest);
  const says = (big, small) => box({ class: "earnedsays" }, [label({ class: "earnedbig" }, big), label(small)]);
  return box({ class: "earned" }, [box({ class: "board earnedrow" }, [
    box({ class: "earnedbit" }, [egg(medal, 52), says(medal > 0 ? `${MEDALS[medal - 1][0].toUpperCase()}${MEDALS[medal - 1].slice(1)} egg` : "No egg yet", me.get(f.raceNew) === 1 ? "A new best!" : best > 0 ? `Your best ${clock(best)}` : "")]),
    ...(me.get(f.racePrize) > 0 ? [box({ class: "earnedbit" }, [coin(34), draw(`+${me.get(f.racePrize)}`, "gold", 48)])] : []),
    ...(me.get(f.alone) === 1 ? [button({ class: "go second", onclick: pw.emit("race", { what: "again" }) }, "Race again")] : []),
    button({ class: "go", onclick: pw.emit("race", { what: "leave" }), focus: "first" }, "Drive on"),
  ])]);
});
