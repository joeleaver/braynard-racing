// Signs and billboards are solid (components/signboards.ts), in the scene "Scratch: Billboards": Max, player 1, drives head-on
// between the posts of a country sign, and Hettie, player 2, into a billboard's upright from behind.
const Z = 2;

function begin(game: any): void {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Scratch: Billboards" });
  game.run(30);
}
const z = (game: any, name: string): number => game.object(name).position[Z];

test("a country sign stops a kart between its posts, and a billboard's upright stops one from behind", (game) => {
  begin(game);
  const max = z(game, "Kart Max's Racer"), hettie = z(game, "Kart Hettie's Kart");
  expect(max).toBeGreaterThan(20);
  expect(hettie).toBeLessThan(-20);
  for (const seat of [1, 2]) game.hold(seat, "drive", "stick", [0, 1]);
  let farMax = max, farHettie = hettie;
  for (let i = 0; i < 100; i++) {
    game.run(5);
    farMax = Math.min(farMax, z(game, "Kart Max's Racer"));
    farHettie = Math.max(farHettie, z(game, "Kart Hettie's Kart"));
    // Once they have hit, they may slide round the side: what matters is that they did not go straight through.
    if (farMax < 3 && farHettie > -5) break;
  }
  expect(farMax).toBeLessThan(3);
  expect(farHettie).toBeGreaterThan(-5);
  // A second more at full throttle, long enough to be well past if nothing held them.
  game.run(60);
  expect(z(game, "Kart Max's Racer")).toBeGreaterThan(0);
  expect(z(game, "Kart Hettie's Kart")).toBeLessThan(0);
});
