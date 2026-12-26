// The radio (Design, "Radio stations"): four stations playing songs in free roam. Which song plays when is
// data/radio.ts; the card that shows while you change it is screens/radio.ts.
//
// - Every station plays all the time, for everybody, from the first tick of free roam. Each has its own bus
//   in the mix, and a player hears only the one they are tuned to: their gain on it is 1 and on the other
//   three 0 (pw.volume, which only their machine hears). So a station carries on while they are tuned
//   away, and switching back lands mid-song.
// - The player's radio volume is the "Radio" bus those four feed. It is a sound setting like the rest, kept
//   in settings.audio where the Settings tab keeps it (systems/settings.ts puts it back on arrival). The
//   station buses are only ever set here, and never saved.
// - Outside free roam nobody is tuned to anything, so a race has its own music (systems/music.ts), and the
//   radio is still going when they come back.
// - The save's `radio` holds the player's station and how many songs each station has played. The host's
//   count is where the stations pick up on the next run, so the songs don't start over every time.
//
// Runs in `react`, after the race rules have moved the race on this tick.
import { race, seats, host, ROAM } from "./state";
import { put } from "./put";
import type { Settings } from "../data/save";
import { STATIONS, RADIO_BUS, GAP, CARD_FOR, soundOf, songAt, stationAt, volumeStep } from "../data/radio";

const S = pw.component("seat");
const f = Object.fromEntries(["radioStation", "radioSong", "radioTuned", "radioShow", "radioHeld", "menuOpen", "devOpen", "raceCourse"].map((n) => [n, S.property(n)]));
const player = pw.field("controls", "player");
/** The four presses, each with its bit in radioHeld. */
const PRESSES = ([["stationNext", 1], ["stationBack", 2], ["radioUp", 4], ["radioDown", 8]] satisfies [string, number][]).map(([n, bit]): [press: PwAction, bit: number] => [pw.action("drive", n), bit]);
const sounds = STATIONS.map((s) => s.songs.map(([title]) => pw.sound(soundOf(title))));

type OnAir = { played: number; song: number; left: number };
/** Each station on the air: how many songs it has started, the one it started last, and the seconds until the next. */
let air: OnAir[] | null = null;
/** Seconds from tuning everybody in to the first songs. */
const SETTLE = 0.25;
/** Seconds in a tick of real time. The pause menu freezes game time but not the music, so the stations count ticks. */
let tick = 0;

/** What a save keeps of the radio (data/save.ts). */
type Kept = { station?: string; played?: Record<string, number> };
const radioOf = (n: number) => pw.save(n).get<Kept>("radio", {});

/** Start each station whose song and gap are over, and keep the count in the host's save. */
function playOn(stations: OnAir[]) {
  let started = false;
  stations.forEach((on, i) => {
    on.left -= tick;
    if (on.left > 0) return;
    on.song = songAt(i, on.played);
    on.played += 1;
    on.left += STATIONS[i].songs[on.song][1] + GAP;
    pw.play(sounds[i][on.song]);
    started = true;
  });
  const keeper = host();
  if (started && keeper !== 0) {
    const played = Object.fromEntries(STATIONS.map((s, i) => [s.id, stations[i].played]));
    pw.save(keeper).set("radio", { ...radioOf(keeper), played });
  }
}

/** The song a station is on, or between songs the one coming up. */
const songOn = (on: OnAir, i: number) => (on.left > GAP ? on.song : songAt(i, on.played));

/** Change the player's radio volume by one press, where the Settings tab keeps it. */
function changeVolume(n: number, by: number) {
  const save = pw.save(n);
  const settings = save.get<Partial<Settings>>("settings", {});
  const audio = settings.audio ?? {};
  const v = volumeStep(audio[RADIO_BUS] ?? 1, by);
  pw.volume.set(n, { [RADIO_BUS]: v });
  save.set("settings", { ...settings, audio: { ...audio, [RADIO_BUS]: v } });
}

pw.registerSystem("radio", { phase: "react", includeComponents: ["seat", "controls"] }, ({ objects }) => {
  if (tick === 0 && pw.time.scale > 0) tick = objects.dt / pw.time.scale;
  const roaming = race.phase === ROAM;

  for (const seat of objects) {
    const n = seat.get(player);
    const here = seats.get(n)?.here ?? false;
    const racing = seat.get(f.raceCourse) > 0;
    if (!here) {
      put(seat, f.radioStation, 0);
      put(seat, f.radioShow, 0);
    } else if (seat.get(f.radioStation) === 0) seat.set(f.radioStation, stationAt(radioOf(n).station) + 1);

    // A press counts once, on the way down.
    const was = seat.get(f.radioHeld);
    let held = 0;
    if (here) for (const [action, bit] of PRESSES) if (seat.get(action) === true) held |= bit;
    if (held !== was) seat.set(f.radioHeld, held);
    const pressed = held & ~was;
    const show = Math.max(0, seat.get(f.radioShow) - tick);
    if (here && roaming && !racing && pressed !== 0 && seat.get(f.menuOpen) !== 1 && seat.get(f.devOpen) !== 1) {
      const step = (pressed & 1 ? 1 : 0) - (pressed & 2 ? 1 : 0);
      if (step !== 0) {
        const to = (seat.get(f.radioStation) - 1 + step + STATIONS.length) % STATIONS.length;
        seat.set(f.radioStation, to + 1);
        pw.save(n).set("radio", { ...radioOf(n), station: STATIONS[to].id });
      }
      const by = (pressed & 4 ? 1 : 0) - (pressed & 8 ? 1 : 0);
      if (by !== 0) changeVolume(n, by);
      seat.set(f.radioShow, CARD_FOR);
    } else put(seat, f.radioShow, show);

    // Tune them in. An empty seat is tuned to nothing too, so whoever sits there never hears all four.
    // Not in a race on the county's roads, which has its own music (systems/music.ts).
    const tuned = here && roaming && !racing ? seat.get(f.radioStation) : 0;
    if (seat.get(f.radioTuned) !== tuned) {
      pw.volume.set(n, Object.fromEntries(STATIONS.map((s, i) => [s.bus, i + 1 === tuned ? 1 : 0])));
      seat.set(f.radioTuned, tuned);
    }
  }

  // On the air once somebody roams, from where the host's stations had got to. The songs wait for the
  // volumes set above to take hold (they glide), or every station would be heard for a moment.
  if (air === null && roaming && host() !== 0) {
    const played = radioOf(host()).played ?? {};
    air = STATIONS.map((s) => ({ played: played[s.id] ?? 0, song: 0, left: SETTLE }));
  }
  if (air === null) return;
  playOn(air);
  for (const seat of objects) {
    const at = seat.get(f.radioStation) - 1;
    put(seat, f.radioSong, at < 0 ? -1 : songOn(air[at], at));
  }
});
