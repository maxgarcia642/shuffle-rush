/** Shuffle Rush: GameScene's own rules (songs, pauses, scores, death), run in Node on stand-ins for Phaser.
 *  node tests/game.test.mjs */
let pass = 0, fail = 0;
function t(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); }
}
/** What Phaser answers while create() runs. */
const CREATING = { isActive: () => false };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const say = console.log, warn = console.warn;
const quiet = async (fn) => { console.log = console.warn = () => {}; try { return await fn(); } finally { console.log = say; console.warn = warn; } };

const disk = {};
globalThis.localStorage = { getItem: k => (k in disk ? disk[k] : null), setItem: (k, v) => { disk[k] = String(v); }, removeItem: k => { delete disk[k]; } };
const { default: GameScene } = await quiet(() => import('../GameScene.js'));
const { default: BeatDetector } = await import('../BeatDetector.js');
const { store } = await import('../SafeStorage.js');

// Any property, any call, answers with itself: good enough for sprites, tweens and cameras.
const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any), apply: () => any, set: () => true });
function scene(over = {}) {
  const s = Object.create(GameScene.prototype), timers = [], played = [], said = [];
  const sound = (key) => { const x = { key, rate: 1, isPlaying: false, isPaused: false, seek: 0, audioBuffer: { length: 1, key }, _done: null,
    play() { this.isPlaying = true; played.push(key); }, pause() { this.isPlaying = false; this.isPaused = true; }, resume() { this.isPlaying = true; this.isPaused = false; }, stop() { this.isPlaying = false; this.stopped = true; },
    destroy() { this.destroyed = true; }, setRate(r) { this.rate = r; }, once(_, fn) { this._done = fn; } }; return x; };
  Object.assign(s, { sys: { isActive: () => true }, add: any, tweens: any, cameras: any, physics: any, input: any, events: any, scene: { isActive: () => true }, scale: { width: 1024, height: 768 }, registry: { get: () => undefined }, cache: { audio: { exists: k => k !== 'missing' } },
    time: { delayedCall: (ms, fn) => { const j = { ms, fn, remove() { this.gone = true; } }; timers.push(j); return j; }, addEvent: () => any },
    sound: { add: sound, play: (k) => played.push('sfx:' + k) }, _sfx: () => 1, juice: any, replay: null, powerups: null, player: any, enemy: { health: 1e9, takeDamage() {}, dance() {}, setComboIntensity() {}, heal() {} }, scoreText: any, comboText: any, enemyCountText: any, stage: any, callouts: any, pauseMenuElements: null,
    rhythmSystem: { bpm: 120, userLatencyMs: 0, get beatInterval() { return 60000 / this.bpm; }, now: () => 100, nowMs: () => 100000, setBPM(b) { this.bpm = b; }, syncToPhaserSound(...a) { this.synced = a; }, start() {}, stop() {} },
    chartMode: 'off', chartRun: null, chartIndex: [], isMobile: false, beatMarkers: [], beatCount: 0, nextSpawnBeat: 0, score: 0, combo: 0, totalHits: 0, totalMisses: 0, enemiesDefeated: 0, currentBPM: 120, songRate: 1, subdivide: 1, _gridReady: true, timingScale: 1, isDying: false, isPaused: false, _bestBefore: 0,
    detectedBPMs: new Map(), playlist: [], laneConfig: [0, 1, 2].map(i => ({ x: i, color: 0, keys: ['A'] })), showNowPlaying() {}, showPauseMenu() {}, hidePauseMenu() {}, showFeedback: (x) => said.push(x) }, over);
  return Object.assign(s, { timers, played, said });
}
const note = (s, dt = 0) => { const m = { sprite: any, targetTime: 100000 + dt, travelTime: 1000, spawnY: 0, targetY: 1, requiredKey: 'A', laneX: 0, laneColor: 0, hit: false }; s.beatMarkers.push(m); return m; };
const press = (s) => s.onHitInput({ code: 'KeyA', key: 'a' });
const grids = {}; const realDetect = BeatDetector.detectBeatGrid;
BeatDetector.detectBeatGrid = async (b) => { const g = grids[b.key] || { bpm: 128, offset: 0.25, ms: 0 }; await wait(g.ms || 0); return { bpm: g.bpm, offset: g.offset, confidence: 1 }; };

say('── songs ──');
await quiet(async () => {
  const s = scene({ playlist: [{ key: 'only', title: 'Only', artist: 'One' }] });
  s.playRandomTrack(); await wait(20); s.currentTrack._done(); await wait(20);
  console.log = say; t('a one-song playlist plays its song again when it ends', s.played.join() === 'only,only', s.played.join()); console.log = () => {};
  const a = { key: 'slow', title: 'Slow', artist: 'A' }, b = { key: 'fast', title: 'Fast', artist: 'B' };
  grids.slow = { bpm: 90, offset: 0.1, ms: 60 }; grids.fast = { bpm: 150, offset: 0.2, ms: 5 };
  const x = scene({ playlist: [a, b] });
  x.playSpecificTrack(a); const first = x.currentTrack; note(x, 500); await wait(10); x.playSpecificTrack(b); await wait(100);
  console.log = say;
  t('changing songs while the first is still being analysed: the late answer does not take over', x.currentTrackKey === 'fast' && x.songGrid.bpm === 150 && x.currentBPM === 150, JSON.stringify(x.songGrid));
  t('…but it is remembered for that song', x.detectedBPMs.get('slow').bpm === 90);
  t('the old song is stopped and freed, and its falling notes go with it', first.stopped && first.destroyed && x.beatMarkers.length === 0);
  console.log = () => {};
  const n = scene({ playlist: [a] }); n.playSpecificTrack(a); n._spawnOnBeat(); const early = n.beatMarkers.length; await wait(90); n._spawnOnBeat();
  console.log = say; t('no notes until the song\'s beat is known', early === 0 && n.beatMarkers.length === 1, `${early} then ${n.beatMarkers.length}`); console.log = () => {};
  const off = [0, 40, 149, 151, 290, 499, 730, 2210].map(late => { const s = scene({ playlist: [a] }); s._lastBeatAtMs = 100000 - late; s._spawnOnBeat(); const r = (((s.beatMarkers[0].targetTime - s._lastBeatAtMs) % 500) + 500) % 500; return Math.min(r, 500 - r); });
  console.log = say; t('a beat that is handed over late (slow frames) still gives a note on the beat', off.every(ms => ms < 0.001), off.join()); console.log = () => {};
  const none = scene({ playlist: [{ key: 'missing', title: 'M', artist: '-' }] }); none.playRandomTrack(); none.timers.at(-1).fn(); none.timers.at(-1).fn();
  console.log = say;
  t('no music at all: says so once, keeps looking, notes still come', none.said.length === 1 && none.timers.length === 3 && none._gridReady === true, JSON.stringify(none.said));
});

await quiet(async () => {
  const s = scene({ sys: CREATING, playlist: [{ key: 'first', title: 'First', artist: '-' }] });
  s.playRandomTrack(); s.sys = { isActive: () => true }; await wait(20);
  console.log = say; t('the first song starts from create(), before Phaser calls the scene active', s.played.join() === 'first' && s.songGrid && s.songGrid.bpm === 128, s.played.join()); console.log = () => {};
  const gone = scene({ playlist: [] }); grids.late = { bpm: 99, offset: 0, ms: 30 };
  gone.playSpecificTrack({ key: 'late', title: 'L', artist: '-' }); gone._trackToken = null; gone._dropTrack(); await wait(60);
  console.log = say; t('leaving the scene while a song is being analysed: nothing happens afterwards', gone.songGrid === null && gone.currentTrack === null);
});

say('── a press counts when it was made ──');
await quiet(async () => {
  const s = scene(), points = (...press) => { s.score = 0; s.beatMarkers.length = 0; note(s, -240); s.onHitInput(...press); return s.score; };
  const slow = points({ code: 'KeyA', key: 'a' }), key = points({ code: 'KeyA', key: 'a', timeStamp: performance.now() - 240 }), tap = points(null, 0, 240);
  console.log = say; t('pressed on the beat, but handed over 240 ms late: still PERFECT, by key and by touch', slow === 100 && key === 200 && tap === 200, JSON.stringify([slow, key, tap]));
});

say('── tempo in the run ──');
await quiet(async () => {
  const s = scene({ playlist: [] }); s.currentTrack = s.sound.add('x'); s.currentTrack.play(); s._useGrid({ bpm: 128, offset: 0.25, confidence: 1 });
  const up = s._raiseTempo(); const rate = s.currentTrack.rate;
  s.feverMode = true; s._applyTempo(); const fever = s.rhythmSystem.bpm; s.feverMode = false; s._applyTempo();
  const c = scene({ chartMode: 'play', chartRun: { key: 'x' } }); c.currentTrack = c.sound.add('x'); c.currentTrack.play(); c._useGrid({ bpm: 128, offset: 0, confidence: 1 }); const inChart = c._raiseTempo();
  console.log = say;
  t('a defeat speeds the MUSIC up with the notes (128 → 138 BPM)', up && up.bpm === 138 && Math.abs(rate - 138 / 128) < 1e-9 && s.rhythmSystem.synced[2].rate === rate, JSON.stringify(up));
  t('fever is a tenth faster than the run, and gives it back (was: always 150, then always 120)', Math.abs(fever - 151.8) < 0.01 && Math.abs(s.rhythmSystem.bpm - 138) < 0.01, `${fever} ${s.rhythmSystem.bpm}`);
  t('a chart keeps the song at the speed it was written for', inChart === null && c.currentTrack.rate === 1 && c.rhythmSystem.bpm === 128);
});

say('── keys, pause, death, high score ──');
{
  let parties = 0; const s = scene({ celebrateHighScore() { parties++; }, createMotionTrail() {} });
  for (let i = 0; i < 4; i++) { note(s); press(s); }
  t('a new player\'s first hits are not a "new high score"', s.score === 800 && parties === 0, `score ${s.score}, ${parties} celebrations`);
  s._saveHighScore(); t('…the score is still saved', store.int('shuffleRushHighScore') === 800);
  const v = scene({ _bestBefore: 800, celebrateHighScore() { parties++; } });
  for (let i = 0; i < 7; i++) { note(v); press(v); }
  t('beating the best score is celebrated once', v.score === 1400 && parties === 1, `${parties}`);
  v.isDying = true; const m = note(v, -900); v._renderMarkers(); v.handleMiss(m); v.togglePause(); v.toggleMusicMode(); v.playRandomTrack();
  t('after death: no more misses, no pausing, no new song', v.totalMisses === 0 && !v.isPaused && !v.played.some(k => !k.startsWith('sfx:')));
  t('a key event without a code (some phone keyboards) does nothing bad', scene()._inputKeyOf({ key: 'a' }) !== undefined);
  const p = scene({ playlist: [{ key: 'x', title: 'X', artist: '-' }] }); let menu = 0; p.showPlaylistDisplay = () => { menu++; }; p.isPaused = true; p.toggleMusicMode();
  t('"change song" while paused opens the playlist; nothing plays behind the menu', menu === 1 && p.played.length === 0);
  const vid = { n: 0, pause() { this.n++; }, resume() { this.n += 10; } }, q = scene({ videoBg: vid }); q.currentTrack = q.sound.add('x'); q.currentTrack.play(); q.currentTrackKey = 'x'; const mk = note(q, 400); q.togglePause(); q.rhythmSystem.nowMs = () => 107000; q.togglePause();
  t('pause holds the video, resume brings back song, video and notes where they were', vid.n === 11 && q.currentTrack.isPlaying && mk.targetTime === 107400, `${vid.n} ${mk.targetTime}`);
}

say('── storage that is blocked or damaged ──');
{
  const good = globalThis.localStorage;
  disk.shuffleRushLeaderboard = '{oops'; disk.shuffleRushTotalEnemies = 'NaN';
  t('damaged entries read as empty', Array.isArray(store.json('shuffleRushLeaderboard', [])) && store.int('shuffleRushTotalEnemies') === 0);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  let ok = true; try { const s = scene(); note(s); press(s); s._saveHighScore(); store.remove('x'); store.json('x', []); ok = store.set('a', 1) === false && store.get('a', 'none') === 'none'; } catch (e) { ok = String(e); }
  t('a page that may not use localStorage (itch.io or Rosebud in a strict browser) still plays', ok === true, ok);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: good });
}
BeatDetector.detectBeatGrid = realDetect;

say(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
