// Lets a test (tests/) play a scene other than the one the game starts in: `game.say(1, "dev", { what:
// "scene", place: "Spike: Home Farm" })`. Testing runs only; a published game never answers it.
pw.registerSystem("test scene", { includeComponents: ["seat"], events: ["dev"] }, ({ events }) => {
  if (!pw.run.testing) return;
  for (const e of events) if (e.what === "scene" && e.place !== "") pw.changeScene(e.place);
});
