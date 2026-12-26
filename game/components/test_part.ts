// A part of the scene that a testing run can switch off and on, to see what it costs to draw and to run
// (systems/test_parts.ts). It goes on an object of its own, outside the part, since what is off can't hear that it
// should come back. It does nothing in a real game.
pw.defineComponent("test_part", {
  name: pw.text("", { doc: "What the part is called, such as farmland: what an agent in Play says to switch it." }),
  root: pw.object({ doc: "The object everything of that part is under." }),
});
