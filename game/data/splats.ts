// The mud a pie leaves on a screen (screens/behind_hud.ts): where each spot sits, how big it is and how it fades.
// A spot is { x, y (its middle, in hundredths of the screen across and down), size (in hundredths of its height), shape }.
import { RULES } from "./items";

/** Two splats, uneven fingers and thrown drops, each in a 100 by 100 square. */
export const SPLATS = [
  "M76.6 50.0C78 52 84 53 87 55C91 56 96 58 96 59C96 60 90 60 86 60C83 60 76 59 74 60C72 61 74 63 75 65C75 67 79 71 79 72C78 72 73 69 71 69C69 69 69 71 68 72C67 73 65 73 65 75C64 77 66 82 66 82C65 83 62 78 60 77C59 76 57 74 56 76C55 78 54 85 52 89C51 93 49 99 48 99C47 99 46 93 45 89C44 85 43 79 42 76C40 74 39 73 38 73C36 74 32 78 32 77C31 77 33 72 33 70C33 69 31 68 31 67C30 66 30 65 28 65C27 65 22 68 22 67C22 67 26 64 27 63C28 61 29 60 27 60C24 60 17 61 13 62C9 62 3 63 3 62C2 62 8 59 12 58C15 56 20 55 22 53C24 51 24 49 24 47C23 46 18 44 18 43C18 42 23 43 25 42C27 40 27 38 27 36C27 34 26 33 25 30C24 28 20 24 20 23C21 23 26 26 28 27C30 28 33 29 33 28C34 26 32 21 31 17C31 14 29 8 29 8C30 7 34 12 36 15C38 18 41 25 43 24C45 24 47 16 49 12C51 9 53 3 54 3C56 3 57 10 58 13C59 17 59 25 62 26C64 27 69 20 72 18C75 15 80 11 81 12C82 13 79 19 77 22C76 25 73 30 73 33C73 36 74 37 76 38C78 39 84 38 84 39C85 40 79 42 78 44C77 46 75 48 77 50zM84.6 75.9a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0zM55.8 94.0a3.5 3.5 0 1 0 7.1 0a3.5 3.5 0 1 0 -7.1 0zM5.6 67.6a3.0 3.0 0 1 0 6.0 0a3.0 3.0 0 1 0 -6.0 0z",
  "M77.4 50.0C76 51 75 53 76 54C77 55 82 57 82 58C82 59 76 57 75 58C74 59 75 61 76 63C76 66 79 69 80 73C82 76 86 81 85 82C84 82 79 79 75 78C72 76 67 72 65 73C63 75 64 83 64 87C63 91 63 97 61 98C60 98 57 93 54 89C52 85 50 75 47 75C45 75 42 84 40 88C38 91 35 97 33 96C32 96 33 90 34 86C34 81 38 72 36 71C34 70 27 77 23 79C20 81 14 84 14 83C13 82 16 77 19 74C21 70 26 65 27 62C28 59 26 59 25 58C23 57 18 58 18 57C18 56 23 55 24 53C25 52 23 50 23 49C22 47 23 46 22 45C20 44 15 42 15 42C15 41 21 42 22 42C24 41 27 42 26 40C25 38 21 33 18 30C16 27 12 22 13 21C14 20 19 23 22 24C26 25 31 29 33 28C34 26 32 19 32 15C32 11 30 5 32 5C33 4 36 9 39 12C42 16 45 24 47 24C50 24 51 15 54 11C56 7 58 2 60 2C61 2 62 9 62 13C63 17 62 25 63 26C64 28 67 25 68 24C70 23 74 18 75 19C75 19 72 24 71 26C71 28 70 31 70 32C70 33 70 35 72 35C73 35 78 33 78 33C79 34 74 37 74 38C73 40 74 41 75 42C77 42 79 43 81 43C84 43 89 43 89 44C90 44 84 46 82 47C80 48 78 49 77 50zM3.8 35.8a3.5 3.5 0 1 0 7.0 0a3.5 3.5 0 1 0 -7.0 0zM86.6 72.5a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0zM49.3 5.1a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0z",
];
/** The spots of a full splat, about the edges: none reaches the middle, where the road ahead is. */
const FULL = [
  { x: 9, y: 26, size: 44, shape: 0 }, { x: 91, y: 22, size: 48, shape: 1 }, { x: 14, y: 80, size: 40, shape: 1 },
  { x: 88, y: 76, size: 42, shape: 0 }, { x: 34, y: 7, size: 24, shape: 1 }, { x: 68, y: 6, size: 26, shape: 0 },
];
/** Those of a softened one: small, in the corners. */
const SOFT = [{ x: 5, y: 12, size: 22, shape: 0 }, { x: 95, y: 12, size: 22, shape: 1 }, { x: 5, y: 88, size: 20, shape: 1 }, { x: 95, y: 88, size: 20, shape: 0 }];
/** The most of the view a spot hides, full and softened; it lands in this long, and fades over the last seconds. */
const HIDES = 0.92, HIDES_SOFT = 0.4;
const LANDS = 0.12;
const FADES = 1.5;
/** How far a spot runs down the screen before it has gone, in hundredths of its height. */
const RUNS = 7;

/** The spots on a screen with `left` seconds of mud on it; none once it has gone. */
export function spots(left, soft) {
  if (left <= 0) return [];
  const since = Math.max(0, RULES.splat - left);
  const there = Math.min(1, since / LANDS + 0.4) * Math.min(1, left / FADES);
  // Softened, nothing on the screen moves either.
  return (soft ? SOFT : FULL).map((s) => ({ ...s, y: soft ? s.y : s.y + (RUNS * since) / RULES.splat, opacity: there * (soft ? HIDES_SOFT : HIDES) }));
}
