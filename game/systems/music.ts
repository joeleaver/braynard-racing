// The music: the title song on the title screen and in the lobby, the race song from the start of a
// race through its results, and back to the title song when the host takes everyone to the lobby.
// Free roam has none of its own: the radio plays there (systems/radio.ts). A race on the county's roads
// (systems/road_race.ts) has the race song too, but others roam on around it, so there it plays on a bus of its
// own that only the racers' machines let through (pw.volume), as the radio's stations do.
// Both loop, flat (from nowhere in the world), on the mix's Music bus; changing song fades the old
// one out by its sound's stop fade. Game code runs on every machine in step, so everyone is on the
// same song; in a browser it starts at the page's first click or key, as far in as it should be.
//
// Runs in `react`, after the race rules have moved the race on this tick.
import { RACERS_BUS } from "../data/radio";
import { RACING, RESULTS, ROAM } from "./state";

const R = pw.component("race");
const phase = R.property("phase");
const roadStage = pw.field("road_race", "stage");
const TITLE = pw.sound("Title music");
const RACE = pw.sound("Race music");
const ROAD_RACE = pw.sound("Race music: county");
const S = pw.component("seat");
const raceCourse = S.property("raceCourse");
const heard = S.property("raceHeard");
const player = pw.field("controls", "player");
let song: PwSound | null = null;
let playing: PwPlaying | null = null;

// Before the song starts, a tick or more: a player is in the race from the tick they start it.
pw.registerSystem("who hears the race song", { phase: "react", includeComponents: ["seat", "controls"] }, ({ objects }) => {
  for (const seat of objects) {
    const hears = seat.get(raceCourse) > 0 ? 1 : 0;
    if (seat.get(heard) === hears) continue;
    pw.volume.set(seat.get(player), { [RACERS_BUS]: hears });
    seat.set(heard, hears);
  }
});

pw.registerSystem("music", { phase: "react", includeComponents: ["race"] }, ({ objects }) => {
  for (const r of objects) {
    const p = r.get(phase);
    const want = p === RACING || p === RESULTS ? RACE : p === ROAM ? ((r.get(roadStage) ?? 0) >= 2 ? ROAD_RACE : null) : TITLE;
    if (want === song) continue;
    playing?.stop();
    song = want;
    playing = want === null ? null : pw.play(want);
  }
});
