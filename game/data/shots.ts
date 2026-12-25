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
// - after: once the last key is past, the camera sways by `move` from that last view and back, `every` so long, for ever.
//
// Places are in metres, measured from the camera's parent: in the line-up that is Stage, where +X is the picture's
// right and +Z comes toward the camera (workspace/promo/notes.md has who stands where).
export const LISTS = {
  "Line-up": {
    clock: ["song_player", "beat"],
    shots: [
      // The last verse: down among the feet and wheels, then the first two racers.
      { name: "feet and wheels", at: 262, rest: [true, false], keys: [
        [0, [-1.1, 0.12, 0.3], [-2.2, 0.16, -1.5], 16.5],
        [6, [-0.25, 0.11, -0.35], [-0.6, 0.16, -2.4], 16.5],
        [12, [0.75, 0.12, 0], [1.5, 0.17, -1.95], 16.5],
      ] },
      { name: "The Major and Puddles", at: 274, keys: [
        [0, [-0.45, 0.4, 2.35], [-2.42, 0.54, -0.6], 22.5],
        [6, [-0.75, 0.48, 2.6], [-2.44, 0.55, -0.6], 22],
        [12, [-1.1, 0.6, 2.7], [-2.47, 0.56, -0.6], 22],
      ] },
      // The fiddle: over the karts on one side, two pairs, over the karts on the other.
      { name: "over the left-hand karts", at: 286, open: 1.4, keys: [
        [0, [-2.3, 1.3, -0.25], [-3.35, 0.56, -1.5], 41],
        [3.5, [-2.42, 1.34, -0.75], [-3.25, 0.5, -1.75], 41],
        [6.5, [-2.1, 1.42, -1.7], [-2.75, 0.42, -2.8], 40],
        [9.5, [-1.3, 1.45, -2.25], [-1.85, 0.42, -3.45], 40],
        [12, [-0.4, 1.45, -2.5], [-0.95, 0.45, -3.7], 40],
      ] },
      { name: "Max and Hettie", at: 298, keys: [
        [0, [0.2, 0.36, 0.6], [-0.76, 0.54, -2.22], 22.5],
        [4, [-0.03, 0.42, 0.5], [-0.76, 0.54, -2.22], 22.5],
        [8, [-0.3, 0.52, 0.4], [-0.76, 0.54, -2.22], 22.5],
      ] },
      { name: "Marmalade and Mabel", at: 306, keys: [
        [0, [0.1, 0.55, 0.55], [0.86, 0.54, -2.16], 23],
        [4, [-0.13, 0.48, 0.4], [0.86, 0.54, -2.16], 23],
        [8, [-0.32, 0.4, 0.15], [0.86, 0.54, -2.16], 23],
      ] },
      { name: "over the right-hand karts", at: 314, open: 0.9, keys: [
        [0, [0.6, 1.4, -2.3], [0.95, 0.38, -3.7], 40],
        [4, [1.4, 1.35, -2.0], [1.95, 0.42, -3.4], 40],
        [8, [2.35, 1.4, -1.35], [2.85, 0.5, -2.75], 40],
        [12, [3.1, 1.4, 0.1], [3.1, 0.35, -1.4], 40],
      ] },
      // The breakdown: the last pair, then up and away over everyone.
      { name: "Scraps and Duvet", at: 326, keys: [
        [0, [0.5, 0.4, 2.4], [2.44, 0.5, -0.6], 21.5],
        [4, [0.72, 0.46, 2.6], [2.46, 0.51, -0.6], 21],
        [8, [1, 0.55, 2.7], [2.5, 0.52, -0.6], 20.5],
      ] },
      { name: "up over all eight karts", at: 334, open: 0.4, keys: [
        [0, [0, 0.55, 0.7], [0, 0.6, -2.4], 40],
        [5, [0, 2.4, 2.2], [0, 0.4, -2.2], 41],
        [10, [0, 4.9, 4], [0, 0, -1.8], 39],
      ] },
      // The last chorus: a bar each, from the ends of the line inward.
      { name: "The Major", at: 344, keys: [
        [0, [-1.05, 0.35, 2.4], [-2.84, 0.61, 0.14], 24.5],
        [4, [-1.4, 0.45, 2.1], [-2.84, 0.63, 0.14], 25],
      ] },
      { name: "Duvet", at: 348, keys: [
        [0, [1.2, 0.5, 2.4], [2.93, 0.55, -0.12], 23],
        [4, [1.5, 0.38, 2], [2.93, 0.56, -0.12], 23.5],
      ] },
      { name: "Puddles", at: 352, keys: [
        [0, [-0.15, 0.35, 0.95], [-2.08, 0.55, -1.28], 21.5],
        [4, [-0.5, 0.45, 0.6], [-2.08, 0.56, -1.28], 21.5],
      ] },
      { name: "Scraps", at: 356, keys: [
        [0, [0.15, 0.5, 0.8], [2.05, 0.58, -1.25], 22],
        [4, [0.5, 0.36, 0.5], [2.05, 0.6, -1.25], 22],
      ] },
      { name: "Max", at: 360, keys: [
        [0, [-0.5, 0.6, -0.55], [-1.33, 0.79, -2.2], 21.5],
        [4, [-0.72, 0.68, -0.66], [-1.33, 0.81, -2.2], 21.5],
      ] },
      { name: "Mabel", at: 364, keys: [
        [0, [0.55, 0.7, -0.5], [1.36, 0.75, -2.06], 22],
        [4, [0.8, 0.6, -0.42], [1.36, 0.77, -2.06], 22],
      ] },
      // In on the two in the middle, and at the victories back out between everyone to the wide view for the last stomp.
      { name: "the middle two, and back to all eight", at: 368, rest: [false, true], keys: [
        [0, [0.05, 0.4, 0.75], [0.03, 0.55, -2.3], 23.5],
        [7, [0.03, 0.55, 0.25], [0.03, 0.58, -2.3], 26.5],
        [13, [0.02, 0.8, 1.3], [0.01, 0.95, -1.6], 38],
        [21, [0, 1.7, 4.9], [0, 1.863, 0], 43.4],
      ] },
    ],
    after: { move: [0.5, 0.1, -0.45], every: 60 },
  },
};
