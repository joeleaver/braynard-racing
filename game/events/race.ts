// What a race-start area's board, the pause menu and the results say about a race on the county's roads
// (systems/road_race.ts), or an agent in Play says directly.
// what: "start" (the race of the start area you've stopped at) | "again" (back to the grid) | "leave" (give
// it up, or go back to free roam from the results).
pw.defineEvent("race", { what: pw.text("") });
