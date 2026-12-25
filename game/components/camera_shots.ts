// A camera that films a list of shots, timed to a clock such as a song's beat (systems/camera_shots.ts). It goes on the
// camera itself; the lists are in data/shots.ts. Where the camera stands in the scene is its still view: while `still`
// is 1 it stays there and nothing moves it.
pw.defineComponent("camera_shots", {
  list: pw.text("", { doc: "Which list of shots, by its name in data/shots.ts." }),
  still: pw.int(0, { range: [0, 1], doc: "1 keeps the camera where it stands in the scene; 0 films the shots." }),
  clock: pw.float(0, { group: "Doing", doc: "Where the list's clock is, in what it counts: beats, or seconds." }),
  shot: pw.text("", { group: "Doing", doc: "The shot being filmed." }),
});

// A light that a shot can turn on, for something in shade: put it beside the camera, as the camera's child. It is out
// except in shots that give a `lamp`, how bright in lumens (data/shots.ts).
pw.defineComponent("camera_lamp", {});
