// The sun's colour through the day, and the sums for mixing colours. The air already reddens a low sun a
// little; this carries it to the warm, clay-coloured light the look wants, and back to neutral at noon.

/** Red, green and blue as written. Anything that is not `#rrggbb` counts as white, so a mistyped colour never becomes NaN. */
const channels = (hex: string): number[] => {
  const h = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#ffffff";
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};

/** A `#rrggbb` colour as light: linear red, green and blue, 0 to 1. */
export const linear = (hex: string): number[] => channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

/** Red, green and blue, 0 to 1, as they are written in a colour. */
export const hexOf = (rgb: readonly number[]): string => "#" + rgb.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");

/** Linear light as a `#rrggbb` colour. */
export const screen = (rgb: readonly number[]): string => hexOf(rgb.map((c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));

/** The sun's colour by its height in degrees: neutral at noon, warm and golden while it is low. The air reddens
 * the last few degrees and paints the twilight by itself, so the warmth here eases off again at the horizon. */
const SUN: [number, number[]][] = ([
  [-3, "#fff1dc"],
  [0, "#ffe8cd"],
  [6, "#ffd8ad"],
  [16, "#ffe2c0"],
  [32, "#fff1dc"],
  [48, "#fffaf3"],
] satisfies [number, string][]).map(([h, c]) => [h, linear(c)]);

/** The sun's colour, `height` degrees up, as `#rrggbb`. */
export function sunColour(height: number): string {
  if (height <= SUN[0][0]) return screen(SUN[0][1]);
  for (let i = 1; i < SUN.length; i++) {
    const [h1, c1] = SUN[i];
    if (height > h1) continue;
    const [h0, c0] = SUN[i - 1];
    const t = (height - h0) / (h1 - h0);
    const s = t * t * (3 - 2 * t);
    return screen(c0.map((c, k) => c + (c1[k] - c) * s));
  }
  return screen(SUN[SUN.length - 1][1]);
}
