// Lists of shots for a camera to film (systems/camera_shots.ts). Numbers and names only, so the tests and workspace
// scripts read it too. A Camera Shots card on a scene's camera names one of these.
//
// A list:
// - clock: the card and value that time it, on whichever object in the scene has that card; everything timed below is in
//   what that counts. Left out, it is seconds from the start of the scene.
// - shots: in order. `at` is when the picture cuts to it: a beat a bar starts on, for a song. `keys` is what the camera
//   does: [how long after the cut, where the camera stands, the point it looks at, its lens in degrees from top to
//   bottom]. It runs through them on one smooth curve, so three keys make an arc. A shot is on the move as it is cut to and
//   away from, unless `rest` says it stands still at its [start, end]. `open` lets in more light, in stops: a camera with
//   a Daylit card that shoots something in shade. The shots take over that card's Offset: a shot without `open` has none.
//   `lamp` turns on the light beside the camera (a Camera Lamp card), so bright in lumens: it fills the shade and leaves
//   the sky as it is.
// - after: once the last key is past, the camera sways by `move` from that last view and back, `every` so long, for ever.
//
// Places are in metres, measured from the camera's parent: in the line-up that is Stage, where +X is the picture's
// right and +Z comes toward the camera (workspace/promo/notes.md has who stands where).
import type { Vec3 } from "./shapes";

/** What a camera does at one moment of a shot: how long after the cut, where it stands, what it looks at, and its lens in degrees. */
export type ShotKey = [after: number, eye: Vec3, look: Vec3, lens: number];
export type Shot = { name: string; at: number; keys: ShotKey[]; rest?: [start: boolean, end: boolean]; open?: number; lamp?: number };
export type Sway = { move: Vec3; every: number };
export type ShotList = { clock?: [card: string, value: string]; shots: Shot[]; after?: Sway };

export const LISTS: Record<string, ShotList> = {
  "Line-up": {
    clock: ["song_player", "beat"],
    shots: [
      // The last verse: down from the moon to the dancers in front of it, then two pairs.
      { name: "down from the moon", at: 262, rest: [false, true], keys: [
        [0, [0, 0.4, 6.8], [0, 3.1, -2.4], 27],
        [4, [0, 0.42, 6], [0, 1.6, -2.4], 27],
        [8, [0, 0.45, 5.2], [0, 1.4, -2.4], 27],
      ] },
      { name: "The Major and Puddles", at: 270, keys: [
        [0, [-1.2, 0.4, 2.55], [-3.21, 0.54, -0.4], 22.5],
        [4, [-1.5, 0.48, 2.8], [-3.23, 0.55, -0.4], 22],
        [8, [-1.85, 0.6, 2.9], [-3.26, 0.56, -0.4], 22],
      ] },
      { name: "Max and Hettie", at: 278, keys: [
        [0, [0.07, 0.36, 1.55], [-1.27, 0.56, -2.03], 22.5],
        [4, [-0.25, 0.42, 1.4], [-1.27, 0.56, -2.03], 22.5],
        [8, [-0.55, 0.52, 1.3], [-1.27, 0.56, -2.03], 22.5],
      ] },
      // The fiddle: slowly over the karts on one side, a pair, over the karts on the other.
      { name: "over the left-hand karts", at: 286, open: 0.5, lamp: 700000, keys: [
        [0, [-3.92, 2.15, -0.39], [-5.08, 0.38, -0.98], 41],
        [5.333, [-3.17, 2.15, -1.45], [-4.10, 0.38, -2.35], 41],
        [10.67, [-2.13, 2.15, -2.24], [-2.76, 0.38, -3.38], 41],
        [16, [-0.91, 2.15, -2.70], [-1.19, 0.38, -3.97], 41],
      ] },
      { name: "Marmalade and Mabel", at: 302, keys: [
        [0, [0.2, 0.55, 1.9], [1.26, 0.56, -2.06], 22.5],
        [4, [-0.1, 0.48, 1.7], [1.26, 0.56, -2.06], 22.5],
        [8, [-0.35, 0.4, 1.4], [1.26, 0.56, -2.06], 22.5],
      ] },
      { name: "over the right-hand karts", at: 310, open: 0.5, lamp: 700000, keys: [
        [0, [0.91, 2.15, -2.70], [1.19, 0.38, -3.97], 41],
        [5.333, [2.13, 2.15, -2.24], [2.76, 0.38, -3.38], 41],
        [10.67, [3.17, 2.15, -1.45], [4.10, 0.38, -2.35], 41],
        [16, [3.92, 2.15, -0.39], [5.08, 0.38, -0.98], 41],
      ] },
      // The breakdown: the last pair, then up over everyone.
      { name: "Scraps and Duvet", at: 326, lamp: 120000, keys: [
        [0, [1.27, 0.4, 2.6], [3.23, 0.52, -0.45], 21.5],
        [4, [1.49, 0.46, 2.8], [3.25, 0.53, -0.45], 21],
        [8, [1.77, 0.55, 2.9], [3.29, 0.54, -0.45], 20.5],
      ] },
      { name: "up over all eight", at: 334, lamp: 2500000, keys: [
        [0, [0, 0.8, 6.4], [0, 1.5, -1.8], 42],
        [5, [0, 4, 5.8], [0, 0.4, -1.8], 47],
        [10, [0, 8.2, 2.4], [0, 0, -2.35], 47],
      ] },
      // The last chorus: a bar each, from the ends of the line inward.
      { name: "The Major", at: 344, lamp: 60000, keys: [
        [0, [-1.74, 0.35, 2.5], [-3.53, 0.61, 0.24], 24.5],
        [4, [-2.09, 0.45, 2.2], [-3.53, 0.63, 0.24], 25],
      ] },
      { name: "Duvet", at: 348, keys: [
        [0, [1.83, 0.5, 2.5], [3.56, 0.55, -0.02], 23],
        [4, [2.13, 0.38, 2.1], [3.56, 0.56, -0.02], 23.5],
      ] },
      { name: "Puddles", at: 352, keys: [
        [0, [-1.05, 0.35, 1.25], [-2.98, 0.55, -0.98], 21.5],
        [4, [-1.4, 0.45, 0.9], [-2.98, 0.56, -0.98], 21.5],
      ] },
      { name: "Scraps", at: 356, lamp: 60000, keys: [
        [0, [1.03, 0.5, 1.14], [2.93, 0.58, -0.91], 22],
        [4, [1.38, 0.36, 0.84], [2.93, 0.6, -0.91], 22],
      ] },
      { name: "Max", at: 360, keys: [
        [0, [-1.1, 0.6, -0.28], [-1.93, 0.79, -1.93], 21.5],
        [4, [-1.32, 0.68, -0.39], [-1.93, 0.81, -1.93], 21.5],
      ] },
      { name: "Mabel", at: 364, keys: [
        [0, [1.09, 0.7, -0.28], [1.9, 0.75, -1.84], 22],
        [4, [1.34, 0.6, -0.2], [1.9, 0.77, -1.84], 22],
      ] },
      // In on the two in the middle, and at the victories back out between everyone to the wide view for the last stomp.
      { name: "the middle two, and back to all eight", at: 368, rest: [false, true], keys: [
        [0, [0, 0.4, 1.95], [-0.05, 0.57, -2.2], 23.5],
        [7, [-0.02, 0.55, 1.4], [-0.05, 0.6, -2.2], 26.5],
        [13, [0, 1.2, 3.4], [-0.02, 1.2, -1.6], 38],
        [21, [0, 2.7, 7.7], [0, 3, 0], 46],
      ] },
    ],
    after: { move: [0.5, 0.1, -0.45], every: 60 },
  },
};
