// Dancing to a song. A Song Player card (components/song_player.ts) starts its song by itself, and everyone in the scene
// with a Dancer card (components/dancer.ts) dances on its beat, changing dance with its sections (data/songs.ts).
//
// - The song's own beat times say which beat it is on, and from that where in the clip each racer should be. Every tick
//   the animator is asked where the clip is and given just the speed that puts it in the right place: nothing adds up, so
//   the end of the song is as true as its start, and whatever threw them off is put right on the next tick.
// - The song runs in real time whatever the game's clock does (pw.time), so its clock here counts ticks. The engine
//   doesn't tell game code where a sound is: when Play drops time because the machine can't keep up, the song is that
//   much ahead from then on, until it starts over.
// - Anything else that keeps time with the song reads `time` or `beat` on the card, in `react` or in an `act` system
//   registered after this one: that is the very moment the racers are posed for.
// - The song plays from the card's own object, so leaving the scene stops it.
//
// The speeds are set in `act`, before the engine moves the clips on, and what came of it is read in `react`.
import type { Song } from "../data/songs";
import { SONGS } from "../data/songs";
import { LOOP, beatAt, goesRound, lateness, onward, placeAt, round, sectionOf } from "./dance_rules";

const P = pw.component("song_player");
const p: Record<string, PwField> = Object.fromEntries(["wait", "again", "soundLag", "ticks", "playing", "time", "beat", "section"].map((n) => [n, P.property(n)]));
const songName = P.text("song");
const D = pw.component("dancer");
const d: Record<string, PwField> = Object.fromEntries(["from", "at", "lastFrom", "lastAt", "off"].map((n) => [n, D.property(n)]));
const clipFor: Record<string, PwTextField> = Object.fromEntries(["verse", "big", "finish"].map((n) => [n, D.text(n)]));
const clip = D.text("clip");
const last = D.text("last");
const sounds: Record<string, PwSound> = Object.fromEntries(Object.entries(SONGS).map(([name, s]) => [name, pw.sound(s.sound)]));

/** The song being danced to this tick: { song, beat, section }, or null for none. */
let now: { song: Song; beat: number; section: number } | null = null;
/** Seconds in a tick of real time. Freezing the game's clock doesn't stop the song. */
let tick = 0;

pw.registerSystem("song player", { includeComponents: ["song_player"] }, ({ objects }) => {
  if (tick === 0 && pw.time.scale > 0) tick = objects.dt / pw.time.scale;
  now = null;
  for (const player of objects) {
    const song = SONGS[player.get(songName)];
    if (now !== null || song === undefined || tick === 0) continue;
    let time = song.starts + player.get(p.ticks) * tick - player.get(p.wait);
    const again = player.get(p.again);
    if (again >= 0 && time >= song.ends + again) {
      time = song.starts;
      player.set(p.ticks, Math.round(player.get(p.wait) / tick));
      player.set(p.playing, 0);
    }
    // Half a tick, so the wait's rounding can't start it a tick late.
    if (time > song.starts - tick / 2 && player.get(p.playing) === 0) {
      player.play(sounds[player.get(songName)]);
      player.set(p.playing, 1);
    }
    const beat = beatAt(song.beats, time - player.get(p.soundLag));
    now = { song, beat, section: sectionOf(song, beat) };
    player.set(p.time, time);
    player.set(p.beat, beat);
    player.set(p.section, now.section);
    player.set(p.ticks, player.get(p.ticks) + 1);
  }
});

/** Whether a racer's clip is one that goes round: all but the one on their card for a part played once. */
const loops = (racer: PwObject, name: string | null) => Object.keys(clipFor).every((part) => goesRound(part) || racer.get(clipFor[part]) !== name);

pw.registerSystem("dance", { includeComponents: ["dancer", "animator"] }, ({ objects }) => {
  if (now === null || objects.dt === 0) return;
  const [start, part] = now.song.sections[now.section];
  for (const racer of objects) {
    const want = racer.get(clipFor[part]);
    const was = racer.get(clip);
    if (want !== was) {
      racer.set(last, was);
      racer.set(d.lastFrom, racer.get(d.from));
      racer.set(d.lastAt, racer.get(d.at));
      racer.set(clip, want);
      racer.set(d.from, start);
      racer.set(d.at, 0);
      racer.animator.fire(want);
    }
    // The one fading out keeps to the beat as well.
    for (const [name, from, at] of [[last, d.lastFrom, d.lastAt], [clip, d.from, d.at]] satisfies [PwTextField, PwField, PwField][]) {
      const playing = racer.get(name);
      if (playing === "") continue;
      const round_ = loops(racer, playing);
      const by = onward(racer.get(at), placeAt(now.beat, racer.get(from), round_), round_);
      racer.animator.set(`${playing}_speed`, by / objects.dt);
      racer.set(at, round_ ? round(racer.get(at) + by) : racer.get(at) + by);
    }
  }
});

pw.registerSystem("dance: where they are", { phase: "react", includeComponents: ["dancer", "animator"] }, ({ objects }) => {
  if (now === null || objects.dt === 0) return;
  for (const racer of objects) {
    const round_ = loops(racer, racer.get(clip));
    // A clip played once doesn't say how long it is, so that one is only counted.
    const layer = round_ ? racer.animator.layer("base") : null;
    if (layer !== null && layer.state === racer.get(clip)) racer.set(d.at, round(layer.progress * LOOP));
    racer.set(d.off, 1000 * lateness(racer.get(d.at), placeAt(now.beat, racer.get(d.from), round_), round_));
  }
});
