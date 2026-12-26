// The songs racers can dance to, and what they dance in each part of one (systems/dance.ts). Numbers and names only,
// so the tests read it too. A Song Player card in a scene names one of these.
//
// To add a song: make a sound in the library on the Music bus from its recording, make its beat file
// (workspace/promo-music/notes.md), and add it here.
import { BEATS } from "./beats/kick_up_the_dust";

/** Where a part of a song starts, by its beat, and which part it is (a name in PARTS). */
export type Section = [beat: number, part: string];
export type Song = { sound: string; starts: number; ends: number; beats: number[]; sections: Section[] };

/** How the dance clips are made: beats a minute, and how many beats a dance runs before it comes round again. */
export const CLIPS = { bpm: 128, loop: 8 };

/**
 * The parts a section can be. Which clip a racer does in each is on that racer's own Dancer card, so they need not all
 * do the same. `once` plays through a single time and holds its last pose; the others go round.
 */
export const PARTS: Record<string, { once?: boolean }> = { verse: {}, big: {}, finish: { once: true } };

const KICK: Song = {
  sound: "Song: Kick Up the Dust",
  starts: 0,
  ends: 185.6,
  beats: BEATS,
  sections: [
    [0, "verse"], //    0:01  the drums drop out from beat 73 to 79
    [80, "big"], //     0:39
    [126, "verse"], //  1:00  after two beats without drums; they drop out again from 160 to 165
    [166, "big"], //    1:19
    [214, "verse"], //  1:41
    [230, "big"], //    1:49
    [262, "verse"], //  2:04
    [286, "big"], //    2:15
    [326, "verse"], //  2:34
    [344, "big"], //    2:42  the loudest part
    [376, "finish"], // 2:57  the longest victory is 15 beats: it ends on the song's last
  ],
};

/**
 * Each song: its sound in the library; where that recording starts and where the song ends, in seconds of the whole song
 * (the engine doesn't tell game code how long a sound is, and can't start one part-way); where its beats fall; and its
 * sections, in order: the beat each starts on, counted from 0, and which part it is. Start a section on the first beat
 * of a bar. Racers begin to change over one beat before, so they are in the new dance as the bar starts.
 */
export const SONGS: Record<string, Song> = {
  "Kick Up the Dust": KICK,
  // The last minute only, cut from just before beat 262.
  "Kick Up the Dust: last minute": { ...KICK, sound: "Song: Kick Up the Dust, last minute", starts: 123.722 },
};
