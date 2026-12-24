// The objects that carry the chase cameras stand at the world's origin, unturned and unscaled. A camera's position
// is measured from its parent, and systems/chase_camera.ts, dev_view.ts and precipitation.ts write a place in the
// world into it: a rig moved aside moves its player's view off their kart by as much (Player 3's was 12 m off).

/** Each scene that gives its cameras a parent, and the parents. The game starts in the first. */
const RIGS = {
  "Braynard County": [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Player ${n}`),
  "Main": ["Race"],
  "Scratch: Map": ["Race"],
};

for (const [scene, rigs] of Object.entries(RIGS)) {
  test(`the chase cameras' rigs are at the origin in ${scene}`, (game) => {
    game.run(2);
    if (scene !== "Braynard County") {
      game.say(1, "dev", { what: "scene", place: scene });
      game.run(10);
    }
    const off = rigs.filter((name) => {
      const { position, rotation, scale } = game.object(name);
      return Math.hypot(...position) > 1e-6 || Math.hypot(...rotation.slice(0, 3)) > 1e-6 || scale.some((s) => Math.abs(s - 1) > 1e-6);
    });
    expect(off.join(", ")).toBe("");
  });
}
