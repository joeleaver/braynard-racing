// The radio's card, bottom right (Design, "The HUD"): the station in the drawn gold numerals, the song, the
// DJ's face and the volume, for the few seconds after you change the station or the volume
// (systems/radio.ts). It doesn't show when a new song starts.
import { box, image, label, path, styles, svg } from "@pw/ui";
import { numerals, NUMERAL_CSS } from "../data/hud";
import { RADIO_BUS, STATIONS } from "../data/radio";

styles(`
${NUMERAL_CSS}
.radio { display: flex; flex-direction: row; align-items: center; gap: 16px; font-family: ${pw.font("Lilita One")}; }
.radiowords { display: flex; flex-direction: column; align-items: flex-end; }
.radiosong { position: relative; margin-top: 8px; font-size: 21px; line-height: 1.1; white-space: nowrap; }
.radiosong .ink { color: #3A1E08; -webkit-text-stroke: 5px #3A1E08; }
.radiosong .fill { position: absolute; left: 0; top: 0; color: #FFF8E7; }
.radiovolume { display: flex; flex-direction: row; align-items: center; gap: 10px; margin-top: 12px; }
.speaker { width: 26px; height: 26px; }
.radiobar { width: 190px; height: 16px; border-radius: 8px; background: #141C16; box-shadow: 0 0 0 3px #3A1E08; overflow: hidden; }
.radiofill { height: 16px; border-radius: 8px; background: linear-gradient(180deg, #FFF0A0, #F5B81F); }
.djface { width: 92px; height: 92px; margin: 8px; border-radius: 46px; overflow: hidden; background: #B9D6B4; box-shadow: 0 0 0 4px #FFC531, 0 0 0 8px #3A1E08, 0 6px 0 8px #3A1E08; }
.djface .djpicture { width: 92px; height: 92px; }
`);

const S = pw.component("seat");
const [station, song, show, phase, menuOpen] = ["radioStation", "radioSong", "radioShow", "phase", "menuOpen"].map((n) => S.property(n));
const player = pw.field("controls", "player");
const draw = numerals();
const faces = STATIONS.map((s) => (s.dj === "" ? null : pw.image(s.dj)));
const ROAM = 3;

/** A loudspeaker, with its sound waves unless it's off. */
const speaker = (loud) => svg({ class: "speaker", viewBox: [0, 0, 24, 24] }, [
  path({ d: `M3 9v6h4l6 5V4L7 9z${loud > 0 ? "M16 8q3 4 0 8M19 5q5 7 0 14" : ""}`, fill: "#FFC531", stroke: "#3A1E08", strokeWidth: 1.6, strokeLinejoin: "round" }),
]);

pw.screen("radio", { includeComponents: [S], anchor: "bottom-right", margin: 40 }, ({ seat, objects, volume }) => {
  const me = objects.find((o) => o.get(player) === seat.player);
  if (me === undefined || me.get(phase) !== ROAM || me.get(show) <= 0 || me.get(menuOpen) === 1) return [];
  const at = me.get(station) - 1;
  const on = STATIONS[at];
  if (on === undefined) return [];
  const loud = volume[RADIO_BUS] ?? 1;
  // Turned all the way down, the radio is off, and says so where the song would be.
  const words = loud === 0 ? "Radio off" : (on.songs[me.get(song)]?.[0] ?? "");
  return box({ class: "radio" }, [
    box({ class: "radiowords" }, [
      draw(on.name, "gold", 45),
      box({ class: "radiosong" }, [label({ class: "ink" }, words), label({ class: "fill" }, words)]),
      box({ class: "radiovolume" }, [
        speaker(loud),
        box({ class: "radiobar" }, [box({ class: "radiofill", style: `width: ${Math.round(loud * 100)}%` }, [])]),
      ]),
    ]),
    ...(faces[at] === null ? [] : [box({ class: "djface" }, [image(faces[at], { class: "djpicture" })])]),
  ]);
});
