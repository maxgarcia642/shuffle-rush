# Shuffle Rush v2.3.0 — real-browser runtime test

This folder is the proof behind the "browser-verified" claim: a harness (48 v2.1.1 checks + the v2.2 group G + the v2.3 group H) that boots the
actual game in real headless Chromium (Playwright) and drives it like a player — real mouse
clicks, real key presses, real touch taps, page reloads, IndexedDB, OfflineAudioContext beat
detection, pause/resume, CPU throttling, a real webm video, iPhone emulation.

`RUNTIME_REPORT.md` is the last run. `results.json` is the same, machine-readable.
`screenshots/` is what the harness saw (WebGL for the static scenes; see "Renderer" below).

## Run it yourself

```bash
cd runtime-test
./make_test_app.sh ../game          # installs deps, builds app/, generates placeholder assets, runs the suite
# or step by step — see make_test_app.sh; then:
node runtime_test.mjs app --out rt-out
```

Needs Node 18+, npm and python3. The script installs `phaser@3.70.0 lz-string@1.5.0 gifuct-js@2.1.2 esbuild @supabase/supabase-js@2.119.2`
locally, and Playwright + its Chromium only if no working Playwright is already installed (it never installs a second copy).
`./make_test_app.sh ../game --build-only` builds `app/` without running the suite.

## What the setup does (all of it TEST-ONLY; the shipped game is untouched)

| Step | Why |
|---|---|
| `app/` = copy of the game files | the harness serves it over HTTP (ES modules won't run from `file://`) |
| `vendor/phaser.esm.js` + `phaser-spy.js` | the CDN (`esm.sh`) isn't reachable offline. Phaser's own ESM build has no default export (esm.sh adds one), so the spy re-exports a default, exposes the `Game` instance as `window.__game`, and honours `?forceCanvas=1` |
| `vendor/lz-string.js`, `vendor/gifuct-js.js` | the two jsdelivr imports in `ImageUploadScene.js`, bundled locally with esbuild |
| `vendor/supabase-js.js` | the real `@supabase/supabase-js` 2.119.2, bundled with esbuild, used only by check G10 (the game itself loads it from esm.sh, and only when `LeaderboardConfig.js` is filled in) |
| `patch_index.py` | remaps the import map to the vendored files and drops Rosebud's four static `<script>` tags (Rosebud serves them in production; they 404 locally) |
| `gen_assets.py` + `assets_manifest.txt` | 45 placeholder assets under the game's EXACT filenames: solid PNGs, short WAVs for SFX (WAV bytes under `.mp3` names — Chromium sniffs the RIFF header), and 14-s 128-BPM click tracks with a 0.25 s first-beat offset for the songs, so the real in-browser BeatDetector has a known right answer |

## Renderer (read this before judging frame rates)

Headless Chromium has no GPU. Its software WebGL (SwiftShader) runs the GameScene at ~1–2 fps,
which breaks every timing check. So the harness launches two browsers: one with GL flags for the
WebGL screenshots of static scenes (the real look, slow), and one plain launch where the game runs
on Phaser's Canvas renderer (`?forceCanvas=1`, ~35 fps here) for the gameplay/persistence groups.
The shipped game keeps `Phaser.AUTO`. A CPU profile of the running game was 97% idle — the game's
JavaScript is not the bottleneck on a desktop.

## Check groups

- **A** boot, scenes, defaults, assets, menu pixels, hex-button geometry from pixels (A7a), negative click (A7b), real click routes (A7)
- **B** Settings rows, theme/backdrop cycling, real pill click, registry mutations, IndexedDB flush + reload, themed menu after reload
- **C** default HP drain, conductor, music, REAL OfflineAudioContext detection, clock-driven markers, on-time + late hits, miss sweep, pause/resume, powerups, juice/SFX, 4× CPU throttle, 5× restart, relaxed timing, conductor lifecycle across restarts (C15), markers on grid beats (C16)
- **D** MediaPipeline in-browser, 1.2 MB custom track → IDB → survives reload → plays → delete removes blob
- **E** legacy localStorage migration (once, never twice)
- **F** VideoActor from a real webm, video bg + guest in GameScene, calibration, Credits/Dancer Lab, iPhone emulation with a real touch hit
- **H (v2.3)** H1 real bot play (incl. a DOUBLE DOWN after a defeat and real misses) → the recorded replay passes the server's score check · H2 kill guard: a hit in the 500 ms respawn gap is not a second defeat · H3 calibration really shifts judgment (120 ms offset → a press on the raw beat is GOOD, 120 ms later PERFECT) · H4 CHARTS = RECORD saves a valid 10-note chart from real key taps · H5 CHARTS = PLAY: markers only from the chart, one song clock, PERFECT hits, per-song local board · H6 the CHARTS setting by real clicks, persisted
- **G (v2.2)** G1 boot line + new settings · G2 WCAG 2.3.1 flash cap + REDUCED MOTION on the real camera · G3/G3b run → local board with replay → ghost race next run (and no ghost under different rules) · G4 Settings MORE ▶ page by real clicks, persisted across reload · G5 video gallery: thumbnails, USE, two-tap DELETE, GameScene plays the selection · G6 PARTICLES object/tween budget · G7 theme re-skin per object · G8/G8b search boxes with real typing (game keys stay inert) · G9 restarts leave no orphan DOM; bad files refused · G10 online mode (v2.3): the real supabase-js in the real game → Playwright request interception → the REAL submit-score handler (supabase/functions/submit-score/handler.js) with Auth/PostgREST faked behind it: real play accepted, tampered score 422, secret key never in the browser, world board, session reuse on reload

## Honest limits

Placeholder assets (real art/music not exercised); software rendering only (no GPU, no Safari/Firefox,
no real phone); Rosebud's own index.html machinery not loaded; CDN imports vendored; Supabase's gateway/Auth/PostgREST faked
(the request shapes and the function code are real, the servers are not; tests/live_check.mjs is the live check). Those are exactly
the Phase 2 gate in `ROSEBUD_PROMPT_ShuffleRush.md` and R1 of `SUPERPROMPT_1_FINISHING_PASS_ShuffleRush_v5.txt`.

Patience pays. 🦞
