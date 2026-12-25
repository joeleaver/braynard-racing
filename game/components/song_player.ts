// Plays a song as soon as the scene starts, for everyone with a Dancer card in the scene to dance to
// (systems/dance.ts). On any one object; a scene has one. The song's beats and sections are in data/songs.ts.
pw.defineComponent("song_player", {
  song: pw.text("Kick Up the Dust", { doc: "Which song, by its name in data/songs.ts." }),
  wait: pw.float(1, { unit: "s", range: [0, 30], doc: "Quiet before the song starts, so a slow first moment doesn't put it out of step." }),
  again: pw.float(2, { unit: "s", doc: "Quiet after the song ends before it starts over. Below 0, it plays once and the racers hold their last pose." }),
  soundLag: pw.float(0, { unit: "s", doc: "How much later the song is heard than the picture is seen. More makes the racers dance later." }),
  ticks: pw.int(0, { group: "Doing", doc: "Ticks of real time since the scene started, or since the song started over." }),
  playing: pw.int(0, { group: "Doing", doc: "1 once the song has been started." }),
  time: pw.float(0, { unit: "s", group: "Doing", doc: "Where the song is, in seconds of the whole song, for anything that keeps time with it: a camera, a light. It counts up to the start through `wait`, and goes back when the song starts over." }),
  beat: pw.float(0, { group: "Doing", doc: "The beat it is on, counted from 0 for the whole song, and how far to the next." }),
  section: pw.int(0, { group: "Doing", doc: "The section they are dancing, counted from 0 in data/songs.ts." }),
});
