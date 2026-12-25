// A seat in the game: one object for each of the eight, carrying a Controls card for that seat's
// player, so the game can tell who is here (their controls read something) and what they chose.
pw.defineComponent("seat", {
  here: pw.int(0, { doc: "1 while a player is on this seat." }),
  kart: pw.object({ doc: "In the open world, the kart this player drives: spawned from their racer's base kart when they pick it, gone when they leave (systems/players.ts)." }),
  racer: pw.int(1, { doc: "In the open world, the racer this player drives (1 Hettie … 8 Duvet), from their loadout (systems/players.ts)." }),
  racerShown: pw.int(0, { doc: "The racer whose kart is spawned now, 0 while nobody is here." }),
  region: pw.text("", { doc: "In the open world, the region this player is driving in, \"\" between regions (systems/regions.ts)." }),
  regionShow: pw.float(0, { unit: "s", doc: "Seconds the region's name stays on the HUD, from driving in." }),
  placeNear: pw.int(0, { group: "Places", doc: "1 while this player's kart is within a pull-up place's radius (systems/pull_ups.ts)." }),
  placeName: pw.text("", { group: "Places", doc: "That place's name, for the prompt and its board." }),
  placeKind: pw.int(0, { group: "Places", doc: "That place's kind, as on its Pull Up card." }),
  placeCourse: pw.int(0, { group: "Places", doc: "At a race-start area, the course it offers, counted from 1 in data/courses.ts." }),
  placeMedal: pw.int(0, { group: "Places", doc: "The best egg this player has on it: 1 bronze, 2 silver, 3 gold, 0 none." }),
  placeBest: pw.float(0, { group: "Places", unit: "s", doc: "Their best time on it, 0 for none." }),
  placeOpen: pw.int(0, { group: "Places", doc: "1 while its board is open (the kart is held)." }),
  placeStill: pw.float(0, { group: "Places", unit: "s", doc: "How long the kart has stood still there." }),
  placeDone: pw.int(0, { group: "Places", doc: "1 once its board was closed, until the kart leaves the radius." }),
  kartOn: pw.int(0, { doc: "0 with no kart, 1 on the tick it is spawned, 2 once it has landed and can be placed (systems/save.ts)." }),
  entered: pw.int(0, { doc: "1 once they are past the title screen." }),
  picked: pw.int(0, { doc: "The racer they picked, 1 to 8 as on a kart's card; 0 for none yet." }),
  ready: pw.int(0, { doc: "1 while they are ready to race." }),
  name: pw.text("", { doc: "The name they go by, kept in their save; empty until they choose one." }),
  countdown: pw.float(0, { unit: "s", doc: "Seconds until the race starts once everyone is ready, 0 while not everyone is; copied here for the screens." }),
  phase: pw.int(0, { doc: "The race's phase (0 the lobby, 1 racing, 2 the results), copied here for the screens." }),
  host: pw.int(0, { doc: "The seat that takes everyone back to the lobby after a race, copied here for the screens." }),

  // A race on the county's roads (systems/road_race.ts).
  raceBlocked: pw.int(0, { group: "Road race", doc: "Why the race of the start area they've stopped at can't start: 0 it can, 1 another race is on, 2 its course can't be raced." }),
  raceHeard: pw.int(-1, { group: "Road race", doc: "1 while they hear the race song, 0 when not, -1 before that is set (systems/music.ts)." }),
  raceCourse: pw.int(0, { group: "Road race", doc: "The course this player is racing, counted from 1 in data/courses.ts; 0 in free roam." }),
  racePrize: pw.int(-1, { group: "Road race", doc: "What they won, paid as they crossed the finish; -1 until then." }),
  raceMedal: pw.int(0, { group: "Road race", doc: "The egg this race's time earned: 1 bronze, 2 silver, 3 gold, 0 none." }),
  raceBest: pw.float(0, { group: "Road race", unit: "s", doc: "Their best time on the course." }),
  raceNew: pw.int(0, { group: "Road race", doc: "1 when this race set it." }),

  // The dev menu (systems/dev.ts, screens/dev.ts).
  devOpen: pw.int(0, { group: "Dev", doc: "1 while this player has the dev menu open." }),
  devPage: pw.int(0, { group: "Dev", doc: "The dev menu's page: 0 Go to, 1 World, 2 Camera, 3 Restart, 4 Save, 5 Spawn." }),
  devList: pw.text("", { group: "Dev", doc: "The project's blueprints for the dev menu's Spawn page, one name a line, as many as fit (systems/dev_seats.ts)." }),
  devListMore: pw.int(0, { group: "Dev", doc: "How many blueprints didn't fit in devList." }),
  devHeld: pw.int(0, { group: "Dev", doc: "1 while the dev menu's button is held, so a press toggles it once." }),
  devOk: pw.int(0, { group: "Dev", doc: "1 when this scene lets players open the dev menu (a Dev Tools card), copied here for the screens." }),
  fly: pw.int(0, { group: "Dev", doc: "1 while this player flies their free camera." }),
  seeHour: pw.float(0, { group: "Dev", doc: "The time of day, copied here for the dev menu." }),
  seeWeather: pw.int(0, { group: "Dev", doc: "The weather, copied here for the dev menu." }),
  seeScale: pw.float(1, { group: "Dev", doc: "The time scale, copied here for the dev menu." }),

  // The front gate card and the pause menu (systems/menu.ts, screens/gate.ts, screens/pause.ts).
  gateDone: pw.int(0, { group: "Menu", doc: "1 once this player has dismissed the front gate card this visit." }),
  gateClock: pw.float(0, { group: "Menu", doc: "Seconds the front gate card has been up." }),
  menuOpen: pw.int(0, { group: "Menu", doc: "1 while this player has the pause menu open." }),
  menuPage: pw.int(0, { group: "Menu", doc: "The pause menu's tab: 0 Journal, 1 Map, 2 Scrapbook, 3 Racers, 4 Garage, 5 Friends, 6 Settings, 7 Help, 8 Quit." }),
  menuSub: pw.int(0, { group: "Menu", doc: "The Journal's page: 0 Quests, 1 Events." }),
  tabHeld: pw.int(0, { group: "Menu", doc: "Which tab buttons are held (1 next, 2 previous), so a press moves one tab." }),
  menuHeld: pw.int(0, { group: "Menu", doc: "1 while the menu button is held, so a press toggles it once." }),
  froze: pw.int(0, { group: "Menu", doc: "1 while this player's pause menu has frozen the game (they are alone in it)." }),
  scaleBefore: pw.float(1, { group: "Menu", doc: "The time scale before the pause menu froze it, to put back." }),
  alone: pw.int(1, { group: "Menu", doc: "1 while this player is the only one in the game, copied here for the screens." }),

  // Settings (systems/settings.ts, the pause menu's Settings tab).
  settingsApplied: pw.int(0, { group: "Settings", doc: "1 once this player's saved sound and picture settings have been put back this visit." }),
  setSub: pw.int(0, { group: "Settings", doc: "The Settings tab's section: 0 Controls, 1 Sound, 2 Picture, 3 Accessibility, 4 Game." }),
  opts: pw.int(0, { group: "Settings", doc: "Options on, one bit each: 1 drift toggles, 2 auto-accelerate, 4 big text, 8 reduced motion, 16 subtitles, 32 mph, 64 ghosts, 128 friends' ghosts, 256 colour-safe markers, 512 the minimap, 1024 the speed on the HUD, 2048 softer mud splats." }),
  confirmClear: pw.int(0, { group: "Settings", doc: "Delete my save: 0 not asked, 1 asked once, 2 asked twice." }),
  // This player's controls for each action, for the screen: labels joined by "|", "*" before the one
  // being listened for and "~" before one they changed. (A card's text holds 256 bytes, so one per action.)
  bindStick: pw.text("", { group: "Settings", doc: "Steer and throttle's controls." }),
  bindGas: pw.text("", { group: "Settings", doc: "Throttle's controls." }),
  bindBrake: pw.text("", { group: "Settings", doc: "Brake's controls." }),
  bindDrift: pw.text("", { group: "Settings", doc: "Drift's controls." }),
  bindItem: pw.text("", { group: "Settings", doc: "The item button's controls." }),
  bindRespawn: pw.text("", { group: "Settings", doc: "Back on the road's controls." }),
  bindMenu: pw.text("", { group: "Settings", doc: "The pause menu's controls." }),
  bindMap: pw.text("", { group: "Settings", doc: "The county map's controls." }),
  driftLatch: pw.int(0, { group: "Settings", doc: "With drift as a toggle: 1 while drift is on." }),
  driftWas: pw.int(0, { group: "Settings", doc: "With drift as a toggle: 1 while the drift button was down last tick." }),

  splat: pw.float(0, { unit: "s", group: "Race", doc: "Seconds of mud left on this player's screen, copied from their kart (systems/splats.ts)." }),

  // The radio (systems/radio.ts, screens/radio.ts).
  radioStation: pw.int(0, { group: "Radio", doc: "The station this player is tuned to, 1 up in data/radio.ts's order, kept in their save; 0 while nobody is here." }),
  radioSong: pw.int(-1, { group: "Radio", doc: "The song that station is playing, or between songs the next, as a place in its list; -1 for none." }),
  radioTuned: pw.int(-1, { group: "Radio", doc: "The station this player's volumes let through now, 0 for none (a race), -1 before they are set." }),
  radioShow: pw.float(0, { group: "Radio", unit: "s", doc: "Seconds the radio's card stays up, from the last press." }),
  radioHeld: pw.int(0, { group: "Radio", doc: "Which radio buttons are held, one bit each, so a press counts once." }),

  // Fun stats, counted as you play (systems/stats.ts) and kept in the save; copied here for the Scrapbook.
  statLoaded: pw.int(0, { group: "Stats", doc: "1 once this player's stats have been read from their save this visit." }),
  statFlush: pw.float(0, { group: "Stats", doc: "Seconds since the stats were last written to the save." }),
  statPlayed: pw.float(0, { group: "Stats", unit: "s", doc: "Time played." }),
  statDriven: pw.float(0, { group: "Stats", unit: "m", doc: "Distance driven." }),
  statBestDrift: pw.float(0, { group: "Stats", unit: "s", doc: "Longest drift." }),
  statBestAir: pw.float(0, { group: "Stats", unit: "s", doc: "Longest time in the air." }),
  statDrifts: pw.int(0, { group: "Stats", doc: "Drifts." }),
  statTurbos: pw.int(0, { group: "Stats", doc: "Mini-turbos." }),
  statDriftNow: pw.float(0, { group: "Stats", unit: "s", doc: "The drift going on now, so far." }),
  statAirNow: pw.float(0, { group: "Stats", unit: "s", doc: "The jump going on now, so far." }),
  eggs: pw.int(0, { group: "Stats", doc: "Golden eggs found, copied from the save for the Scrapbook." }),
  racerBits: pw.int(1, { group: "Stats", doc: "Racers unlocked, one bit each (Hettie is 1), copied from the save for the Racers tab." }),

  // The save (systems/save.ts).
  placed: pw.int(0, { group: "Save", doc: "1 once this player has been put at their saved spot (or beside the host) this run." }),
  spotClock: pw.float(0, { group: "Save", doc: "Seconds of safe driving since their spot was last saved." }),
  money: pw.int(0, { group: "Save", doc: "Their money, copied from their save for the screens." }),
  moneyFlash: pw.float(0, { group: "Save", unit: "s", doc: "Seconds left showing money on the HUD after it changed." }),
  moneyDelta: pw.int(0, { group: "Save", doc: "How much it changed by, for the HUD." }),
  spotSaved: pw.int(0, { group: "Save", doc: "1 while their save holds a spot in the world." }),
});
