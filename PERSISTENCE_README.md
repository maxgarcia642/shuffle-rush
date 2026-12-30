# Shuffle Rush — what is saved, and where

Everything stays on the player's device, in the browser, except:

- **For the online board:** a made-up player id at the first start (no name, no e-mail), and each run saved with SAVE SCORE (runs on a chart stay here). With a run go the name typed there, the score, the number of defeated enemies, the TIMING and NO-FAIL it was played with, and its recording: how long it took, every hit and miss with its lane, its time and the score after it, and when DOUBLE DOWN was picked up.
- **For a live race:** the other player sees that name, your score and your combo.

Anyone can read the board: the name, the score, the defeats, the rules and the date of every run, and the recording of each run that came in among the best 100, because others race it as a ghost. The player id can't be read. With `SUPABASE_CONFIG = null` in `LeaderboardConfig.js` none of this leaves the device.

| What | Where | Key |
|---|---|---|
| Pictures and songs | IndexedDB (blobs) | `image:<key>`, `audio:<key>` |
| Videos | IndexedDB (blobs) | `video:<key>` |
| GIF frames, lists of uploads, settings, beat grids, charts | IndexedDB (values) | `customAnimations`, `customVideos`, `settings`, `grid:<song>`, `chart:<song>` … |
| Local top 10 with replays, runs waiting for the online board | IndexedDB (values) | `scores:<board>`, `scores:pending` |
| High score, total defeats, player name | localStorage | `shuffleRushHighScore`, `shuffleRushTotalEnemies`, `shuffleRushPlayerName` |
| Stars and best scores of the tour, the chosen notes | localStorage | `shuffleRushTour`, `shuffleRushNoteSkin` |
| The made-up player id for the online board | localStorage | `sb-<project>-auth-token` (kept by supabase-js) |

Code: `MediaLibrary.js` (IndexedDB), `SafeStorage.js` (localStorage that never throws), `main.js` (saves on every change of the Phaser registry and loads everything before the first scene starts).

## Limits per file

Pictures 10 MB, GIFs 15 MB, songs 40 MB, videos 80 MB (`LIMITS` in `MediaPipeline.js`). A photo is stored at most 1000 px wide, a GIF at most 60 frames of 400 × 320. How much fits in total is up to the browser; Settings → MORE → **STORAGE** shows how much is used and whether the browser may clear it; tap it to ask the browser to keep it.

## When something can't be saved

- **Storage is full, or private browsing:** the upload works until the page is closed, and the game says so.
- **Safari on iPhone and iPad** can delete the data of a site after 7 days without a visit. The Home Screen app (Share → Add to Home Screen) keeps it, and has its own storage.
- **Another browser or device** has its own storage. Use **SAVE AS PACK** in the Dancer Lab to write pictures, GIFs and songs to a file, and **OPEN A PACK** on the other side. Videos are not in a pack.

## Versions before 2.0

They kept everything in localStorage, which holds 5–10 MB. The first start of a newer version moves that data to IndexedDB, once, and only removes the old copy of an item after the new one is stored.

## Deleting

- One picture, GIF, video or song: the ✕ on its card in the Dancer Lab.
- All uploads: **CLEAR ALL CUSTOM CONTENT** in the Dancer Lab.
- The local top 10: **CLEAR** in the Hall of Fame. Scores on the online board stay.
