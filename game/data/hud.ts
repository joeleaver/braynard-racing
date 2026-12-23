// The HUD's drawn numerals (Design, "The HUD"): outlined, gradient-filled game graphics, drawn as CSS.
//
// Lilita One, with `-webkit-text-stroke` for the dark outline, a gradient fill through
// `background-clip: text` on top, a shine over it, and a hard `drop-shadow` under the whole glyph for
// the extruded edge (rinch's text-shadow takes only the fill, so the shadow is a filter on the glyph).
// Rinch's software painter is heavy for these (about 36 ms at 2x for 24 numerals); the GPU renderer is
// fine (about 2 ms).
//
// Used by the screens: `const draw = numerals(); draw("3rd", "gold", 120)`.
import { box, label, path, svg } from "@pw/ui";

export const COLOURS = ["gold", "cream", "blue", "red"];
/** The font size that gives a line `height` px tall (a 120 px glyph in a 160 px line). */
const FONT_OF_HEIGHT = 120 / 160;

/** Split text into runs drawn full size and runs drawn small (letters beside digits: "rd", "km"). */
function runs(text, small) {
  const s = String(text);
  const withDigits = /[0-9]/.test(s);
  const out = [];
  for (const ch of s) {
    const scale = withDigits && /[a-z]/.test(ch) ? small : 1;
    const last = out[out.length - 1];
    if (last && last.scale === scale) last.text += ch;
    else out.push({ text: ch, scale });
  }
  return out;
}

/**
 * A drawer of numerals: `draw(text, colour, height, small)` lays out `text` at `height` px; letters
 * beside digits (an ordinal's "rd", "km") are drawn at `small` of that height, sitting on the baseline.
 */
export function numerals() {
  return (text, colour = "gold", height = 80, small = 0.5) =>
    box({ class: "glyrow", style: `height: ${height}px` }, runs(text, small).map((r) =>
      // A hidden copy that sizes the glyph, then the outline, the gradient fill on top and the shine over
      // it, all laid over it in order; the glyph's drop-shadow is the extrusion.
      box({ class: `num ${colour}`, style: `font-size: ${height * r.scale * FONT_OF_HEIGHT}px` }, [
        label({ class: "numz" }, r.text),
        label({ class: "numk" }, r.text),
        label({ class: "numt" }, r.text),
        label({ class: "numh" }, r.text),
      ])));
}

/** A distance to read at a glance: tens of metres, then tenths of a kilometre. */
export const far = (m) => (m < 995 ? `${Math.max(1, Math.round(m / 10)) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** "1st", "2nd", "3rd", "4th" … */
export function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen || n % 10 > 3 || n % 10 === 0 ? "th" : ["", "st", "nd", "rd"][n % 10]}`;
}

const FILLS = {
  gold: ["linear-gradient(180deg, #FFF6B8 0%, #FFD24A 38%, #F7A21B 70%, #E06A12 100%)", "#3A1E08"],
  cream: ["linear-gradient(180deg, #FFFFFF 0%, #FFF6E2 50%, #E8D4A6 100%)", "#3A1E08"],
  blue: ["linear-gradient(180deg, #E6F3FF 0%, #8CC7FF 45%, #3D86E0 100%)", "#0F2647"],
  red: ["linear-gradient(180deg, #FFE1D6 0%, #FF8A6A 45%, #D6382A 100%)", "#3E0C06"],
};

/** CSS the numerals need; add it with styles() in any screens file that draws them. */
export const NUMERAL_CSS = `
.turnarrow { width: 58px; height: 58px; filter: drop-shadow(0 3px 0 #3A1E08); }
.coin { border-radius: 50%; background: radial-gradient(circle at 40% 32%, #FFF2A8, #FFC531 55%, #D98A12); box-shadow: 0 0 0 3.5px #3A1E08, 0 4px 0 3.5px #3A1E08; display: flex; align-items: center; justify-content: center; }
.coinring { width: 50%; height: 50%; border-radius: 50%; border: 3px solid #B0660F; }
.glyrow { display: flex; flex-direction: row; align-items: flex-end; }
.num { position: relative; display: inline-block; line-height: 1; white-space: nowrap; font-family: ${pw.font("Lilita One")}; }
.numz { visibility: hidden; }
.numk { position: absolute; left: 0; top: 0; }
.numt { position: absolute; left: 0; top: 0; -webkit-background-clip: text; background-clip: text; color: transparent; }
.numh { position: absolute; left: 0; top: 0; background: linear-gradient(180deg, #FFFFFFA6 0%, #FFFFFF00 42%); -webkit-background-clip: text; background-clip: text; color: transparent; }
${Object.entries(FILLS).map(([c, [fill, ink]]) =>
  // Each colour's ink written out: rinch doesn't take a custom property inside a text stroke or a filter.
  `.num.${c} { filter: drop-shadow(0 0.06em 0 ${ink}); } .num.${c} .numk { -webkit-text-stroke: 0.13em ${ink}; color: ${ink}; } .num.${c} .numt { background-image: ${fill}; }`).join("\n")}
`;

/** A coin, `size` px across. */
export const coin = (size) => box({ class: "coin", style: `width: ${size}px; height: ${size}px` }, [box({ class: "coinring" }, [])]);

const INK = "#3A1E08";
/** The arrow for each size of turn, drawn to the right: a bear, a turn, and a turn sharply back. */
const ARROWS = [
  "M6 22V15.5a5 5 0 0 1 1.5-3.5l4.6-4.6L9.3 4.6H19v9.7l-2.8-2.8-4.7 4.7V22z",
  "M7 21V12a4 4 0 0 1 4-4h4V3l7 7-7 7v-5h-3.5v9z",
  "M3 21V9a5.5 5.5 0 0 1 11 0v3.5h4.5L11.7 21 5 12.5h4.5V9a1 1 0 0 0-2 0v12z",
];
export const turnArrow = (turn) =>
  box({ class: "turnarrow", style: turn < 0 ? "transform: scaleX(-1)" : "" }, [
    svg({ width: 58, height: 58, viewBox: "0 0 24 24" }, [path({ d: ARROWS[Math.abs(turn) - 1], fill: "#FFC531", stroke: INK, strokeWidth: 1.8, strokeLinejoin: "round" })]),
  ]);

/** The medal eggs' colours: none yet, bronze, silver, gold. */
const EGGS = [["#0E1510", "#FFFFFF55"], ["#D98A4A", INK], ["#DDE6EC", INK], ["#FFC531", INK]];
/** A medal egg, `size` px tall: 1 bronze, 2 silver, 3 gold, 0 an empty place for one. */
export const egg = (medal, size) => svg({ width: size, height: size, viewBox: "0 0 24 24" }, [
  path({ d: "M12 2c4 0 7.5 6 7.5 11.5a7.5 8 0 0 1-15 0C4.5 8 8 2 12 2z", fill: EGGS[medal][0], stroke: EGGS[medal][1], strokeWidth: 1.8, strokeLinejoin: "round" }),
  ...(medal > 0 ? [path({ d: "M8.2 12c.3-2.6 1.3-4.800 2.6-6", fill: "none", stroke: "#FFFFFFCC", strokeWidth: 1.8, strokeLinecap: "round" })] : []),
]);
