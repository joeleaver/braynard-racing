// A racer who dances to the scene's song (systems/dance.ts), beside an Animator whose graph has, for each clip named
// here, a state of that name, a trigger of that name that crossfades to it, and a number `<name>_speed` its speed is
// multiplied by. workspace/promo-music/dancers.py writes such a graph.
pw.defineComponent("dancer", {
  verse: pw.text("dance", { doc: "The clip for a song's verses." }),
  big: pw.text("dance_b", { doc: "The clip for its louder parts." }),
  finish: pw.text("victory", { doc: "The clip for its end, played once." }),
  clip: pw.text("", { group: "Doing", doc: "The clip playing now." }),
  from: pw.float(0, { group: "Doing", doc: "The song's beat that clip's first beat fell on." }),
  at: pw.float(0, { unit: "s", group: "Doing", doc: "How far into the clip the racer is, as the animator says." }),
  last: pw.text("", { group: "Doing", doc: "The clip fading out." }),
  lastFrom: pw.float(0, { group: "Doing", doc: "The beat that one's first beat fell on." }),
  lastAt: pw.float(0, { unit: "s", group: "Doing", doc: "How far into it they are." }),
  off: pw.float(0, { unit: "ms", group: "Doing", doc: "How far the clip's beat is from the song's: above 0 is late." }),
});
