// The Settings tab's on/off options (systems/settings.ts keeps them; the seat's `opts` holds the bits).
/** Each option's bit on the seat, which part of the save keeps it, and whether it starts on. */
export const OPTIONS: Record<string, [bit: number, part: "game" | "access", on: boolean]> = {
  driftToggle: [1, "game", false],
  autoGas: [2, "game", false],
  bigText: [4, "access", false],
  reduceMotion: [8, "access", false],
  subtitles: [16, "access", true],
  mph: [32, "game", false],
  ghosts: [64, "game", true],
  friendsGhosts: [128, "game", true],
  colourSafe: [256, "access", false],
  minimap: [512, "game", false],
  showSpeed: [1024, "game", false],
  softSplats: [2048, "access", false],
};

/** Whether an option is on in a seat's `opts`. */
export const isOn = (opts: number, name: string) => (opts & OPTIONS[name][0]) !== 0;
