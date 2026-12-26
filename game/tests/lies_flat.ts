// Plants that lie down under a kart in a running game (systems/lies_flat.ts), in the scene "Scratch: Plants". What a
// plant was told can't be read back, so this is the fields' own bookkeeping; who goes down is tests/lies_flat_rules.ts.
const FIELDS = ["Verge left", "Verge right", "Meadow left", "Meadow right"];
const numbers = (game: any): number[] => FIELDS.map((name) => game.object(name).get("lies_flat", "field"));

function enter(game: any, scene: string): void {
  game.say(1, "dev", { what: "scene", place: scene });
  game.run(20);
}

test("every field has a number of its own, and keeps it", (game) => {
  game.run(2);
  enter(game, "Scratch: Plants");
  const first = numbers(game);
  expect(first.every((n) => n > 0)).toBe(true);
  expect(new Set(first).size).toBe(FIELDS.length);
  game.run(120);
  expect(numbers(game)).toEqual(first);
});

test("a scene that starts again has its fields numbered afresh, so none remembers plants that stand again", (game) => {
  game.run(2);
  enter(game, "Scratch: Plants");
  const first = numbers(game);
  enter(game, "Scratch: Riverbank");
  enter(game, "Scratch: Plants");
  expect(numbers(game)).toEqual(first);
});
