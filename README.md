# 🎵 SHUFFLE RUSH:  Rhythm Battle

<div align="center">

**Dodge the Beat.  Personalize the Party.  Rush the Rhythm.**

[![Play on Itch.io](https://img.shields.io/badge/Play%20on-Itch.io-FA5C5C?style=for-the-badge&logo=itch.io&logoColor=white)](https://maxgarcia642.itch.io/shufflerush)
[![Play on Rosebud.ai](https://img.shields.io/badge/Play%20on-Rosebud.ai-FF69B4?style=for-the-badge)](https://rosebud.ai/p/e4544eb3-6b9b-46a7-a62f-8d4e0b6c78f8)
[![Website](https://img.shields.io/badge/Contact-maxgarcia642.github.io-blue?style=for-the-badge)](https://maxgarcia642.github.io)

*A Y2K-inspired rhythm game celebrating the iconic iPod silhouette commercials of the early 2000s*

</div>

---

## 🕺 About

Step into a high-octane world of neon glows and rhythmic duels in **Shuffle Rush**, a tribute to the iconic Y2K "Frutiger Metro" aesthetic.  Inspired by the legendary iPod silhouette commercials of the early 2000s, Shuffle Rush blends precision rhythm gameplay with deep, user-generated creativity.

This is my **very first game**!  As a debut project, I wanted to create something that wasn't just fun to play, but fun to create in.  This game is a labor of love for the music and art of the early 2000s, built with the goal of giving players the tools to make the experience their own.

Thank you for playing and being part of my first step into game development! 🎉

---

## ✨ Features

### 🕺 YOUR DANCER, YOUR RULES
Why play as someone else when you can be the star? Use the **Dancer Lab** to: 

- **Play as, or against, your own uploads**: pictures, animated GIFs and looping videos. Tap **YOU** or **RIVAL** on a card
- **Draw and animate**: a pixel editor with fill, undo and up to 12 frames; two or more frames become a looping dancer
- **Packs**: save all your dancers and songs to one file, and open somebody else's

### 🎵 CHOOSE YOUR VIBE
The beat never stops. Battle through a curated playlist of high-energy rave and electronic tracks, or upload your own songs. The game finds the beat of each song and drops every note on it; if it gets a song wrong, **TAP TEMPO** in the pause menu lets you show it the beat. 

### ⚡ CORE GAMEPLAY
- **Skill-Based Combat**: It's not just about hitting notes, but...  Well, actually it sorta is.  You still got this, though!
- **The tour**: nine stages, each with its own look, a twist and a crew of rivals with a boss who turns it up at half health. Three stars to win on every stage, and the stars bring new notes
- **The song speeds up with you**: notes, music and stage share one tempo, and it climbs as you defeat rivals and build combos
- **Persistent Universe**: Your dancers, animations, videos and songs stay in your browser, also after a refresh ([details](PERSISTENCE_README.md))
- **Nine themes and six moving backdrops**, six power-ups that you catch with ENTER or a tap, ghost races against your best run, and charts you record yourself
- **Live races**: open a room, give a friend its code, and play the same song with the same notes, each with the other's score on the screen
- **For everybody**: shapes as well as colours for the lanes, reduced motion, never more than three flashes a second, no-fail and relaxed timing, touch pads on phones, and a run that pauses itself when you leave the page
- **Endless High-Score Chasing**: START plays the endless run. Compete for the top spot on the Hall of Fame leaderboard, on your own device and against the ten best in the world
- **Y2K Aesthetic**: Experience a visually polished world of vibrant gradients, liquid waves, and Frutiger Metro energy

---

## 🎮 Play Now

- **Itch.io**: [maxgarcia642.itch.io/shufflerush](https://maxgarcia642.itch.io/shufflerush)
- **Rosebud.ai**: [Play on Rosebud.ai](https://rosebud.ai/p/e4544eb3-6b9b-46a7-a62f-8d4e0b6c78f8)

---

## 💻 Technical Overview

**Shuffle Rush** is built with modern web technologies and showcases several impressive technical achievements for a first game:

### Tech Stack
- **Engine**: [Phaser 3](https://phaser.io/) (v3.70.0) - A fast, robust 2D game framework
- **Language**: JavaScript (ES modules, no build step)
- **Storage**: IndexedDB for uploads and settings
- **Architecture**: Scene-based modular design

### Key Systems

| Part | Files |
|---|---|
| One clock for music, notes and beat; every press is judged at the moment it was made | `Conductor.js`, `GameScene.js` |
| Finding the beat of a song, or being shown it | `BeatDetector.js`, `TapTempo.js` |
| The stage, its lights and its dancers | `StageArt.js`, `StageFX.js`, `Backdrop.js`, `Dancer.js`, `Callouts.js`, `Lightning.js`, `Juice.js` |
| The tour: stages, stars and note sets; its map; its cards | `Tour.js`, `TourScene.js`, `TourView.js` |
| Power-ups: what they do, and what they look like | `Powerups.js`, `PowerupView.js` |
| Fewer lights on slow devices, so the notes stay smooth | `Quality.js` |
| Menu and credits | `MenuScene.js`, `CreditsScene.js`, `MenuShow.js` |
| Dancer Lab: uploads, pixel editor, packs | `ImageUploadScene.js`, `Uploads.js`, `GifFrames.js`, `VideoActor.js`, `PixelEditor.js`, `DancerPack.js` |
| Themes, settings, calibration | `ThemeManager.js`, `SettingsScene.js`, `Calibration.js`, `SafetyFX.js` |
| Saving | `main.js`, `MediaLibrary.js`, `SafeStorage.js` |
| Leaderboard, ghosts, charts | `LeaderboardService.js`, `ScoreRules.js`, `Charts.js`, `supabase/` |
| Live races: what the two pages say to each other, and what it looks like | `LiveRace.js`, `RaceView.js` |
| Stand-ins for missing files | `StandIns.js`, `DrawnDancer.js`, `Synth.js`, `Zzfx.js` |

No build step: the browser loads these files as they are. Phaser comes from a CDN (see the import map in `index.html`).

---

## 📦 Assets

**The `assets/` folder is not in this repository.** It holds the dancers, the sound effects and the licensed songs, and lives with the game on Rosebud.

The game runs without it: whatever file is missing is replaced by a drawn dancer or a made-up song or sound, and the browser console says so once. To play with the real ones, copy `assets/` from the Rosebud export next to `index.html`.

Want to remix the game with the real assets? Write to me: 👉 **[maxgarcia642.github.io](https://maxgarcia642.github.io)**

---

## 🚀 Getting Started

```bash
git clone https://github.com/maxgarcia642/shuffle-rush.git
cd shuffle-rush
python -m http.server 8000      # or: npx http-server
```

Open `http://localhost:8000`. Opening `index.html` directly doesn't work: browsers load ES modules from a server only.

### Tests

```bash
node tests/all.mjs              # game rules, timing, uploads, stage, score check, live races, the tour: needs only Node
```

The browser suite plays the real game in headless Chromium: see [`runtime-test/README.md`](runtime-test/README.md).

---

## 📚 Documentation

- [`PERSISTENCE_README.md`](PERSISTENCE_README.md) - what is saved, and where
- [`MOBILE_UPLOAD_GUIDE.md`](MOBILE_UPLOAD_GUIDE.md) - uploading on a phone
- [`SHUFFLE_RUSH_V2_NOTES.md`](SHUFFLE_RUSH_V2_NOTES.md) - what changed in each version, and how it was tested
- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) - code and ideas from others, with their licences

---

## 🎨 Design Philosophy

Shuffle Rush embraces the **Frutiger Metro** aesthetic - that glossy, gradient-heavy, bubble-and-chrome look that defined the mid-2000s. Think: 
- iPod commercials with dancing silhouettes
- Translucent UI elements
- Vibrant neon glows
- Smooth gradients and liquid animations
- High-energy electronic music

The goal was to create not just a game, but a time capsule of an era when digital design felt optimistic, playful, and impossibly cool.

---

## 🤝 Contributing & Remixing

Interested in building on Shuffle Rush? I'd love to see what you create! 

For access to assets or collaboration opportunities, please contact me through:
**[maxgarcia642.github.io](https://maxgarcia642.github.io)**

---

## 📄 License

MIT, see [LICENSE](LICENSE). Parts by others: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## 🙏 Acknowledgments

- **Phaser Community** - For the amazing game framework and documentation
- **Y2K Design Movement** - For the aesthetic inspiration
- **Apple's iPod Silhouette Campaign** - For the iconic visual style
- **All the players** - Thank you for trying my first game!

---

<div align="center">

**Made with 💜 and late-night coding sessions**

[Website](https://maxgarcia642.github.io) • [Itch.io](https://maxgarcia642.itch.io/shufflerush) • [Play on Rosebud](https://rosebud.ai/p/e4544eb3-6b9b-46a7-a62f-8d4e0b6c78f8)

</div>