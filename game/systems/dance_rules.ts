// The sums behind dancing to a song (systems/dance.ts). No system here, so the tests read it too.
import type { Section, Song } from "../data/songs";
import { CLIPS, PARTS } from "../data/songs";

/** How many beats before a section starts the racers begin to change over to its dance. */
export const LEAD = 1;
/** A second of a clip, in beats, and how long a dance is before it comes round, in seconds. */
const BEAT = 60 / CLIPS.bpm;
export const LOOP = CLIPS.loop * BEAT;

/** The beat a song is on `t` seconds in, with how far it is to the next; before the first and after the last, at the pace there. */
export function beatAt(beats: number[], t: number): number {
  let lo = 0;
  let hi = beats.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo]);
}

/** The section being danced on `beat`, as a place in the song's list: the next one from LEAD beats before it starts. */
export function sectionAt(sections: Section[], beat: number): number {
  let at = 0;
  while (at + 1 < sections.length && sections[at + 1][0] - LEAD <= beat) at += 1;
  return at;
}

/** The same for a song, by its recording: never a section that is over before that starts. */
export const sectionOf = (song: Song, beat: number) => sectionAt(song.sections, Math.max(beat, beatAt(song.beats, song.starts)));

/** Whether a part goes round. */
export const goesRound = (part: string) => PARTS[part].once !== true;

/** `t` brought into one time round a dance. */
export const round = (t: number) => ((t % LOOP) + LOOP) % LOOP;

/** Where in its clip a racer should be on `beat`, in seconds, when the clip's first beat fell on beat `from`. */
export function placeAt(beat: number, from: number, loops: boolean): number {
  const t = (beat - from) * BEAT;
  return loops ? round(t) : Math.max(0, t);
}

/** How far a clip must move on to get from `at` to `to`. One going round goes the long way round, unless it is only a hair ahead. */
export function onward(at: number, to: number, loops: boolean): number {
  if (!loops) return Math.max(0, to - at);
  const d = round(to - at);
  return d > LOOP - 0.05 ? 0 : d;
}

/** How late a clip at `at` is that should be at `to`, in seconds of the clip: below 0 for early. */
export function lateness(at: number, to: number, loops: boolean): number {
  const d = to - at;
  return loops ? d - Math.round(d / LOOP) * LOOP : d;
}
