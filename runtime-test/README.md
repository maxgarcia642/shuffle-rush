# Shuffle Rush — the browser suite

Plays the real game in headless Chromium: real clicks, key presses and touch taps, reloads, uploads, IndexedDB, beat detection, pause and resume, a slowed-down processor, an emulated iPhone. The game itself is not changed for it.

```bash
cd runtime-test
npm install && npx playwright install chromium
npm run build                  # app/ = the game + vendored libraries + placeholder assets
npm test                       # everything, about 8 minutes; writes rt-out/RUNTIME_REPORT.md, results.json, screenshots
```

One part at a time: set `ONLY` to a list of groups, for example `ONLY=U,N node runtime_test.mjs app` (PowerShell: `$env:ONLY='U,N'; node runtime_test.mjs app`). That also helps on a busy computer: at 2 or 3 frames a second the checks on timing fail, so run the groups one by one and repeat one that fails.

## What the build does (test copy only)

| Step | Why |
|---|---|
| `app/` = copy of the game's files | ES modules need a web server |
| `vendor/`: Phaser, lz-string, gifuct-js, supabase-js | the CDNs aren't needed offline. `phaser-spy.js` also exposes the game as `window.__game` and understands `?forceCanvas=1` |
| import map in `index.html` points to `vendor/` | and Rosebud's own four scripts are dropped; only Rosebud can serve them |
| 45 placeholder assets with the real file names (`assets_manifest.txt`) | plain pictures, short sounds, and songs that are 14 s of clicks at 128 BPM with the first beat at 0.25 s, so the right answer is known. `--no-assets` leaves them out, like a fresh clone |

## Groups

| Group | Checks |
|---|---|
| A, B | boot, scenes, defaults, real clicks on the menu; settings, themes, reload |
| C | a run: beat detection, notes on the clock, early and late hits, misses, pause, power-ups, slowed-down processor, restarts |
| D, E | an uploaded song survives a reload and plays; data of old versions moves over, once |
| F | video background and guest, calibration, credits, Lab, an upright phone with touch and its pads |
| G | flashes and reduced motion, the lights at 300 BPM, a page that goes out of sight, local board (also in the menu's window), ghosts, settings page 2, video gallery, particles, themes, search |
| G10 | online board: the real supabase-js and the real score check, with a stand-in for Supabase's servers. The rank on the end screen, the ghost at the end of a run, the menu's two lists, a slow answer, no connection, sign-ins off |
| H | a recorded run passes the score check, calibration, recording and playing charts |
| L | live races: two pages against each other through the real supabase-js, with a stand-in for Supabase Realtime. A pause, a short drop, a lost connection, a stranger in the room, a page that is closed; and what happens without sign-ins, without a connection, with the project paused and without Supabase |
| U | pictures, GIFs and videos through the Lab; YOU and RIVAL; deleting; drawing; songs the browser can't play; an upload the browser did not store |
| N | no assets at all; a picture that vanishes in mid-game; every theme and backdrop |
| T | the tour: the menu's keys, the map with mouse and keyboard, one whole stage note by note up to its boss and its stars, a lost stage, new notes, all nine stages, the endless run after a stage, REDUCED MOTION |
| W | only when asked for (`ONLY=W`, about ten minutes): a script plays the whole tour, from the map to the last boss |

## Limits

No Safari, no Firefox, no real phone, no real art or music. Most groups run on Phaser's Canvas renderer, because headless Chromium draws WebGL in software at a few frames a second. Supabase's servers are imitated here; `tests/live_check.mjs` checks the live ones, and `tests/live_race_check.mjs` runs one race over them.
