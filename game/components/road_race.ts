// A race on the county's roads (systems/road_race.ts), on the open world's Race object. Free roam goes on
// around it: the race's phase stays free roam, and only the karts and seats in this race are in it. The
// karts it spawned are linked here, so they can be put back on the grid and taken away again.
const rival = () => pw.object({ group: "Rivals", doc: "A rival's kart, spawned for this race." });
pw.defineComponent("road_race", {
  course: pw.int(0, { doc: "The course being raced, counted from 1 in data/courses.ts; 0 with no race on." }),
  stage: pw.int(0, { doc: "0 no race, 1 gathering on the grid, 2 racing (the countdown included), 3 the results." }),
  clock: pw.float(0, { unit: "s", doc: "Seconds since it moved into its stage." }),
  finishedFor: pw.float(0, { unit: "s", doc: "Seconds since the last player crossed the finish." }),
  wait: pw.float(4, { unit: "s", doc: "Once every player has finished, how long the rest get before the results." }),
  limit: pw.float(120, { unit: "s", doc: "Once anyone has finished, a rival or a player, how long the rest get before the race ends without them." }),
  longest: pw.float(600, { unit: "s", doc: "The longest a race may last, whoever has finished." }),
  resultsFor: pw.float(60, { unit: "s", doc: "How long the results may stay up while somebody else in the county could want a race." }),
  shared: pw.float(0, { unit: "s", doc: "Seconds the results have been up with somebody else in the county, 0 while there is nobody." }),
  hazardClock: pw.float(0, { unit: "s", doc: "What the course's hazards go by: seconds since the race moved off its grid, through the results too." }),
  firstFinish: pw.float(0, { unit: "s", doc: "The race's clock when the first racer finished, 0 until then." }),
  // Counted afresh from the world every tick (systems/race_finish.ts), to see that a race leaves nothing behind.
  karts: pw.int(0, { group: "Tally", doc: "Karts in the world that no player drives." }),
  pieces: pw.int(0, { group: "Tally", doc: "Closed roads, barriers, arrow boards and the other pieces standing for a race." }),
  sacks: pw.int(0, { group: "Tally", doc: "Feed sacks standing for a race, the taken ones too." }),
  empty: pw.int(0, { group: "Tally", doc: "How many of those are taken and not back yet." }),
  loose: pw.int(0, { group: "Tally", doc: "Items let go of and still about: eggs, rockets, slicks and the rest." }),
  cows: pw.int(0, { group: "Tally", doc: "Cows crossing for a race, the ones in their sheds too." }),
  hearing: pw.int(0, { group: "Tally", doc: "Players who hear the race song." }),
  waiting: pw.int(0, { group: "Tally", doc: "Players at a start area who can't start its race now, and are told why." }),
  paid: pw.int(0, { group: "Tally", doc: "Prize money paid in this race, or the last one." }),
  record: pw.float(0, { group: "Tally", unit: "s", doc: "The best time in the save of the last player to finish this race, or the last one." }),
  // How many permanent pieces the race dressing knows for what they are (systems/race_dressing.ts), race or none.
  own: pw.int(0, { group: "Tally", doc: "The track's own walls, kerbs, boards and arches, whose places the race-day pieces leave to them." }),
  rival1: rival(), rival2: rival(), rival3: rival(), rival4: rival(), rival5: rival(), rival6: rival(), rival7: rival(),
});
