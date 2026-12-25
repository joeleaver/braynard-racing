# Braynard Racing

Playweft's flagship game: an open-world kart racer with drift physics and barnyard animals. It's public,
featured and polished, so it sets the quality bar.

- **Planning, tasks and docs live in Pimble,** in Joe's Personal store, node "Braynard Racing": Design (keep it
  current when a decision changes it), Board, Decisions, Knowledge base and Status log. Use the Pimble tools.
  Don't keep plans, task lists, design docs or handovers in this repo, on Overboard or in notes folders.
- **This repo is public.** Stage by path, never `git add -A`. Nothing private (keys, tokens, personal data)
  goes in. **It holds code only** (Joe, 2026-12-22): `art/`, `audio/`, `game/assets/` and the launcher's pictures
  are git-ignored and live on disk, copied to `/mnt/data/braynard-racing-assets/`. Never add them, and never check out
  a commit from before that change here: coming back deletes them.
- **Work live in the one open Playweft editor, everyone at once.** Make a change, look at it, fix it. No copies of the
  project, no second or hidden editors, no branches or worktrees for the game, no turns. Each session has its own open
  scene, Play and undo; code, blueprints, materials and the sky are shared by every scene, so change the shared one.
  Anything slow (over a minute or two) or impossible live is a Playweft fault to report, not a reason to work elsewhere.
  Stop every Play you start. `setView` and `showSceneInWindow` move Joe's window: use them only to show Joe something. The
  master session commits. Read the full guide before working in the editor or briefing an agent: Pimble, Knowledge
  base, "Working in Playweft" (`pimble:1dacd405-1685-43fc-9730-d302dcc09a15/bad305cb-0e00-43d5-b051-ef5528f599cb`).
- **Game code lives here; the engine lives in `../playweft`.** A gap found here becomes a **general** Playweft
  feature (its own PR there, following its CLAUDE.md) or a card on the Playweft Overboard board tagged
  `braynard-racing`. Never a Braynard-only hack in the engine. Braynard sessions may open those Playweft PRs and
  pin to them, in order, to keep going, but never merge them: the Playweft side reviews and merges. Playweft
  sessions may check out, fork or PR from this repo when troubleshooting issues reported in the game.
- **Art:** `art/` (not in git) holds sources and approved pieces (`concepts/`, `racers/`, `karts/`, `world/`). Concepts come from
  oxidegen (through its MCP, with the style guide). Characters, props and scenery are built with hifipushie
  through the oxidegen MCP's sculpt artist on Joe's local runners (`where:"local"`), never hifipushie run
  directly and never oxidegen's mesh generation. Results go into the oxidegen library and Joe's dailies. Big working files (models, renders, scripts)
  go in `workspace/` (git-ignored).
- **Project files** (`playweft.json`, `scene.weave` …) are made by the Playweft editor
  (`pw-studio-desktop --new <folder>`), never hand-written.
- Plain words with Joe; recommend rather than list options.
