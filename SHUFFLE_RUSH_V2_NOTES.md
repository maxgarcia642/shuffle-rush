# SHUFFLE RUSH v2.6.0 — The tour (Claude, Dec 29, 2026)

Until now there was one way to play alone: the endless run. v2.6.0 adds **the tour**: nine stages with a beginning, a boss and an end. The five stages this game was once meant to have (`StageManager.js`, which was never loaded) are among them, under their old names. Power-ups can be caught from the keyboard and say what they do, and the settings page runs six times faster. The endless run, the live races and the online board keep their numbers, and nothing changes on Supabase. Each line names the check that proves it.

## v2.6.0 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| The tour | THE TOUR on the menu (or T) opens a map with nine stages. Each has its own theme, a backdrop, and a crew of three to five rivals with names. From stage 2 on the song starts faster than its own speed, and a miss can cost up to 3 of your 50 health instead of 1. A card tells what is special; no note falls while it is read. A chart or a ghost that the run before had still asked for is not let in. | `Tour.js`, `TourScene.js`, `TourView.js` (all new), `GameScene.js`, `MenuScene.js`, `main.js` | T1, T1b, T2, T8, T10, T11, `tour.test.mjs` |
| Twists | Notes closer together, more lane changes, a rival who heals at every miss, half your health, smoke over the middle of the lanes, a song that speeds up twice as much, notes that show up late. The last stage has three of them at once. | `Tour.js`, `GameScene.js` | `tour.test.mjs` |
| Bosses | The last rival of a stage is bigger and wears a crown. At half health the boss turns it up: from then on the notes come closer together. | `Enemy.js`, `Dancer.js`, `GameScene.js` | T3, `tour.test.mjs` |
| Stars | One for clearing a stage, two when 85 % of the notes were hit, three when also 60 % of the hits were PERFECT. With NO-FAIL there is one star and not more. A cleared stage opens the next. A win is kept the moment the boss falls, so who closes the page before the stars are shown has won all the same. Who fails gets a tip against that stage's twist. Where the browser forbids storage, as it can inside somebody else's page, the tour is remembered until the page is closed. | `Tour.js`, `TourView.js`, `GameScene.js` | T4, T5, `tour.test.mjs` |
| New notes | 5, 12 and 20 stars open three new sets of notes: CARDS, PARTY and ROYAL. They are chosen on the map and fall in every mode. Every set has three different shapes, so the lanes can still be told apart without their colours. | `StageArt.js`, `StageFX.js`, `Tour.js` | T6, `tour.test.mjs`, `stage.test.mjs` |
| Power-ups | ENTER catches a star. Until now that took the mouse or a finger, while both hands were on the keys. ENTER that takes a star does not count as a key for a note. Each of the six has its own shape, and all but the shield a sign on it; the call says what it does (the sentences were in the code and never shown), and a badge under the score shows what is at work and for how long. A star floats aside, so it does not cover the next rival, and blinks before it goes. With REDUCED MOTION it stands still and turns pale instead. | `Powerups.js`, `PowerupView.js` (new), `GameScene.js` | C9, C9b, `tour.test.mjs` |
| Glass buttons | Phaser worked out the curves of every button anew in every frame. For the settings page that was 11 ms a frame on a fast computer, two thirds of the time there is. Each kind of button is painted once now, and the page takes less than 2 ms. The gradient is smooth instead of broken into triangles, and without WebGL the buttons have their colours, which they had never had there. | `GlassUI.js` | B1b, `tour.test.mjs`, by eye |
| The menu | The words on DANCER LAB, SETTINGS, LEADERBOARD and LIVE RACE are white. In the colour of their frame, purple on dark purple, they were hard to read. ENTER starts a run, T opens the tour; not behind an open window. | `MenuScene.js` | T0, by eye |
| Upright phones | The whole game is one picture, and on an upright phone it is small. Below it stands now how to get a larger one: turn the phone sideways. During a run the pads for the thumbs have that room. | `TouchPads.js`, `main.js` | F6b |

**What stays the same:** the endless run (its dice, health, tempo and score), charts, ghosts, live races, the score check and every saved setting. A stage is no run for the board: nothing of it is sent, it is not kept as a ghost, and it touches no high score. Only ENEMIES DEFEATED on the menu counts its rivals. There is one new scene (`TourScene`), two new storage keys (`shuffleRushTour`, `shuffleRushNoteSkin`), and no new registry key, asset or CDN script.

## v2.6.0 — installing
v2.6.0 has 54 scripts, all of them in the project root.
- **From v2.5.1, replace** `Dancer.js`, `Enemy.js`, `GameScene.js`, `GlassUI.js`, `main.js`, `MenuScene.js`, `Powerups.js`, `StageArt.js`, `StageFX.js`, `ThemeManager.js`, `TouchPads.js` and `SHUFFLE_RUSH_V2_NOTES.md`, and **add** `PowerupView.js`, `Tour.js`, `TourScene.js` and `TourView.js`. Without these four the game does not start.
- **From an older version,** copy all 54 scripts, `THIRD_PARTY_NOTICES.md` and this file over what is there. What is said below about `index.html`, `assets/` and `LeaderboardConfig.js` (v2.5.1, installing) still holds.

## v2.6.0 — how hard the stages are
How often a made-up player clears a stage who hits a fixed share of the notes, 10,000 tries each, with the game's own dice:

| Hits | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| 60 % | 99 % | 26 % | 17 % | 7 % | 15 % | 14 % | 5 % | 1 % | 0 % |
| 70 % | 100 % | 84 % | 76 % | 61 % | 72 % | 69 % | 59 % | 29 % | 3 % |
| 80 % | 100 % | 100 % | 99 % | 99 % | 99 % | 99 % | 99 % | 89 % | 75 % |
| 90 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |

A stage takes 40 to 80 seconds. The table says how forgiving the health is. It does not say how much harder smoke, late notes or lane changes make it to hit the notes; only people can tell that.

## v2.6.0 — how it was tested
- **In Node:** nine suites with 497 checks (`node tests/all.mjs`; `tour.test.mjs` is new, with 60), and 29 for the online board's adapter. The endless run is compared with its old numbers there: the same dice, the same health of the rivals, the same price of a miss.
- **In Chromium:** 133 checks (`runtime-test/`). Group T is new: the map with mouse and keyboard, the whole first stage played note by note up to its boss and its stars, a lost stage, all nine stages, an endless run after a stage. Group W runs only when it is asked for (`ONLY=W`): a script plays the whole tour, from the map to the last boss, which takes about ten minutes.
- **Deliberate mistakes:** twenty-five put into a copy one at a time, among them a stage that writes the high score, notes that fall over the card, and an ENTER that also hits a note. All were noticed.
- **Work per frame** (median, on one fast computer): the endless run 1.8 ms (v2.5.1: 1.9), stage 9 about 2, the menu 1.1 (1.1), the map 0.6, the settings page 1.6 (11).

## v2.6.0 — honest limits
- **No person has played the tour from beginning to end.** A script has: nine stages in a row in about nine minutes of playing, with one note in twelve let go and three stars everywhere. It hits like a machine, so whether the smoke and the late notes are fun is for players to say.
- **Not tried:** a real phone, Safari, Firefox. The words on the map are small on an upright phone.
- **The songs and pictures are not in this repository,** so all of this ran with stand-ins for them.
- **Stars live in this browser only.** Who edits the storage can give themselves stars; that opens notes to look at and touches no leaderboard.
- **A generous TIMING setting makes stars easier.** That is on purpose: the tour is not a competition.

---

# SHUFFLE RUSH v2.5.1 — The world's scores where players look for them (Claude, Dec 28, 2026)

**The online board and the live races have been running since Dec 28, 2026.** v2.5.1 shows the board in two places where players look: in the menu's LEADERBOARD window and on the end screen. It also stops the ghost when your run ends. Nothing changes on Supabase. Each line names the check that proves it.

## v2.5.1 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| LEADERBOARD on the menu | The world's ten best stand next to the runs of this device. Until now this window knew only this device, and the world's list was under SETTINGS → MORE → LEADERBOARD. Without a list to show it says LOADING…, NO RECORDS YET, NO CONNECTION or, with sign-ins off, COMING SOON. CLEAR stands under this device's list and empties only that one. With `SUPABASE_CONFIG = null` there is one list, as before. | `MenuScene.js` | G3d, G10c, G10e, G11 |
| Your place in the world | After SAVE SCORE the rank of this run stands under the button. When there is no answer, it says that the run is sent later, and a run that does not go to the world's board says that. Until now the rank was only in the browser's console. | `GameScene.js` | G10b, G10d, `game.test.mjs` |
| The ghost at the end | Its score stays what it was at the moment your run ended, also when the ghost loads only after that. Until now it went on counting on the GAME OVER screen. | `GameScene.js` | G10b, G10f, `game.test.mjs` |

## v2.5.1 — online since Dec 28, 2026
- **What was done on the project,** in the order of "going live" (v2.4.1, then v2.5): resumed, `docs/leaderboard.sql` run, `submit-score` deployed, anonymous sign-ins turned on. At the last look the security advisor had no findings.
- **The two live checks:** `live_check.mjs` 12 of 12, `live_race_check.mjs` 5 of 5.
- **The game itself on the real project** (v2.5.0, Chromium on a computer): a run saved on the end screen stood on the board, the world's best run came along as a ghost, and two live races against a scripted player ended the same way on both sides. A run whose sign-in had been lost waited, and went up at the next start.
- **The board starts empty.** All test runs and test players were deleted afterwards.
- **It can fall asleep again.** Supabase pauses a free project after about a week with little activity. The game then goes on with this device alone, and **Resume project** in the dashboard brings the board back.

## v2.5.1 — installing on Rosebud
This list is for every older version. v2.5.1 has 50 scripts, all of them in the project root.
- **From v2.5.0, replace** `GameScene.js`, `MenuScene.js` and `SHUFFLE_RUSH_V2_NOTES.md`.
- **From v2.4.0 or v2.4.1, replace** `ImageUploadScene.js`, `LeaderboardService.js`, `Powerups.js` and `SettingsScene.js` as well, and **add** `LiveRace.js` and `RaceView.js`. Without these two the game does not start.
- **From v2.3.0 or older, or if you are not sure which version is there,** copy all 50 scripts, `THIRD_PARTY_NOTICES.md` and `SHUFFLE_RUSH_V2_NOTES.md` over what is there. The licences in `THIRD_PARTY_NOTICES.md` have to travel with the code of others.
- **Keep** `index.html` (it has not changed since v2.0; from a version before that, take it from here) and the whole `assets/` folder.
- **`LeaderboardConfig.js` decides whether the game is online.** The one from here switches on this project's board and live races. Keep yours if you have put your own Supabase project into it, or if it says `null` and the game is to stay offline.
- **Leave out** `tests/`, `runtime-test/`, `docs/`, `supabase/`, `tools/`, `node_modules/` and the other `.md` files.

## v2.5.1 — how it was tested
- `node tests/all.mjs` → **437 of 437** in eight suites. `runtime-test/` → **117 of 117** in headless Chromium, in one go.
- The new checks on the code of v2.5.0, to see whether they notice: six in `game.test.mjs`, and G10b, G10c, G10d, G10e, G10f and G11 failed. G3d passed, because without an online board the window has not changed.
- By eye: the window with both lists, with one, without a connection, and the end screen with the rank.

## v2.5.1 — honest limits
- **The rank is that of this run at that moment:** one more than the number of runs with a higher score. It is not that of your best run, and it does not change while you look at it.
- **The names in the world's list are typed by strangers,** and more players see them now. The server puts PLAYER in place of a name with a word from the game's short list. A name that gets past it can only be taken off by the project's owner: delete its row from the table `scores` in the dashboard.
- **The new window and the new line met only the stand-in for Supabase,** with the real client library and the real score check. No test run was put on the real board for them.
- **Not tried** on a phone, in Safari or Firefox, on Rosebud or itch.io.

---

# SHUFFLE RUSH v2.5.0 — Live races between two players (Claude, Dec 25, 2026)

Two players can race each other live: the same song from the same start, the same notes, and each sees the other's score and combo while playing. **They have been running since Dec 28, 2026 (see v2.5.1).** When there is no connection, or the project is paused, the window says NO CONNECTION; with anonymous sign-ins off it says LIVE RACES ARE NOT SWITCHED ON YET. A run alone is what it was in v2.4.0. Each line names the check that proves it.

## v2.5 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| Finding each other | LIVE RACE on the menu. One player opens a room and passes its code on: five letters and digits, none of which look alike. The other one types it in; small letters, spaces and dashes are fine. | `RaceView.js` (new), `LiveRace.js` (new), `MenuScene.js`, `LeaderboardService.js` | L1, L12, L13, `race.test.mjs` |
| The same race for both | The room picks one of the six songs that come with the game. Both start it at the same moment, get the same notes and the same power-up stars, and play by the TIMING and NO-FAIL of the player who opened the room. | `LiveRace.js`, `RaceView.js`, `GameScene.js`, `Powerups.js` | L2, L4, `game.test.mjs`, `race.test.mjs` |
| While you play | The line under your score, where the ghost's is in a run alone, shows the other player's name, score and combo, and how far ahead or behind you are. It also says PAUSED, NO SIGNAL or FINISHED. | `RaceView.js` | L3, L16, `game.test.mjs` |
| The end | A race is over with the song, or with a player's health. Whoever is done first waits for the other's final score; then both see YOU WIN!, YOU LOSE or A DRAW! TRY AGAIN is a run alone. A new race needs a new room. | `RaceView.js`, `GameScene.js` | L5, L6, `game.test.mjs`, `race.test.mjs` |
| A lost connection | A short drop mends itself, and the race goes on. After 12 seconds without a sign from the other page the race is off (30 before the start, and while the other player has paused): both players are told, and both runs go on as ordinary ones, with their song, their score, the rules they began with and new notes. A page that gets closed still says goodbye, so the other player knows at once. | `LiveRace.js`, `RaceView.js`, `GameScene.js` | L7, L8, L9, L11, `game.test.mjs`, `race.test.mjs` |
| The other player is a stranger | Of what comes in, the game takes only the fields it knows, of the right type and within limits. A flood of messages ends the race, not the run. Names are cleaned like those on the board. The other player's score is shown and never saved. | `LiveRace.js` | L10, `race.test.mjs` |
| Playing alone | As before, also offline or with the project paused: then the window says NO CONNECTION, and START plays. With `SUPABASE_CONFIG = null` there is no button, and nothing leaves the page. | `MenuScene.js` | L14, L15, and every check of v2.4 |

There is no new registry key, scene, settings row or CDN script. The messages go through Supabase Realtime, on the supabase-js client that the online board already loads, and nothing changes in the database.

## v2.5 — going live
Steps 2 to 4 were done on Dec 28, 2026 (v2.5.1). Steps 1 and 5 are still open.

1. Publish the game (v2.5.1, installing on Rosebud). Both players need v2.5.0 or newer.
2. Wake the Supabase project. It is paused (seen on Dec 25, 2026): open it in the dashboard, press **Resume project** and confirm. Supabase pauses a free project after a week with little use of its database. A race doesn't use the database, so races alone may not keep it awake.
3. Turn on anonymous sign-ins: supabase.com/dashboard/project/ytspdwpkwusgynjetnap/auth/providers → "Allow anonymous sign-ins" → Save. This opens the online board as well, so take the board's own steps first (v2.4.1, pull request 3).
4. Run `node tests/live_race_check.mjs` (once before that, `npm install` in `runtime-test/`). It plays one whole race between two made-up players over the real Supabase. If it can't, it says what is missing. That can be one more switch: "Allow public access" under Realtime → Settings. By Supabase's documentation it is on unless somebody turns it off; how it stands in this project was not looked up.
5. Race once with two devices on two networks, for example a laptop at home and a phone on mobile data.

## v2.5 — installing on Rosebud
v2.5.0 has 50 scripts. New are `LiveRace.js` and `RaceView.js`; without them the game does not start. What to copy from which version is under v2.5.1 now. (The list that stood here forgot `ImageUploadScene.js` and `SettingsScene.js`, which have changed since v2.4.0.)

## v2.5 — found, fixed
All were faults of the new races, found by the browser suite (1, 2) and by a review bot on the pull request (3, 4):
1. **The players got different notes once one of them sped up.** At a change of tempo a page can lose a beat, and every note depended on the one before. In a race the dice are now thrown for the whole song from its start, and the note of a lost beat comes with the next one.
2. **A page that was closed did not get its goodbye out,** so the other player waited 12 seconds. supabase-js hangs up on the same browser event, and a browser calls whoever has listened longest first. The game now listens from the start.
3. **A note could still get lost.** If a lost beat and the next one both had a note, only one of the two came. Now the second one moves on by a beat.
4. **If a page failed to get the song ready, both players waited for good.** Now both are told that there is no race.

## v2.5 — decisions, and why
- **Each game counts its own score, and the other one believes it.** A referee would have to be a server that knows every note, and there is none. So a race is for two people who trust each other. What you can save after a race is your own run, and it passes the same score check as any other (L5).
- **Built-in songs only.** Both games have them. An uploaded song is on one device, and sending it across would mean passing on a file that may be licensed.
- **Public rooms.** Whoever knows the code gets in. Private rooms need access rules in the database, a change that can follow if rooms are ever disturbed.
- **Races wait for the sign-in all the same,** although Supabase's documentation lets anybody with the publishable key into a public room. So one switch turns on the board and the races together, and private rooms would need the sign-in anyway.
- **The song and its beat are set.** No next song, playlist, RESTART or TAP TEMPO during a race, and no charts. Pausing is allowed, and the other player sees it (L16).

## v2.5 — how it was tested
- `node tests/all.mjs` → **412 of 412** in eight suites (v2.4.0: 339). `race.test.mjs` is new: whole races in Node over a made-up network that is slow, loses three messages in ten, goes silent or closes, and 40,000 damaged messages. In `game.test.mjs` two game scenes race each other.
- `runtime-test/` → all **106** checks passed in headless Chromium (v2.4.0: 90), group by group (`ONLY=…`), each group at its first try. The whole suite in one go had stopped before that, with ten failures at 2 frames a second: other programs kept the computer at its limit.
- In group L two pages race each other through the real supabase-js client. A small WebSocket server stands in for Supabase Realtime, and Auth is imitated as well. The two songs began 0 to 23 ms apart, and 73 ms once when the computer was overloaded.
- `tests/supabase_adapter.test.mjs` → **23 of 23**.
- A run alone gets the notes it always got: old and new code on the same dice, 200 runs of 1,000 beats with fever and changes of tempo, and every note was the same.
- `tests/live_race_check.mjs` was tried against the stand-in only: with everything on, with sign-ins off, with public rooms off, and without a connection. And once with an address that doesn't exist, which is how a paused project looks from outside.
- By eye: the window, a room, the countdown, both players in mid-race, won, lost, a lost connection, and the ordinary end after it.

## v2.5 — honest limits
- **When v2.5.0 was finished, no race had been run over the real Supabase.** The stand-in speaks the protocol the way the client library writes it. Since Dec 28, 2026 races have gone over the real service as well (v2.5.1).
- **Not tried** between two networks, on a phone, in Safari or Firefox, on Rosebud or itch.io, or with the real songs.
- **Whoever knows a code can listen in, send nonsense or end the race.** Every room has a new code, one of 8 million, and there is nothing to see but names and scores. A changed game can claim any score.
- **The same start, but not the same finish.** The song speeds up with each player's own run, so one is done before the other. A pause holds up only the player who takes it; during the countdown that means a later start. Fever and double time bring more notes to the one who has them.
- **A browser that crashes or a phone without network** is noticed after 12 seconds. Before the start, and when that player had paused, it takes 30.
- **Supabase's free plan** allows 100 messages a second and 2 million a month, and a race message counts twice (sent and received). While both play, a race takes at most 8 a second, and 2 more each time somebody pauses or goes on. So about a dozen can run at once, and three minutes are about 1,400 messages at most.
- **A run can lose a beat when it speeds up,** about one time in four. That is not new: v2.4.0 does the same. Alone, the next note just comes a beat later, so it was left as it is.

---

# SHUFFLE RUSH v2.4.1 — Online board: the limit holds, and no run is stored twice (Claude, Dec 25, 2026)

v2.4.1 closes the two findings on the online board that v2.4.0 left open, because they need a change in the database and a new deploy. The rest of the game is untouched. Merging it changes nothing on Supabase: that takes the steps under "going live", in their order.

## v2.4.1 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| The limit holds | Looking at a player's last minute and storing the run are one step in the database, and a player's attempts go through it one by one. Of eight runs sent at the same instant, five get in and three are told to wait. Until now all eight got in. | `docs/leaderboard.sql` (`submit_score`), `handler.js` | `function_handler.test.mjs`, `leaderboard_sql.test.mjs`, `live_check.mjs` |
| No run twice | The game gives a run its id before it sends it for the first time, and the database takes an id once per player. When the answer to a stored run is lost on the way, the game sends the run again and gets the place it already has. The same goes for two open tabs that send the same waiting run, also one that v2.3 left there without an id. | `LeaderboardService.js`, `docs/leaderboard.sql`, `handler.js` | `supabase_adapter.test.mjs`, `leaderboard_sql.test.mjs`, `run.mjs`, G10 |
| Refused attempts count | A forged or broken run uses up one of the five attempts a minute. Until now nothing counted them, so forged runs could be tried out without end. | `docs/leaderboard.sql` (`score_refusals`), `handler.js` | `function_handler.test.mjs`, `leaderboard_sql.test.mjs` |
| Only the run is stored | Anybody can read a replay on the board. The function now stores only the fields it has checked. Until now a sender could add up to 512 KB of any text to a run, and the board would have handed it to everybody. | `handler.js` | `function_handler.test.mjs`, `leaderboard_sql.test.mjs` |
| Older games | A game that sends no id gets its runs in as before. The limit holds for it too, but a run it sends again counts as a new one. So does a run that an older game had stored and still had waiting when it was updated. | `handler.js` | `function_handler.test.mjs`, `leaderboard_sql.test.mjs` |

## v2.4.1 — going live
Steps 1 to 3 and the live check were done on Dec 28, 2026 (v2.5.1). Step 4 is still open.

Four steps, in this order. Once the project is awake, the board works after each of them.

1. **Project.** Supabase has paused it (seen on Dec 25, 2026). Open it in the dashboard, press **Resume project** and confirm. Data and settings come back as they were, up to a year after the pause. Supabase pauses a free project whenever a week goes by with little activity, so this one will pause again after the next quiet week, and the board with it. Best resume it when the other steps can follow soon. A few requests to the database each day keep it awake, and a warning comes by mail about a week before.
2. **Database.** Run the whole of `docs/leaderboard.sql` in the project's SQL editor, or as a migration the way v2.3 went in. Every run on the board stays, running it twice does no harm, and the function that is deployed today keeps working. The editor may ask whether you are sure: the file takes a few rules away and puts them back at once (`drop … if exists`). Then check who may call the new function:
   ```sql
   select r.rolname as role, has_function_privilege(r.rolname, p.oid, 'execute') as may_call
   from pg_proc p, pg_roles r
   where p.proname = 'submit_score' and r.rolname in ('anon', 'authenticated', 'service_role')
   order by 1;
   ```
   `service_role` has to say true, the other two false. The security advisor had 0 findings and should still have none. Once anonymous sign-ins are on, it may list the rules of both tables for information (0012: anonymous players share a role with signed-in ones). For this board that is right.
3. **Function.** Deploy `supabase/functions/submit-score/`: all three files, with verify_jwt on. Do it in the dashboard, or from this folder with the Supabase CLI:
   ```
   supabase functions deploy submit-score --project-ref ytspdwpkwusgynjetnap --use-api
   ```
   From here on the limit holds for every version of the game, names are cut by the rule of v2.4, and nothing but the run itself is stored.
4. **Game.** Publish `LeaderboardService.js` and this file. From here on no run is stored twice. (What to copy from an older version is under v2.5.1.)

**Then the live check,** as soon as anonymous sign-ins are on (see v2.3, honest limits) and before you tell anybody about the board: `tests/live_check.mjs` should say **12 passed, 0 failed**. Its first lines say how to run it, and how to delete the four rows it leaves on the board. If "the same run once more" fails with a 201, the old function is still deployed ("eight more runs" mostly fails along with it). If the honest run gets a 502, step 2 is missing. If the sign-in already fails with "fetch failed", the project is paused again: step 1.

**In the wrong order** no run is lost. Function before database: the function answers 502, and the runs wait in the game (the newest 20) until step 2 is done. Game before function: the board works as in v2.4.0. While the project is paused, the runs wait in the game as well.

**The way back:** deploy `supabase/functions/submit-score/` as it was in v2.4.0. The database can stay as it is.

## v2.4.1 — decisions, and why
- **The score check stays in the Edge Function.** Only counting and storing moved into the database, because only there can they be one step. The rules still exist once, in `ScoreRules.js`.
- **A run that comes again is answered before the limit is looked at,** so it never uses up an attempt.
- **The attempt that is one too many is not counted itself.** Otherwise a game that keeps asking would never get in again.
- **It gets a 429 and not the reason, also when the run is a bad one.** The reason would tell a forger what to change next, and then the limit would be no use against trying things out.
- **What counts as refused:** everything that is turned down once the session has been checked. That is a body that is too large or broken, a board that isn't online, a run that breaks the rules, and a row the database refuses. A missing session, or a database that can't be reached, doesn't count.
- **A copied run still gets in,** like a forged one that obeys every rule (v2.3, honest limits). Whoever downloads a replay from the board can send it under a name of their own. Refusing runs that are exactly alike would help little: change one number, and it is another run.

## v2.4.1 — how it was tested
- `node tests/all.mjs` → **357 of 357** in seven suites (339 in v2.4.0). These suites have no database. They use a stand-in for `submit_score`, and `leaderboard_sql.test.mjs` plays the same calls on both and compares every answer.
- `tests/supabase_adapter.test.mjs` → **29 of 29**. `tests/leaderboard_sql.test.mjs` → **40 of 40** in PostgreSQL 19.0 (PGlite), with the real function code on the real SQL, and with the upgrade from v2.3's schema, which is the one the live project has.
- The same suites on the code of v2.4.0, to see whether they notice: all eight runs of one instant got in, the run that was sent again was there twice, and forged runs were never told to wait.
- `tests/live_check.mjs` → **12 of 12** against an imitation of the project on one computer: the real supabase-js, the real function code and the real SQL, over HTTP. With the function of v2.4.0 the repeated run was on the board twice, and all eight runs got in, except once when they happened to arrive one after the other.
- Every step of going live and both wrong orders, on the same imitation, with the game of v2.4.0 and of v2.4.1.
- `runtime-test/` → all **90** checks passed in headless Chromium, group by group (`ONLY=…`), N2 at the second try. G10 now also checks the id. Other programs kept the computer busy, and a run of the whole suite had 87 of 90: C12 got only 3 frames a second, and U12 and U7 ran into the bug below.

## v2.4.1 — found on the way, fixed apart from this
- **Dancer Lab (in v2.4.0 too):** whoever left the Lab while its progress window was up couldn't add any files after that, until the page was reloaded. The fix is a change of its own: "v2.4 — found, fixed", number 21.
- **The command that installs PostgreSQL for `leaderboard_sql.test.mjs`** took away `node_modules/phaser/`, a stand-in that belongs to this repo, and five of the seven suites failed after it. The head of that file now has a command that leaves it alone.

## v2.4.1 — not tested
- **Nothing was run on the live project,** neither the SQL nor the function. It was paused at the time. (Both have been running there since Dec 28, 2026, see v2.5.1.)
- **Two attempts inside the database at the very same moment.** The database of the tests has a single connection. It shows that an attempt holds its player's lock until it is done; the race itself is what `live_check.mjs` is for.
- **Deno.** There was none at hand. `deno_function.test.mjs` is adapted and ran with Node in Deno's place (8 of 8). `index.ts`, the only file that uses Deno, is unchanged.
- **The live project's Postgres version** was not looked up. The SQL needs PostgreSQL 13 or newer. (It is 17.)

---

# SHUFFLE RUSH v2.4.0 — Finishing pass (Claude, Dec 23–24, 2026: rhythm, stage, uploads, menu, phones, then two reviews)

v2.4.0 puts v2.3.0 on this repo's flat layout, keeps the safety fixes that only `main` had, and then works through what the game is meant to be: notes that are always on the beat, a show that moves with the song, and uploads you can play as or against. Each line names the check that proves it.

## v2.4 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| Notes on the beat | Music, notes and beat share one tempo. A run that speeds up speeds up the song too (128 BPM up to 1.5×, then notes in double time). Every note lands on a beat, takes at least 0.6 s to fall, and stays on the beat after a slow frame. | `GameScene.js`, `Conductor.js` | `rhythm.test.mjs`, `game.test.mjs`, C16 |
| Finding the beat | New detector: tempo and first beat right on 20 of 20 test songs (the old one: 12 of 20). Below 35% confidence the game offers TAP TEMPO, also in the pause menu, and remembers your answer per song. | `BeatDetector.js`, `TapTempo.js` | `rhythm.test.mjs`, C3 |
| Presses count when you make them | The game only saw a press with the next frame: as a rule 5–9 ms late at 60 frames a second, about 50 ms at 16, over 200 ms on a device that can hardly keep up. It now uses the time of the press itself. | `Conductor.js`, `GameScene.js`, `Calibration.js` | `game.test.mjs`, F3, F5 |
| The stage | Speakers, beams, halftone waves, a live equalizer, lightning in fever, confetti for a record, and dancers that move on the beat. Less than a quarter of v2.3's work per frame: 1.8 ms instead of 8.1, measured in turn on a laptop with a graphics chip. | `StageFX.js`, `StageArt.js`, `Dancer.js`, `Lightning.js`, `Callouts.js` | G6, G7, `stage.test.mjs` |
| Slow devices | Without WebGL, or after three seconds below 25 frames a second, the biggest lights go out and the notes stay smooth. | `Quality.js` | `stage.test.mjs`, C1–C16 (all on the Canvas renderer) |
| Play as, play against | Any picture, GIF or video in the Dancer Lab can be YOU or RIVAL. GIFs move, videos loop, and a video can bring its own sound. Broken files get a plain message. | `ImageUploadScene.js`, `Uploads.js`, `GifFrames.js` | U1–U7, `uploads.test.mjs` |
| Draw your own dancer | A 50×50 pixel editor with up to 12 frames, onion skin and live preview, and dancer packs to share as one file. | `PixelEditor.js`, `DancerPack.js` | U7, `uploads.test.mjs` |
| Menu and credits | Your dancers perform on the menu, on the beat of the menu song. | `MenuShow.js` | F4, G10 |
| Themes and backdrops | Nine themes (new: CANDY CHROME, LIME SODA, MIDNIGHT RAVE) and three new backdrops (FLOW, NET, GRID). NEON RUSH stays the default and looks as before. | `ThemeManager.js`, `Backdrop.js` | B2, N4, `stage.test.mjs` |
| Phones | Three thumb pads under the stage when you hold the phone upright. | `TouchPads.js` | F6 |
| Works without `assets/` | This repo leaves out the licensed songs and dancer art. A fresh clone now draws its own dancers and plays its own songs instead of a silent, empty stage. | `StandIns.js`, `DrawnDancer.js`, `Synth.js`, `Zzfx.js` | N1–N3 |
| One bad frame | A frame that throws no longer stops the game for good. | `main.js` | N3 |
| Flashes | The camera's flashes and the lanes' lights share one budget of three a second. From 180 BPM the lights on the beat answer every second beat, so the stage never pulses more than three times a second; the notes and the dancers keep every beat. A lane that is still bright turns red only when the budget has a flash left for that; otherwise it goes dim first. REDUCED MOTION stills the border on the beat as well. | `SafetyFX.js`, `StageFX.js`, `Juice.js`, `GameScene.js` | `run.mjs`, `stage.test.mjs`, G2, G2b, N5 |
| Leaving the page | A run pauses itself when the page goes out of sight, and waits in the pause menu. | `GameScene.js` | G2c |
| Songs the browser can't play | A song is added once the browser has decoded it. A file it can't read is refused with a plain message. One that was stored earlier is marked in the Lab, kept, and left out of the playlist; the mark goes when a second try can read it. | `Uploads.js`, `ImageUploadScene.js`, `GameScene.js` | `uploads.test.mjs`, U8, U10, U11 |
| Online board, charts, packs | Runs that could not be sent wait and go once. The newest 20 wait; an older one drops out. A browser that stores nothing claims no rank. Names are counted the way the database counts them. Charts saved at the same moment are all kept. Each uploaded song has a chart board of its own, and the runs v2.3 saved there are taken over. A very long GIF from an older pack is thinned out, not left out. The next enemy comes after half a second of play on every device, so a slow one no longer costs you the online board. | `LeaderboardService.js`, `Charts.js`, `DancerPack.js`, `ScoreRules.js`, `GameScene.js` | `run.mjs`, `uploads.test.mjs`, `game.test.mjs`, G10, G11, H1, H2b, H7 |
| Power-ups | A pause costs no power-up any time. The 12 s of DOUBLE DOWN are 12 s of play, and a star on the stage waits with the game. | `Powerups.js`, `GameScene.js` | `game.test.mjs`, `run.mjs`, C9 |
| Small things | A video's card shows its length. The empty Lab says that uploads stay in the browser. A tap on STORAGE says how much room is used. The credits name the open-source code. | `ImageUploadScene.js`, `SettingsScene.js`, `Uploads.js`, `CreditsScene.js` | U1, G4, `uploads.test.mjs`, `run.mjs` |

New registry keys: `playAs`, `playAgainst` (which upload is YOU and RIVAL; empty by default) and `liteShow` (not saved). Every older key, scene key and asset path is unchanged. Scoring is unchanged too. One rule in `ScoreRules.js` did change: a name is now cut after 16 whole letters, where it could cut a rare letter (one outside the usual alphabets) in half. The `submit-score` function on Supabase keeps the old rule until it is deployed again (v2.4.1, going live, step 3).

## v2.4 — please do this once
**Calibrate again** (Settings → LATENCY) if you calibrated an older version. The old offset contains the wait for the next frame, which the game now takes off itself: about 10 ms with keys or a mouse at 60 frames a second, more with a finger on the screen or on a slow device.

## v2.4 — installing on Rosebud
What to copy from which version is under v2.5.1. v2.3.0 had 30 scripts and v2.4.0 has 48; with only the first 30 the game does not start.
- **New in v2.4.0:** `Callouts.js`, `Dancer.js`, `DancerPack.js`, `DrawnDancer.js`, `GifFrames.js`, `Lightning.js`, `MenuShow.js`, `PixelEditor.js`, `Quality.js`, `SafeStorage.js`, `StageArt.js`, `StageFX.js`, `StandIns.js`, `Synth.js`, `TapTempo.js`, `TouchPads.js`, `Uploads.js`, `Zzfx.js`, and `THIRD_PARTY_NOTICES.md`.
- The scripts loaded from a CDN are the same four as before: Phaser, supabase-js, gifuct-js and lz-string.

## v2.4 — open-source work used
Lightning and ZzFX are used as code; the NET and FLOW backdrops follow ideas from Vanta and granim.js. Names, licences and links are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## v2.4 — found, fixed
1. **The first song never started** in a real browser: the code asked whether the scene was active while Phaser was still creating it.
2. **Notes drifted off the beat** whenever the tempo went up, because the song kept its old speed.
3. **The Dancer Lab went blank now and then** when two thumbnails of the same video were made at once.
4. **Made-up chimes clipped** (1.46 times full volume). They now stay below it.
5. **Without a graphics chip a frame took 88 ms.** Now about 40.
6. **The stage pulsed up to five times a second.** A run reaches 300 BPM, and rings, glow, border, bars and the camera's lean answered every beat. A lane also lit up fully on every hit, and those lights were not counted as flashes.
7. **"TRACK ADDED" for a file that would never play.** Phaser only writes a failed decode to the console. A run then said LOADING THE SONG… twice a second, for good.
8. **Coming back to a hidden page dropped you into the middle of the run.** It now pauses itself.
9. **A song uploaded twice under one name** kept the old file after a reload.
10. **The whole-run rhythm test failed one run in sixty.** It was the test: when two notes landed in one frame it measured the second after the first had changed the song's speed. It now measures first, throws the game's own dice from a seed, and plays 100 runs.
11. **The Lab's CLEAR ALL button showed through the drawing window,** and a click there reached it. The window now covers the whole page.
12. **A song replaced while its old file was still being read** could drop out of the playlist, and one that could be read at a second try kept its "can not play" mark.
13. **A miss turned a lane red that was still bright,** one more flash that nothing counted. It counts now, and when the budget is used up the lane goes dim first.
14. **A good run on a slow device was refused online,** in v2.3 as well. The half second before the next enemy ran on Phaser's clock, which slows down with the picture. Once it took more than 2.5 s, the score check counted more defeats than the game had. It now runs on the run's own clock, the one the replay uses. A busy laptop brought this to light, in H1.
15. **A pause used up your power-ups.** DOUBLE DOWN, TIME DILATOR and SLOW GROOVE ran on the wall clock, and a star vanished from the stage while the game was paused. They run on the same clock as the next enemy now.
16. **A picture was called lost because a GIF was.** All GIFs are stored as one record. When the browser had no room for it, every picture added after that got "here until you close the page", although it was stored.
17. **A GIF frame that stays longer than a minute lost its time in a pack,** and a long GIF got shorter when two slow frames were made into one. A frame may now stay up to an hour; a GIF can say 11 minutes at most.
18. **The miss that ended a run could throw an error** when another note ran out in the same frame. The game went on, but that frame was lost.
19. **Without WebGL the halftone dots were white** in every theme, because that renderer ignores their tint. They are drawn in the theme's colour now.
20. **Two small ones.** The answer to a tap on STORAGE could turn up on a later visit to SETTINGS. The bubbles in the Dancer Lab did not know REDUCED MOTION.
21. **The Dancer Lab took no more files** once you had left it during an upload, in v2.3 as well. The progress window goes with the visit, but the Lab went on using it: the next upload failed, and each one after that got STILL WORKING ON THE LAST FILES until the page was reloaded. An upload now ends with the visit: the file it is at still goes in, the files after it do not, and the next visit can add more at once.
22. **A video could be deleted without asking.** DELETE in the VIDEO GALLERY asks SURE? first. Whoever left SETTINGS at that moment, or closed the gallery, was not asked the next time: one tap, and the video was gone.
23. **The playlist vanished** when it was closed and opened again within 0.3 seconds. Only its search box stayed, alone on the pause menu.
24. **The playlist stayed open when the run went on.** The pause button lies above the list, and pressing it there started the run again behind it. Whoever died like that had the list over GAME OVER and could not press TRY AGAIN. Going on closes the list now.

## v2.4 — how it was tested
- `node tests/all.mjs` → **339 of 339** in seven suites.
- `runtime-test/` → **95 of 95** in headless Chromium, with placeholder songs and dancers. The test's own player now says when it pressed, as a real key does; before, a busy computer made it late and two checks (H3, H5) failed now and then. The check of a pause (C8) failed when a note that was already past the line was on the screen, and no longer does. The check of the calibration (F3) tapped by the page's clock, which gets ahead of the sound on a busy computer; it goes by the sound now, and also fails when the wait for the frame is counted.
- `tests/supabase_adapter.test.mjs` → **23 of 23**: the real supabase-js client against a stand-in for Supabase that runs the real `submit-score` code.
- The update and a step back, in one browser on one storage: v2.3.0 with uploads, a chart and runs, then v2.4.0; and v2.4.0, then v2.3.0, then v2.4.0 again. Uploads, songs, charts, scores and settings are found each time, with two limits. YOU and RIVAL are empty once v2.3.0 has saved a setting. And v2.3.0 does not show the runs v2.4.0 saved on the chart of an uploaded song, because it looks under the old name; v2.4.0 still has them.
- Whole runs on the beat: 100 runs of 4 minutes with the game's own dice thrown from a seed, up to 300 BPM. The worst note was 0.00 ms off the beat.
- Work per frame, this version and v2.3 measured in turn: 1.8 ms and 8.1 ms.
- By eye: every screen on desktop and phone size, nine themes, seven backdrops.

## v2.4 — honest limits
- **Not tried on a real phone, or in Safari or Firefox.** Touch was tested with an emulated phone in Chromium.
- **Not tried with the real songs and dancer art,** which aren't in this repo. The new detector has only heard made-up songs.
- **The iPhone's ringer switch** may still mute the game in Safari.
- **The flash rule is a count, not a measurement.** The game counts its own flashes, lane lights and pulses on the beat and keeps them under three a second. The picture was not run through a photosensitivity analyser, and a video or GIF you upload can still flash as it likes.
- **Two findings on the online board were left open,** because they need a change in the database and a new deploy; v2.4.1 closes them. The function counted a player's runs of the last minute and stored the new run in two steps, so two runs sent at the same instant could both get past the limit of five. And a run whose answer was lost on the way was sent again and could be stored twice.
- **The credits name the open-source code, not each licensed song.** That list has to come from whoever holds the licences.
- **A video is copied to the stage on a timer,** whether or not it has a new frame. Asking the browser for each new frame (`requestVideoFrameCallback`) would save a little work. It was left out because it could not be tried in Safari here.
- **A file's type is taken from what the browser says and from its name,** and the content then has to decode. A file with neither is refused with a message; its content is not looked at to guess.
- **Multiplayer means ghost races:** your own best run, or the world's number one. Nothing is played live against another person. (v2.5.0 adds live races, see above.)
- **Not re-run for this version:** the SQL and Deno suites. The SQL changed in its comments only, and the function's own code passes its 22 checks under Node.

---

# SHUFFLE RUSH v2.3.0 — Recode Notes (Claude, Dec 7, 2026: server-checked online board, chart mode, three bug fixes)

v2.3.0 does R2–R4 of the v4 finishing pass: the online board, server-side score checking and the chart groundwork. It also covers the parts of R1 a workspace can do. Each line below names the check that proves it. Real devices, Safari and Firefox are still open; see "honest limits".

## v2.3 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| Server-checked scores (R3) | Online scores are written only by the Supabase Edge Function **submit-score**. It checks the player's session, allows 5 runs a minute, re-adds the run from its replay with the game's own rules and inserts with the project's secret key. That key lives in the function's environment and never reaches a browser. The rules file, `ScoreRules.js`, is the same file in the browser and on the server. A run the rules reject stays on the device and is never queued for retry. | `ScoreRules.js` (new), `supabase/functions/submit-score/` (new), `supabase/config.toml` (new), `LeaderboardService.js` | unit tests (400 simulated honest runs pass; 20 kinds of forgery rejected); `tests/function_handler.test.mjs`; `tests/deno_function.test.mjs`; `tests/supabase_adapter.test.mjs`; H1; G10 |
| Database v2.3 | The browser can only read scores, and can't read `user_id`. The replay size check now measures JSON text. Replays are kept for the top 100 only. The script is safe to run twice and upgrades a v2.2 install. | `docs/leaderboard.sql` | `tests/leaderboard_sql.test.mjs`, incl. the upgrade path |
| DOUBLE DOWN in replays | Each DOUBLE DOWN pick-up is written into the replay (`fx: [[ms,'D']]`), so the server can tell real doubled points from invented ones. | `GameScene.js`, `LeaderboardService.js` | H1 |
| Kill-count fix | Hits during the 500 ms before the next enemy appears no longer count as extra defeats. | `GameScene.js` | H2 |
| Calibration fix | The calibration offset now changes judgment; since v2.1 it had cancelled itself out. | `GameScene.js` | H3 |
| Chart mode (R4, groundwork) | Settings → MORE → **CHARTS**: OFF (random notes, the default) · PLAY SAVED · RECORD. In RECORD, you tap along to a song and each song is saved as its chart, snapped to the detected beat grid. In PLAY SAVED, a song with a chart uses it and loops until the run ends; its scores go to a per-song local board, `chart:<song>`. The browser console has `ShuffleRushCharts.list/get/download/import/remove`. | `Charts.js` (new), `GameScene.js`, `SettingsScene.js`, `main.js` | unit tests (format, recorder, spawner); H4, H5, H6 |
| Live project | Supabase project **Shuffle Rush** (`ytspdwpkwusgynjetnap`, us-east-1, free plan) was created in Max's org on 7 Dec. The v2.3 schema is applied as migration `shuffle_rush_leaderboard_v2_3`, and `submit-score` v1 is deployed with verify_jwt on. `LeaderboardConfig.js` points at the project; the URL and publishable key are public by design. **One switch is left: anonymous sign-ins.** Until it's on, the game reads Auth's public settings, makes no sign-in attempt, shows ONLINE BOARD: **COMING SOON** and queues runs, which go up once it's on. | `LeaderboardConfig.js` | Live, on the real project:
- the browser preflight to the function → 204 with CORS;
- no session → 401, and the publishable key as Bearer → 401;
- a valid JWT that isn't a player → our code asks Auth → 401;
- the top 10 is readable, `user_id` gives 42501 and a direct insert gives 42501;
- the Postgres privileges are as designed, and Supabase's security advisor reports **0 findings**.

Locally: G11, and 2 new contract checks for the COMING SOON path. |

New registry key, persisted in the settings bundle: `chartMode` ('off' | 'play' | 'record'). The rest of the registry contract is unchanged. `index.html` is unchanged, and there are no new CDN imports.

## v2.3 — decisions made while coding, and why
- **An Edge Function, not a SQL function, does the checking.** A SQL function would also work, but the rules would then exist twice: once in JavaScript for the game and once in PL/pgSQL. With the Edge Function, one JavaScript file serves both, and a test fails if the two copies ever differ. It also matches the R3 spec in the hand-off prompt.
- **The function keeps `verify_jwt = true` and also asks Auth who the caller is.** Only signed-in players get past the platform's check. Asking Auth as well means a deleted player can't keep posting. The secret key goes on the `apikey` header only: the new keys aren't JWTs, and a Bearer secret is rejected.
- **What the check can prove.** It re-adds every point:
  - PERFECT is worth 200, GOOD 150 and HIT 100, doubled only inside the 12 s after a recorded DOUBLE DOWN.
  - Each DOUBLE DOWN needs its own earlier defeat.
  - ENEMIES must fall between the fewest and the most defeats those hits allow. Two simulations with the shortest and longest plausible respawn delay give the bounds; a test shows a longer delay never yields more defeats.
  - Hits can't outpace one marker per beat at 300 BPM.

  It **cannot** catch a replay forged to obey every rule, such as a perfect bot. The notes are random on the player's device, so no server knows which notes fell.
- **Replays are stored for the top 100 only.** Ghosts race the top, and this keeps the free 500 MB database small. Placings below 100 are stored without a replay.
- **Chart boards stay on the device.** The server only knows the endless rules, and a chart can be denser than five notes a second. In PLAY SAVED a charted song loops, so one board means one song. A run that mixes songs goes to `chart:mixed`.
- **RECORD gives no score.** It saves when a song ends, when you switch songs or when you leave the run. Taps are snapped to sixteenths only when the beat grid is known, and are stored minus the calibration offset, so a chart sounds right to the player who recorded it.
- **Runs longer than 9,000 judgments are kept on the device.** Above that cap, a replay can't be checked. That is about 50–75 minutes of hard play; v2.2's cap was 6,000.

## v2.3 — found, fixed
1. **The v2.2 database refused long runs.** The size check measured uncompressed jsonb: a 6,000-judgment replay is 131 KB of JSON but 343 KB as jsonb, over the 256 KB cap. Anything over about 4,500 judgments would have failed to post. Found by a size probe in real Postgres (PGlite) before any live use. The check now measures JSON text (512 KB cap), and a full 9,000-judgment replay fits.
2. **Defeats were over-counted (a v1 bug).** For 500 ms after a defeat, the old enemy stays on screen with 0 HP. Every hit in that window ran the "defeated" code again: an extra ENEMIES count, an extra +10 BPM and an extra power-up roll. The next enemy also got the HP of a later one. Found while modelling enemy fights for the score check. Hits in the gap still score but no longer deal damage.
3. **Calibration did nothing (since v2.1).** v2.1 anchored markers to the scheduled beat and subtracted the calibration offset there. `Conductor.nowMs()` subtracts it as well, so the two cancelled out. Found while working out the clock maths for chart timing. Markers now sit on the raw audio clock, and H3 shows that a press on the raw beat is judged 120 ms early with a 120 ms offset.
4. **The browser test hid real 422 answers as a game error.** The first full run failed G10 on one console line: `Failed to load resource … 422`. Chromium writes that line itself for every refused request; here it came from the deliberately forged score. G10 now ignores exactly that line. The game logs nothing extra.
## v2.3 — how it was tested
- `node tests/run.mjs` → **128/128**. This includes 400 seeded honest runs: 30 s to 8 min, every timing mode, NO-FAIL, phone speed, pauses and respawn delays that lag. All of them pass the score check. It also covers a 60-minute run and a run where every defeat drops a DOUBLE DOWN. 20 kinds of forgery are rejected, each with the right reason. Drift guards fail if `GameScene.js`, `Powerups.js` or `Conductor.js` stop matching `ScoreRules.js`.
- `node tests/function_handler.test.mjs` → **22/22**. Every answer the function gives: preflight, 401/405/413/400/422/429/500/502/201, top-100 replay keeping, and a byte-identical rules copy.
- `DENO_BIN=… node tests/deno_function.test.mjs` → **7/7**. This runs the real `index.ts` under Deno 2.9.6 against a fake backend: it type-checks, serves, accepts an honest run, rejects a forgery with 422 and needs a session.
- `node tests/supabase_adapter.test.mjs` → **21/21**. The real supabase-js 2.119.2, then a fake gateway, then the real handler. It checks:
  - the browser sends only the publishable key and its session token;
  - the function stores the run as the player Auth names;
  - the secret key never appears in a browser request;
  - a tampered score gets a final 422;
  - the 6th run in a minute is queued, not lost.
- `node tests/leaderboard_sql.test.mjs` → **21/21**, in real PostgreSQL. It checks that the browser can't write or read `user_id`, the function can, a full replay fits, and the upgrade from v2.2 works.
- `runtime-test/` → **67/67** in headless Chromium. Group H covers:
  - real play passes the score check;
  - the kill guard, calibration and charts (record → play);
  - the CHARTS setting.

  G10 now runs the real game against the real function handler.

## v2.3 — honest limits
- **Not run here:** a GPU browser, Safari or Firefox engines, a real phone, or the real song and dancer assets. This workspace has only Chromium, and Playwright's browser downloads are blocked. That is still R1 of the finishing pass.
- **A forged replay that obeys every rule still passes.** See "decisions" above. Supabase recommends CAPTCHA on anonymous sign-ins; the game doesn't send a CAPTCHA token yet.
- **Anonymous sign-ins are off until you switch them on.** (They have been on since Dec 28, 2026, and the live check has passed, see v2.5.1.) Go to supabase.com/dashboard/project/ytspdwpkwusgynjetnap/auth/providers, turn on "Allow anonymous sign-ins" and press Save. Then run `SB_URL=https://ytspdwpkwusgynjetnap.supabase.co SB_KEY=sb_publishable_… node tests/live_check.mjs`. That is the one live round trip not yet run: sign-in, honest run 201, forged run 422, direct insert refused, top 10 and ghost. Everything up to Auth is proven live. The insert path is proven with the real handler under Deno and Node.
- **Live finding:** the platform's `verify_jwt` did *not* stop requests that carried no session or only the publishable key; the function's own check refused them. Keep that check if you ever edit `handler.js`.
- **The free plan pauses a project after a week without activity.** The game then falls back to local mode, and restoring the project is one click in the dashboard. With Maxfolio and Keystone paused, this is your one active project; the free plan allows two.
- **Charts are groundwork.** There is tap-to-record, the console helper and per-song local boards. There is no editor screen and charts don't go online. A chart recorded on one device sounds right with that device's calibration.

---

# SHUFFLE RUSH v2.2.0 — Recode Notes (Claude, Nov 24, 2026: leaderboard, safety, gallery, search, budget)

v2.2.0 does most of the v2.2 work that SUPERPROMPT v3 had handed to Cursor, and tests it the same way v2.1.1 was tested: in real headless Chromium. Each line below names the check that proves it.

## v2.2 — what changed
| Area | What it does now | Files | Proof |
|---|---|---|---|
| Leaderboard + ghost race (v3 Block 7) | Every named run goes to a local top 10 with its replay. The next run races your best as a ghost, shown as a line under the score with AHEAD/BEHIND. An optional online board (Supabase) uses anonymous sign-in, an offline queue and a fallback to local mode. | `LeaderboardService.js` (new), `LeaderboardConfig.js` (new), `GameScene.js`, `docs/leaderboard.sql` (new) | unit tests; `tests/supabase_adapter.test.mjs` 13/13; `tests/leaderboard_sql.test.mjs` 12/12; G1, G3, G3b, G10 |
| Flash safety + reduced motion | Camera flashes are capped at 3 per second (WCAG 2.3.1), and pure-red flashes are lightened. The REDUCED MOTION setting (which starts from the OS choice) turns off flashes and shake. | `SafetyFX.js` (new), `GameScene.js`, `main.js` | unit tests; G2 |
| Upload protection | The browser is asked to keep site data after the first stored upload. Settings shows STORAGE status; tapping it asks the browser (Firefox shows a prompt). iPhone users get a tip to add the game to the Home Screen. | `MediaLibrary.js`, `SettingsScene.js` | G4 |
| Video gallery (v3 Block 3) | Settings → MORE ▶ → VIDEO GALLERY has thumbnails, USE and a two-tap DELETE. The game plays the video you picked. | `SettingsScene.js`, `GameScene.js` | G5 |
| Re-theming (v3 Block 4) | Non-default themes re-skin the lanes, target zones, equalizer and the layers built before the theme applied. NEON RUSH is unchanged. | `GameScene.js` | G7 |
| Search (v3 Block 5) | A real text box over the canvas in the playlist overlay (`;`) and in the Dancer Lab. Typing never fires game keys. | `DomInput.js` (new), `GameScene.js`, `ImageUploadScene.js` | G8, G8b |
| Performance budget (v3 Block P) | PARTICLES FULL = v1 exactly. LOW = halftone spacing 56 and half the sparkles. OFF = one static layer with no ambient tweens. | `GameScene.js` | G6: 567 / 300 / 0 dots, with fewer objects and tweens at each step |
| Hardening (v3 Block 9, part) | Five restarts leave no stray `<video>`/`<input>`. Empty, .exe and oversized files are refused with a reason. A corrupt MP3 or broken MP4 is rejected without a crash. | — | G9 |
| Settings page 2 | "MORE ▶" holds MOTION · GHOST RACE · VIDEO IN USE · STORAGE · ONLINE BOARD, plus the gallery and a LEADERBOARD view. Page 1 is untouched. | `SettingsScene.js` | G4, G10 |

New registry keys, persisted in the settings bundle: `reducedMotion`, `ghostMode`, `selectedVideoKey`. Everything else in the v2.1.1 registry contract is unchanged. `index.html` is unchanged.

## v2.2 — decisions made while coding, and why
- **The board is 'endless', not per song.** A run chains random tracks (`playRandomTrack` on 'complete'), so one run isn't one song. If chart mode arrives, its boards would be `chart:<songKey>`.
- **The ghost is a score race on the play clock.** Markers are random every run, so a ghost can't replay the same notes. Events are `[ms, lane, P|G|H|M, scoreAfter]`, with pauses removed. A rules hash (timing mode + NO-FAIL) stops you racing a run made under easier or harder rules.
- **The video gallery is in Settings, not the Dancer Lab.** Settings already owns video upload, and the 3.7k-line Dancer Lab carries more risk.
- **supabase-js is loaded by dynamic import of a pinned esm.sh URL** (2.119.2), not through an import-map entry. `index.html` stays untouched, which keeps the Rosebud merge simple, and nothing extra loads in local mode.
- **`LeaderboardConfig.js` is committed with `null`.** This replaces v3's git-ignored `supabase_config.js`: there's no 404 in local mode, and the publishable key is public by design. Secret and service_role keys are refused in code.
- **Display names are 2–16 characters with a small ROT13-encoded blocklist.** Short words are whole-word only, so names like Grape, Nazir, Torpedo and Essex pass.

## v2.2 — found by running, fixed
1. **Clicking the playlist search box closed the playlist.** Phaser also listens for mouse presses on `window`, so a click on the DOM box was hit-tested against the playlist backdrop underneath. `DomInput` now stops pointer events at the box. Found by G8.
2. **The equalizer kept its rainbow in every theme.** `updateEqualizer` recolours the bars every beat, overwriting the theme colour. Non-default themes now cycle their own palette. Found by G7.
3. **Every Dancer Lab visit left two invisible file-upload boxes on the page (a v1 bug).** The Lab's clean-up was written as a `shutdown()` method, but Phaser 3 never calls a scene method by that name, and the method's `super.shutdown()` would have thrown if it ever ran. The boxes sat over the next screen, where a click in those spots could open a file picker. The clean-up now runs on the scene's shutdown event. Found by G9.

Found by review, fixed: the scene instance is reused across restarts, so the "run already submitted" flag and the ghost text are now reset at the start of each run.

## v2.2 — how it was tested
- `node tests/run.mjs` → **74/74** (46 from v2.1.1 + 28 new).
- `node tests/supabase_adapter.test.mjs` → **13/13**. This uses the real `@supabase/supabase-js` 2.119.2 against a fake Supabase server. It checks:
  - one anonymous sign-up, then session reuse;
  - the publishable key on `apikey`;
  - the session token on inserts;
  - top-10 and ghost query shapes;
  - the offline queue and its flush.
- `node tests/leaderboard_sql.test.mjs` → **12/12**. This runs `docs/leaderboard.sql` in real PostgreSQL (PGlite, WebAssembly) inside an imitation of Supabase's auth. It checks that:
  - anyone can read, but anon users can't insert;
  - a player can't spoof another player's `user_id` or forge `created_at`;
  - nobody can update or delete;
  - the checks on name length, score range and replay size hold.
- `runtime-test/` → **67/67** in headless Chromium: the 48 v2.1.1 checks plus group G. See `runtime-test/RUNTIME_REPORT.md`.

## v2.2 — honest limits
- **Same test limits as v2.1.1:** placeholder assets, software rendering, no GPU, no Safari or Firefox, no real phone. Rosebud's install gate and the finishing pass (`SUPERPROMPT_1_FINISHING_PASS_ShuffleRush_v4.txt`) cover that.
- **The online board has never met a live Supabase project.** The client library and the SQL are real; the server was faked. A point to check first, live: supabase-js 2.119.2 sends `Authorization: Bearer sb_publishable_…` on the anonymous sign-up. Supabase's migration guide warns about new keys in a Bearer header.
- **Row-level security stops spoofing, not fake scores.** A replay-checking Edge Function is the next step before advertising an online board.
- **`persist()` is a request, not a guarantee.** Safari decides by its own rules. A Home Screen web app is exempt from Safari's 7-day cleanup but keeps its own storage, separate from Safari's.
- **The flash cap covers camera flashes,** which are the full-screen ones. It is not a frame-by-frame photosensitivity analysis. Run one on real hardware before launch.
- **Not done:** chart groundwork (v3 Block 8, stretch).

---

# SHUFFLE RUSH v2.1.1 — Recode Notes (Fable Pass 3: BROWSER-VERIFIED)
**Date:** 2026-10-07 · **What changed since v2.1:** the whole game was booted and PLAYED in real headless Chromium (Playwright) by a 48-check harness, and the seven defects that only a real run could expose were fixed. 48/48 PASS. Report + screenshots + harness: `runtime-test/`.

## v2.1.1 — how it was tested (so you can judge the claims)
- Real Chromium (Playwright's headless build), vendored Phaser 3.70.0 ESM + locally bundled lz-string/gifuct-js (the CDN URLs are remapped in a TEST-ONLY copy of `index.html`; the shipped `index.html` is untouched).
- 45 generated placeholder assets under the game's exact filenames: solid-colour PNGs, short WAVs for SFX, and 14-second 128-BPM click tracks with a 0.25 s first-beat offset for the six songs — so the REAL in-browser BeatDetector had a known right answer.
- The harness drives the game like a player: real mouse clicks (menu hex, Settings pills), real keyboard presses (on-time and 150 ms late), real touch taps on an iPhone-emulated viewport, page reloads (IndexedDB), a pre-seeded legacy localStorage profile (migration), pause/resume, 4× CPU throttle, a real webm video (VideoActor bg + guest), calibration clicks, 5× scene restarts.
- Renderer note: headless Chromium has no GPU. WebGL (SwiftShader) runs the GameScene at ~1–2 fps, so the static-scene screenshots use WebGL (the real look) while the timing-sensitive groups run on Phaser's Canvas renderer at ~35 fps via a test-only `?forceCanvas=1` shim. The shipped game is unchanged (`Phaser.AUTO`).

## v2.1.1 — the seven defects found ONLY by running (all fixed, each now guarded by a check)
| # | File | Defect | How it showed up | Guard |
|---|---|---|---|---|
| 1 | `Juice.js` | `import Phaser from 'phaser'` sat INSIDE the JSDoc block → `Phaser is not defined` on the first hit burst (would have crashed every real run; Node's parser and my import audit both accepted it) | C10 crash | C10 |
| 2 | `MenuScene.js` | Phaser Polygon points are relative to the shape's TOP-LEFT; v1 passed centred points, so every hexagon rendered 60×70 px up-left of `(x, y)` — the hit area / label / bounds maths assumed `(x, y)`. DANCER LAB only responded in part of its visible shape; the new SETTINGS label floated outside its hex | pixel scan vs. nominal centre | A7a (stroke pixels centred on x=240 / x=90), A7 (real click on the centre routes), A7b (click outside does NOT) |
| 3 | `GameScene.js` | The Conductor (raw `setInterval`/`setTimeout`) was never destroyed on scene shutdown: beats kept firing into stopped scenes (TypeErrors on a destroyed camera) and every `scene.restart()` stacked another conductor — measured 2.3 → 3.9 → 6.6 → 7.0 beats/s | 130 errors after leaving a run; restart probe | C15 (beat rate stays ≈2.1/s across 3 restarts; 0 errors after stop) |
| 4 | `GameScene.js` | NO-FAIL skipped the 1-HP miss penalty but not the every-10th-miss COUNTER ATTACK (−5 HP) | HP 40 → 35 under NO-FAIL | C7 |
| 5 | `GameScene.js` | Markers targeted "spawn moment + travel" instead of the SCHEDULED beat, so landings were off-grid by the beat callback's jitter → now anchored to the Conductor's `atTime` (travel = 2 beats → lands exactly on a beat) | grid-offset measurement | C16 (every marker's target ≡ a grid beat, 0 ms) |
| 6 | `GameScene.js` | VIDEO GUEST panel (top-right) overlapped the song-info panel | screenshot 06 | screenshot 06 (now bottom-right, clear of enemy/lanes/instructions) |
| 7 | `MediaPipeline.js` | `.webm` is in the AUDIO extension list and that check ran before the video check → a `video/webm` upload went down the audio path | F1 `valid:false` | F1 |

## v2.1.1 — claims that were "yours to smoke-test" and are now PROVEN in-browser
Boot + hydrate lines, 0 errors · all 45 asset paths load · menu renders · Settings: 12 GlassUI rows over a live Backdrop, THEME/BACKDROP re-skin live, pills respond to real clicks · settings AND a 1.2 MB custom track survive a page reload (IndexedDB write-through verified in IDB before reload) · legacy localStorage migrates once, never twice · REAL `OfflineAudioContext` detection on the playing track → 128 BPM / 0.255 s and the live grid follows · marker motion driven by the audio clock with zero tweens · on-time AND late (+150 ms) keyboard hits register · untouched markers are swept as misses; HP drains by default, not under NO-FAIL · pause freezes markers, resume shifts targets by the pause length (no jump), beats resume · powerups (window ×1.4, orb drop, shield absorbs one miss) · juice + hitstop restore; SFX volume routed · hit registers under 4× CPU throttle · TIMING=relaxed accepts a 350 ms-early hit · 5× restart leaves no orphan `<video>`/`<input>` · a real webm becomes a live CanvasTexture, video bg + guest panel come up from the stored blob · calibration → 40 ms persisted · Credits + Dancer Lab boot · iPhone emulation: isMobile, 1.4× speed, a real touch tap in the lane scores.

## v2.1.1 — honest limits of THIS verification
- Placeholder assets: real dancer art, real songs and real SFX were not loaded here (filenames and loaders were). Rosebud's Phase 2 gate (`ROSEBUD_PROMPT_ShuffleRush.md`) is the first run with the real assets and the live esm.sh/jsdelivr import map, so it stays a gate.
- Software rendering only: no real GPU, no real phone, no Safari/Firefox. WebGL-only effects (`fillGradientStyle`) were rendered in the WebGL screenshots but all timing checks ran on the Canvas renderer.
- Measured but NOT changed: the GameScene keeps ~570 permanently-tweened halftone circles + 50 tweened particles + 8 speaker-ring Graphics alive (v1 design). JS was 97% idle in a CPU profile, so it is not a CPU problem on this machine, but it is the first place to look if a low-end phone stutters — `particleDensity` is the natural lever (Cursor block).
- Rosebud's own `index.html` machinery (ChatManager, ImageGenerator, ProgressLogger, OGP) was not loaded in the test copy.

---

# SHUFFLE RUSH v2.1 — Recode Notes (Fable Pass 2: audit + visuals + feel)
**Date:** 2026-07-22 · **Basis:** full Rosebud export (16 files read, 3 large scenes mapped + targeted-read) + roadmap research + 65-repo Grok flatten (cwilso/metronome pattern, gifuct-js, AudioStore, idb-keyval verified in source)

## v2.1 — what this second pass changed (on top of everything below)
Driven by the full-chat audit + the two research passes (Oct 2026). Every edit anchor-asserted; 46/46 tests.

| Change | Why (audit finding) | Where |
|---|---|---|
| **Conductor-driven marker rendering** — markers are positioned every frame from the audio clock; the fall tween is gone | Visuals and judgment used two clocks; under frame drops the circle trailed the true window | `GameScene._renderMarkers()` via `ConductorMath.markerProgress` |
| **Symmetric late window** — misses are swept at −300ms (scaled) instead of the tween's `onComplete` | **Real feel bug found:** v1 destroyed the marker the instant it reached the line, so a *late* hit was impossible (only early hits counted) | `GameScene._renderMarkers()` |
| **Pause fix** — markers are time-shifted by the pause length and the beat grid re-anchors to the track on resume | The Web Audio clock keeps running during pause; without this every marker would jump on resume | `togglePause()` |
| **{bpm, offset} cache** — replays re-apply the first-beat offset | v2 cached bpm only; the second play of a song sat off-phase | `playSpecificTrack()` |
| **TIMING mode** relaxed ×1.3 / normal / strict ×0.7 and **NO-FAIL** | Research: adjustable judge + no-fail are the two highest-value accessibility hooks in the genre | registry `timingMode`, `noFail` |
| **SFX volume routed** on 93 `sound.play` calls across 4 scenes | v2 wired music volume only | all scenes |
| **Backdrop.js** — aurora / vector / metro / off animated themed backgrounds (pure Graphics, no assets) | "more backgrounds, gradients, animations, smoothness" | `Backdrop.js`, registry `backdropStyle` |
| **GlassUI.js** — Frutiger-gloss buttons/panels/steppers | "visuals too": Settings was plain text | `GlassUI.js`, `SettingsScene.js` |
| **SettingsScene rebuilt** on GlassUI over a live Backdrop; theme/backdrop changes re-skin instantly | in-game customization that looks like the game | `SettingsScene.js` |
| **Menu + Credits palettes derive from the theme** | themes previously stopped at GameScene | `ThemeManager.menuPalette()` |
| Halftone dots + beat-ring tints themed | last hardcoded colors in GameScene | `GameScene` |

**Audit verdict on v2's own code:** the only defects found were the two above (cache + late window) plus the pause/clock interaction, all fixed here. Registry contract unchanged (3 keys added: `timingMode`, `noFail`, `backdropStyle`).

**Still honest limits (as written for v2.1; superseded by the v2.1.1 browser run above):** Cursor blocks 3 (Dancer-Lab video gallery), 5 (search UI wiring) and 7 (leaderboard/ghosts — planned on InstantDB then, on Supabase since 2026-11-24) remain deferred by design.

## What the v2 pass delivered
The five pillars of the expansion request, in dependency order:
1. **Timing foundation (P0)** — audio-clock Conductor replaces the drifting Phaser-timer heartbeat
2. **Crash-proof media** — IndexedDB persistence (the "lost on refresh" fix) + validated pipelines for **images, GIFs, any audio, and now VIDEO** (looping, with sound)
3. **Themes + juice + smoothness** — 6 Frutiger Metro palettes, floaters, bursts, hit-stop, beat flash
4. **Powerups** — 6 pickups with a tested effect engine wired into scoring/windows/misses
5. **Search + calibration + settings** — fuzzy SearchIndex, latency calibration, full SettingsScene

## File-by-file
| File | Status | What changed |
|---|---|---|
| `Conductor.js` | **NEW** | Web Audio master clock; 25ms/120ms lookahead scheduler ("Tale of Two Clocks", per cwilso/metronome in the repo flatten); `nowMs()` with calibration offset; `setBPM()` WITHOUT phase reset; `syncToPhaserSound()` aligns the beat grid to the playing track mid-song via `sound.seek`; exported pure `ConductorMath` |
| `RhythmSystem.js` | **REWRITTEN (shim)** | Now `extends Conductor` — every scene's `new RhythmSystem(scene, bpm)` keeps working, zero import changes |
| `BeatDetector.js` | **REWRITTEN** | v1 hardcoded 44100 in tempo math (48kHz files detected ~8% wrong — proven in tests) and never computed offset. v2: sample-rate-safe, `detectBeatGrid()` returns `{bpm, offset, confidence}`, legacy `detectBPM()` kept, pure fns exported |
| `MediaLibrary.js` | **NEW** | IndexedDB (`kv` + `blobs` stores); one-time migration from the legacy localStorage keys (real `Storage.get` API + real key names, verified against main.js); base64↔Blob bridge preserving the registry contract; `estimateUsage()` |
| `MediaPipeline.js` | **NEW** | `validateFile` with HONEST caps (image 10MB / gif 15MB / audio 40MB / video 80MB — replaces the contradictory 1GB-vs-5MB doc claims); safe `prepareImage` (createImageBitmap + downscale), `prepareAudio` (Safari-safe decode + beat grid), `prepareVideo` (metadata probe with timeout) |
| `VideoActor.js` | **NEW** | Looping video → live Phaser CanvasTexture at capped fps/size; muted-autoplay compliant, sound unlocks on first tap — powers video backgrounds AND the "play against a video" guest |
| `ThemeManager.js` | **NEW** | 6 palettes (neonRush = shipped default, vaporDusk, metroGlass, sunsetDrive, acidPop, monoIce); persists via registry; `applyToGameScene` feeds `neonColors`, `laneConfig` colors, and the existing `Player/Enemy.setThemeColor()` |
| `Juice.js` | **NEW** | shake, tween-safe hit-stop, themed bursts, ambient glyph floaters, per-beat border flash — all gated by `juiceOn`/`particleDensity` settings |
| `Powerups.js` | **NEW** | TIME DILATOR, GROOVE SHIELD, DOUBLE DOWN, COMBO KEEPER, SECOND WIND, SLOW GROOVE; drop-roll on enemy defeat; tappable orb spawner |
| `SearchIndex.js` | **NEW** | Dependency-free fuzzy search (exact>prefix>substring>subsequence, weighted keys) for track/dancer galleries |
| `Calibration.js` | **NEW** | 8 audio-clock-scheduled clicks; median tap delta → `latencyOffsetMs`, which Conductor subtracts in `nowMs()` |
| `SettingsScene.js` | **NEW** | Theme picker, JUICE toggle, particle density, music/SFX volume, latency calibration, VIDEO upload + VIDEO BG / VIDEO SOUND / VIDEO GUEST toggles, back |
| `main.js` | **REWRITTEN** | Async top-level-await boot: open IDB → migrate → hydrate registry (contract unchanged) → Phaser; write-through persistence registry→IDB with blob diffing; settings bundle; SettingsScene registered; legacy localStorage demoted to small-metadata cache |
| `GameScene.js` | **16 surgical edits** (anchor-asserted) | judgment + marker targetTime moved to `rhythmSystem.nowMs()` (audio clock); windows/travel/score routed through powerups; shield/combo-keeper interception in `handleMiss`; powerup drops on enemy defeat; juice on beat + on hit; `detectBeatGrid` + `syncToPhaserSound(offset)` in `playSpecificTrack`; music volume from settings; `_setupVideoLayers()` (video bg + video guest); theme init + shutdown cleanup |
| `MenuScene.js` | **1 edit** | SETTINGS hex button beside DANCER LAB |
| `ImageUploadScene.js`, `Player.js`, `Enemy.js`, `CreditsScene.js`, `AdManager.js`, `UIManager.js`, `StageManager.js`, `index.html` | untouched | copied verbatim; UIManager/StageManager/AdManager confirmed orphaned (imported by nothing) |

## Verification (what was actually proven)
- **38/38 unit tests pass** (`tests/run.mjs`): ConductorMath grid/judgment boundaries; BeatDetector recovers 128 BPM AND the 0.25s offset from a synthetic 48kHz click track (and demonstrates the v1 hardcoded-rate math answering 118); validateFile caps; powerup timers on a fake clock; SearchIndex queries.
- **All 23 files parse clean** as ES modules (`node --check`).
- **Every GameScene/MenuScene edit was anchor-asserted** against the real file text — 17/17 anchors found exactly once (or exactly twice where expected).

## HONEST LIMITS — read before shipping
- ~~No browser runtime test was possible here~~ → **SUPERSEDED in v2.1.1:** booted and played in real headless Chromium, 48/48 (see top of this file and `runtime-test/`). The first checks on Rosebud stay the same: boot line; a refresh KEEPS uploaded tracks/dancers; Settings opens; a custom MP3 shows a BPM and beats feel on-grid.
- ~~Marker visuals vs judgment~~ → **RESOLVED in v2.1** (markers are positioned from the conductor clock in `update()`, zero tweens) and **PROVEN in v2.1.1** (C4, C16).
- ~~Cached-BPM replays don't re-apply offset~~ → **RESOLVED in v2.1** (`detectedBPMs` caches `{bpm, offset}`; replay re-syncs) and exercised in v2.1.1 (D4).
- **Video:** sound requires one user tap (browser policy); iOS file input quirks handled the same way the Dancer Lab does (no accept attr on iOS); very large videos depend on device memory.
- **Private browsing** can block IndexedDB — MediaLibrary degrades to session-only and says so.

## CURSOR BLOCKS (deferred by design — for the next superprompt)
1. ~~Video gallery UI~~ — DONE in v2.2.0 (in Settings → MORE ▶), proven G5
2. ~~Deep re-theming~~ — DONE in v2.2.0, proven G7
3. ~~SearchIndex wiring~~ — DONE in v2.2.0 (playlist + Dancer Lab), proven G8/G8b
4. ~~Leaderboard + async ghost battles~~ — DONE in v2.2.0 (local + guarded Supabase adapter; live project still to verify)
5. ~~Per-SFX volume routing~~ — DONE in v2.1 (93 calls routed), proven C10
6. ~~Marker-position-from-conductor rendering~~ — DONE in v2.1, proven C4/C16
7. Chart format (FNF-style JSON) + tap-to-record editor groundwork
