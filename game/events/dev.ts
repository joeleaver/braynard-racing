// A dev menu action, said by the dev menu's buttons or by an agent in Play (playInput say "dev").
// `what` is the action:
//   open, close, page (n: 0 Go to, 1 World, 2 Camera, 3 Restart, 4 Save, 5 Spawn)
//   goto (place: a Place's name), here (the kart to the free camera)
//   time (n: the hour), clock (n: game hours per real minute), weather (n: 0 clear, 1 overcast, 2 fog, 3 rain, 4 snow)
//   speed (n: the time scale, 0 to 10)
//   fly (n: 1 on, 0 off)
//   scene (place: a scene's name; testing runs only, for tests that need another scene than the first)
//   road (back to the last safe spot), reload (the scene again)
//   spawn (place: a blueprint's name, placed in front of your kart)
//   part (place: farmland, signs or birds, n: 0 off, 1 back on; or air or tyre walls, off only; testing runs only, to
//     measure what each costs, systems/test_parts.ts)
//   item (n: which, counted from 1 in data/items.ts; in a county race, straight into your slot)
//   money (n: added), unlock (everything), spot (save this spot now), clear (forget the save)
pw.defineEvent("dev", { what: pw.text(), place: pw.text(), n: pw.float(0) });
