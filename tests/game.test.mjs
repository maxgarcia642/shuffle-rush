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
  const sound = (key) => { const x = { key, rate: 1, isPlaying: false, isPaused: false, seek: 0, duration: 180, audioBuffer: { length: 1, key }, _done: null,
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
  const last = scene({ enemy: any, lowHealthOverlay: any, lowHealthText: any, player: new Proxy({ health: 1, takeDamage(n) { this.health -= n; } }, { get: (o, k) => (k in o ? o[k] : any) }) }); for (const ms of [-900, -800, -700]) note(last, ms);
  let threw = ''; try { last._renderMarkers(); } catch (e) { threw = e.message; }
  t('three notes run out in one frame and the first miss ends the run: no error, one miss, no note left', !threw && last.isDying && last.totalMisses === 1 && last.beatMarkers.length === 0, threw || `${last.totalMisses} misses, ${last.beatMarkers.length} notes`);
  t('a key event without a code (some phone keyboards) does nothing bad', scene()._inputKeyOf({ key: 'a' }) !== undefined);
  const p = scene({ playlist: [{ key: 'x', title: 'X', artist: '-' }] }); let menu = 0; p.showPlaylistDisplay = () => { menu++; }; p.isPaused = true; p.toggleMusicMode();
  t('"change song" while paused opens the playlist; nothing plays behind the menu', menu === 1 && p.played.length === 0);
  const vid = { n: 0, pause() { this.n++; }, resume() { this.n += 10; } }, q = scene({ videoBg: vid }); q.currentTrack = q.sound.add('x'); q.currentTrack.play(); q.currentTrackKey = 'x'; const mk = note(q, 400); q.togglePause(); q.rhythmSystem.nowMs = () => 107000; q.togglePause();
  t('pause holds the video, resume brings back song, video and notes where they were', vid.n === 11 && q.currentTrack.isPlaying && mk.targetTime === 107400, `${vid.n} ${mk.targetTime}`);
}

say('── the next enemy comes in the run\'s own time ──');
{
  const { default: Phaser } = await import('phaser'), { default: Enemy } = await import('../Enemy.js'), { ReplayRecorder, GhostPlayer } = await import('../LeaderboardService.js'), { checkRun, simulateKills } = await import('../ScoreRules.js');
  Phaser.BlendModes ??= { ADD: 1 }; Phaser.Display ??= { Color: { ValueToColor: () => ({ r: 0, g: 0, b: 0 }) } };
  /** A run in which nothing moves by itself: no frame comes and no Phaser timer goes off unless a test says so. */
  const run = () => {
    let now = 0; const s = scene({ textures: any, anims: any, neonColors: [1, 2], currentColorIndex: 0, _nextEnemy: null, _enemyRespawning: false });
    s.rhythmSystem.nowMs = () => 100000 + now; s.enemy = new Enemy(s, 0, 0, 100);
    s.replay = new ReplayRecorder({ board: 'endless', rules: s._currentRules() }); s.replay.start(100000);
    return Object.assign(s, { at(ms) { now = ms; return s; }, hits(...times) { for (const ms of times) { s.at(ms); note(s, ms); press(s); } return s; } });
  };
  const slow = run().hits(...Array.from({ length: 40 }, (_, i) => i * 300)), replay = slow.replay.toJSON(100000 + 12000);
  const v = checkRun({ board: 'endless', rules: replay.rules, score: slow.score, enemies: slow.enemiesDefeated, replay });
  t('a device that can hardly keep up: every hit from half a second after a defeat meets the next enemy, and the run passes the online score check', v.ok && slow.enemiesDefeated === simulateKills(replay.events, 500).kills && slow.enemiesDefeated > 5, `${slow.enemiesDefeated} defeats: ${v.reason}`);
  const f = run().hits(0, 300, 600, 900), beaten = f.enemy; f.at(1390).update(0, 16); const early = f.enemy !== beaten; f.at(1401).update(0, 16);
  t('nobody hits anything: the first frame after the half second brings in the next one, with more health', f.enemiesDefeated === 1 && !early && f.enemy !== beaten && f.enemy.health === 120 && !f._enemyRespawning, JSON.stringify([f.enemiesDefeated, early, f.enemy.health]));
  const p = run().hits(0, 300, 600, 900), fallen = p.enemy; p.at(1100).togglePause(); p.at(9100).update(0, 16); p.togglePause(); p.at(9390).update(0, 16); const held = p.enemy === fallen; p.at(9401).update(0, 16);
  t('a pause in between does not count', held && p.enemy !== fallen, String(held));

  // power-ups: DOUBLE DOWN and a star on the stage, a minute's pause, then on with it
  const { default: PowerupManager } = await import('../Powerups.js'), dice = Math.random;
  const w = run(), star = { gone: false, setDepth: () => star, add() {}, setSize: () => star, setInteractive: () => star, once(_, tap) { star.tap = tap; }, setAlpha() {}, destroy() { star.gone = true; } };
  w.add = { container: () => star, circle: any, text: any, image: any, sprite: any, rectangle: any };
  w.powerups = new PowerupManager(w, { nowFn: () => w._runMs(), onApply: (id) => { if (id === 'double_down') w._recordFx('D'); } });
  const worth = (ms) => { const before = w.score; w.hits(ms); return w.score - before; };
  worth(0); worth(300); worth(600); Math.random = () => 0; worth(900); Math.random = dice;                    // the fourth hit beats the enemy: a star, for sure
  w.at(1000).powerups.apply('double_down'); w.at(2000).togglePause(); w.at(62000).update(0, 16);
  const kept = !star.gone; w.togglePause(); const doubled = [worth(62100), worth(72900)], over = worth(73100);           // 2.1, 12.9 and 13.1 s of play
  t('a pause costs a DOUBLE DOWN no time: 12 s of play, however long the pause', doubled.join() === '400,400' && over === 200, JSON.stringify([doubled, over]));
  const rw = w.replay.toJSON(100000 + 73200), vw = checkRun({ board: 'endless', rules: rw.rules, score: w.score, enemies: w.enemiesDefeated, replay: rw });
  t('…and such a run passes the online score check', vw.ok && vw.stats.doubled === 2 && vw.stats.doubleDowns === 1, vw.reason);
  const v2 = run(); star.gone = false; v2.add = w.add; v2.powerups = new PowerupManager(v2, { nowFn: () => v2._runMs() }); Math.random = () => 0; v2.powerups.onEnemyDefeated(1, 1); Math.random = dice;
  v2.at(5900).update(0, 16); const there = !star.gone; v2.at(6000).update(0, 16);
  t('a star waits six seconds of play, and through a pause', kept && there && star.gone, JSON.stringify([kept, there, star.gone]));

  // a ghost that scores 100 every half second. It has loaded once come() is called.
  const { default: Leaderboard } = await import('../LeaderboardService.js'), behind = (score) => `GHOST · BEST RUN ANN: ${score}  (-${score} BEHIND)`;
  const raced = () => {
    const s = run(), line = { text: '', setText(v) { line.text = v; }, setColor() {}, setDepth: () => line }; let loaded;
    Leaderboard.ghost = () => new Promise(yes => { loaded = yes; });
    Object.assign(s, { add: { text: () => line }, lowHealthOverlay: any, lowHealthText: any })._startReplayAndGhost();
    return { s, come() { loaded(new GhostPlayer({ events: Array.from({ length: 60 }, (_, i) => [i * 500, 0, 'H', 100 * (i + 1)]) }, { name: 'ANN' })); return wait(0); }, at: (ms) => { s.at(ms).update(0, 16); return line.text; } };
  };
  const g = raced(); await g.come(); const racing = [g.at(1100), g.at(2100)]; g.s.at(2600).playPlayerDeath(); const ended = [g.at(2700), g.at(9000)];
  t('the ghost scores while you play and stops with your run, to the moment: after GAME OVER stands what it had then', racing.join() === [behind(300), behind(500)].join() && ended.every(x => x === behind(600)), JSON.stringify([racing, ended]));
  const l = raced(); l.at(700); l.s.at(1100).playPlayerDeath(); const before = l.at(3000); await l.come(); const came = [l.at(4000), l.at(9000)];
  t('…a ghost that loads only after that shows the same, and not an empty line', before === '' && came.every(x => x === behind(300)), JSON.stringify([before, came]));
  l.s.isDying = false; l.s.at(10000)._startReplayAndGhost(); await l.come(); const again = [l.at(10100), l.at(11600)];
  t('…and in the next run the ghost scores again', again.join() === [behind(100), behind(400)].join(), JSON.stringify(again));
  delete Leaderboard.ghost;
}

say('── the end screen: what the world\'s board says ──');
await quiet(async () => {
  const { default: Leaderboard } = await import('../LeaderboardService.js'), { remote, submitScore } = Leaderboard;
  /** The real end screen, and a tap on SAVE SCORE. answer: what the leaderboard says after that → what stands under the button, before and after. */
  const save = async (answer, { online = true, gone = false } = {}) => {
    const shown = [], thing = (words) => { const o = { words, active: true }, me = new Proxy(o, { get: (_, k) => (k === 'on' ? (what, fn) => { if (what === 'pointerdown') o.tap = fn; return me; } : k === 'setText' ? (v) => { o.words = v; return me; } : k in o ? o[k] : () => me) }); shown.push(o); return me; };
    let tell; Leaderboard.remote = online ? {} : null; Leaderboard.submitScore = () => new Promise((yes, no) => { tell = answer instanceof Error ? no : yes; });
    const s = scene({ add: new Proxy({}, { get: (_, kind) => (x, y, words) => thing(kind === 'text' ? words : '') }), _cornerButtons: [], lowHealthOverlay: any, lowHealthText: any, _runSubmitted: false, score: 700 });
    s.gameOver(); const button = shown.findIndex(o => o.words === 'SAVE SCORE'), before = shown.length; shown[button - 1].tap();
    const line = shown[before], first = line?.words; if (gone && line) line.active = false;
    tell(answer); await wait(0); return [shown[button].words, first, line?.words];
  };
  const said = {}; for (const [name, ...how] of [['rank', { remote: 'sent', remoteRank: 5 }], ['noRank', { remote: 'sent', remoteRank: null }], ['queued', { remote: 'queued', reason: '' }], ['unstored', { remote: 'queued', reason: 'the browser did not store it' }], ['refused', { remote: 'rejected', reason: 'x' }], ['chart', { remote: 'local-only', reason: 'x' }],
    ['failed', new Error('no storage')], ['late', { remote: 'sent', remoteRank: 5 }, { gone: true }], ['local', { remote: 'skipped' }, { online: false }]]) said[name] = await save(...how);
  Object.assign(Leaderboard, { remote, submitScore });
  console.log = say;
  t('SAVE SCORE, and the world\'s board answers: the rank of this run stands under the button', said.rank.join() === 'RECORDED!,SENDING…,WORLD RANK #5' && said.noRank[2] === 'ON THE WORLD BOARD', JSON.stringify([said.rank, said.noRank]));
  t('…no answer yet: it says that the run is sent later, and when that needs this page to stay open', said.queued[2] === 'SENT TO THE\nWORLD LATER' && said.unstored[2] === 'KEEP THIS PAGE OPEN:\nSENT LATER', JSON.stringify([said.queued, said.unstored]));
  t('…a run that does not go to the world: it says so, also when saving failed', [said.refused, said.chart, said.failed].every(x => x[2] === 'NOT ON THE\nWORLD BOARD'), JSON.stringify([said.refused, said.chart, said.failed]));
  t('…an answer that comes when that line is gone changes nothing (a real TRY AGAIN: G10d of the browser suite), and without an online board there is no such line', said.late[2] === 'SENDING…' && said.local[0] === 'RECORDED!' && said.local[1] === undefined, JSON.stringify([said.late, said.local]));
});

say('── a live race, as the scene plays it (the race itself: race.test.mjs) ──');
await quiet(async () => {
  const { default: LiveRace } = await import('../LiveRace.js'), { BUILT_IN_SONGS } = await import('../GameScene.js'), dice = Math.random;
  const check = (...a) => { console.log = say; t(...a); console.log = () => {}; };
  const label = (words) => { const o = { text: String(words), gone: false, setText(v) { o.text = String(v); return me; }, destroy() { o.gone = true; } }, me = new Proxy(o, { get: (_, k) => (k in o ? o[k] : () => me) }); return me; };
  /** Two scenes, one race. over: what is different on the host's or the guest's page. */
  const duel = async ({ host = {}, guest = {} } = {}) => {
    const clock = { ms: 5000 }, ticks = new Set(), room = new Set(), mail = [], pages = [];
    const page = (rules) => new LiveRace({ songs: BUILT_IN_SONGS.map(x => x.key), rules, now: () => clock.ms, every: (fn) => { ticks.add(fn); return () => ticks.delete(fn); },
      connect: async (code, on) => { const me = { on }; room.add(me); on.onLink(true); return { send(m) { for (const o of room) if (o !== me) mail.push(() => room.has(o) && o.on.onMessage({ ...m })); return true; }, close() { room.delete(me); } }; } });
    const pass = async (ms) => { for (let at = 0; at < ms; at += 50) { clock.ms += 50; if (clock.ms % 250 === 0) for (const fn of [...ticks]) fn(); for (const go of mail.splice(0)) go(); await wait(0); for (const s of pages) s.update(0, 50); } };
    const a = page({ timingMode: 'strict', noFail: true }), b = page({ timingMode: 'relaxed' }); a.open(); a.seed = 20250101; await pass(250); b.join(a.code); await pass(500);
    for (const [race, over] of [[a, host], [b, guest]]) {
      const shown = [], log = { restarts: 0, over: 0, from: [], notes: [] };
      const s = scene({ add: new Proxy({}, { get: (_, k) => (k === 'text' ? (x, y, w) => { const o = label(w); shown.push(o); return o; } : any) }), scene: { isActive: () => true, restart() { log.restarts++; } }, player: new Proxy({ health: 100 }, { get: (o, k) => (k in o ? o[k] : any) }), enemy: any,
        replay: { start(ms) { log.from.push(ms); }, addPause() {} }, gameOver() { log.over++; s.title = label('GAME OVER'); s.race.showEnd(s.title); }, _spawnMarker(lane, key) { log.notes.push([s._place, lane, key].join()); }, _nextEnemy: null, _enemyRespawning: false, ...over });
      s.init(s.data = { race }); pages.push(Object.assign(s, { log, words: () => shown.filter(o => !o.gone).map(o => o.text) })); s.setupMusicPlaylist();
    }
    return { a: pages[0], b: pages[1], pass, cut: () => room.clear() };
  };
  const beats = (s, from, to) => { for (let n = from; n < to; n++) s.onBeat({ beat: n * s.subdivide, atTime: 100 }); };

  const { a, b, pass } = await duel(); beats(a, 0, 30); await pass(1000);
  const waiting = [a.words(), b.words()].join('|'), early = a.played.length + b.played.length + a.log.notes.length; await pass(5000);
  check('both wait until the other has the song, count down, and play the same one, once', /GET READY!|[123]/.test(waiting) && early === 0 && a.played.length === 1 && a.played[0] === b.played[0] && a.played[0] === a.race.race.song && a.words().length === 1, JSON.stringify([waiting, early, a.played, b.played, a.words()]));
  check('the run is counted from there: the waiting is no part of it', a.log.from.length === 1 && b.log.from.length === 1);
  check('the guest plays by the rules of the one who opened the room, and its saved run says so', b._rules().timingMode === 'strict' && b._rules().noFail === true && b._currentRules() === scene({ registry: { get: k => ({ timingMode: 'strict', noFail: true })[k] } })._currentRules());

  Math.random = () => { throw new Error('a throw of its own dice'); };
  beats(a, 0, 120); beats(b, 2, 120); const same = a.log.notes.join(' ') === b.log.notes.join(' '), first = +a.log.notes[0].split(',')[0], count = a.log.notes.length;
  a.feverMode = true; beats(a, 120, 160); a.feverMode = false; beats(b, 120, 160); const apart = a.log.notes.join(' ') !== b.log.notes.join(' ');
  // when a run speeds up, its page can hear a beat twice or not at all (Conductor.syncToPhaserSound): here one with a note on it is lost
  const from = (s, n) => s.log.notes.filter(x => +x.split(',')[0] >= 4 * n); beats(b, 160, 400); const lost = from(b, 300)[0], at = +lost.split(',')[0] / 4;
  beats(a, 160, 230); beats(a, 228, at); beats(a, at + 1, 400); Math.random = dice; const theirs = from(b, 160), ours = from(a, 160);
  check('the same notes on both, from beat four on, although one page came in two beats late', same && first >= 16 && count > 35, JSON.stringify([count, first]));
  check('fever brings one of them more notes; right after it both have the same again', apart && ours.slice(0, 20).join() === theirs.slice(0, 20).join() && theirs.length > 70, JSON.stringify([apart, ours.slice(0, 5), theirs.slice(0, 5)]));
  check('a beat that one page hears twice changes nothing, and the note on one that it misses comes a beat later', ours.join() === theirs.map(x => (x === lost ? [at * 4 + 4, ...x.split(',').slice(1)].join() : x)).join(), JSON.stringify([ours.length, theirs.length, lost, ours.filter(x => !theirs.includes(x))]));
  // notes on two beats in a row, and the first of these beats is lost
  beats(b, 400, 900); const row = from(b, 400), place = (x) => +x.split(',')[0], key = (x) => x.slice(x.indexOf(',')), i = row.findIndex((x, n) => row[n + 2] && place(row[n + 1]) === place(x) + 4 && place(row[n + 2]) > place(x) + 8), gone = place(row[i] || '0') / 4;
  beats(a, 400, gone); beats(a, gone + 1, 900); const got = from(a, 400);
  check('…also when that beat has a note of its own: this one comes a beat later too, and neither player gets fewer', i >= 0 && got.map(key).join() === row.map(key).join() && got.every((x, n) => place(x) - place(row[n]) === (n === i || n === i + 1 ? 4 : 0)), JSON.stringify([row.length, got.length, row.slice(i, i + 3), got.slice(i, i + 3)]));
  b.subdivide = 2; beats(b, 901, 902); const half = b._place; b.subdivide = 1; check('in double time the places in the song keep their numbers', half === 901 * 4, String(half));

  const playing = a.played.length; a.toggleMusicMode(); check('nobody can change the song in a race', a.played.length === playing + 0 && a.said.includes('IN A RACE THE SONG STAYS'), a.played.join());
  a.score = 800; a.combo = 4; b.score = 300; b.combo = 1; await pass(750);
  const lines = [a.words()[0], b.words()[0]]; b.togglePause(); await pass(50); const paused = a.words()[0]; b.togglePause(); await pass(50);
  check('each sees the other\'s score, combo and pause', lines[0] === 'PLAYER 2: 300  COMBO 1  (+500 AHEAD)' && lines[1] === 'PLAYER 2: 800  COMBO 4  (-500 BEHIND)' && paused.includes('PAUSED') && a.words()[0].includes('COMBO 1'), JSON.stringify([lines, paused, a.words()]));
  a.currentTrack._done(); await pass(50); const alone = [a.log.over, a.title.text, a.words().join()]; await pass(5000); const still = a.words().join(); b.currentTrack._done(); await pass(500);
  check('the song is over for one: the end screen waits for the other', alone[0] === 1 && alone[1] === 'FINISH!' && alone[2] === 'PLAYER 2: 300  STILL PLAYING…' && still === alone[2] && a.played.length === playing, JSON.stringify([alone, still]));
  check('…and when both are done, both know who has won', a.title.text === 'YOU WIN!' && b.title.text === 'YOU LOSE' && b.words().join() === 'PLAYER 2: 800' && a.race.race.phase === 'over', JSON.stringify([a.title.text, b.title.text, b.words()]));
  a.init(a.data); check('TRY AGAIN is an ordinary run: Phaser hands over the same data, and the race in it is used up', a.race === null && a._rules().timingMode === 'normal');

  const l = await duel(); await pass(0); await l.pass(6000); l.b.score = 500; await l.pass(1000); l.cut(); await l.pass(13000);
  const told = [l.a.said.includes('CONNECTION LOST'), l.a.words().join()], going = l.a.currentTrack.isPlaying && !l.a.isDying; await l.pass(10500);
  check('the connection is lost: the player is told, and the run goes on', told[0] && told[1] === 'CONNECTION LOST. YOU PLAY ON ALONE' && going && l.a.words().length === 0, JSON.stringify([told, going, l.a.words()]));
  l.a.toggleMusicMode(); await l.pass(50); const other = l.a.played.length === 2; l.a.currentTrack._done(); await l.pass(500); Math.random = () => 0.5; const n = l.a.log.notes.length; beats(l.a, 0, 4); Math.random = dice;
  check('…as an ordinary one: other songs, notes by its own dice, and no end with the song. Only its rules stay what they were, since a saved run has one set of them', other && l.a.played.length === 3 && l.a.log.over === 0 && l.a.log.notes.length > n && l.b.race.race.phase === 'closed' && l.b._rules().timingMode === 'strict', JSON.stringify([l.a.played, l.a.log.over, l.a.log.notes.length - n, l.b._rules()]));
  l.a.race.finish(); l.a.isDying = true; l.a.gameOver(); await l.pass(50); check('…with an ordinary end: GAME OVER, and nothing about a race', l.a.title.text === 'GAME OVER' && l.a.words().length === 0, JSON.stringify([l.a.title.text, l.a.words()]));

  const g = await duel(); await g.pass(1000); g.b.race.leave(); await g.pass(500); const why = g.a.words().join(), soon = g.a.log.restarts; await g.pass(3500);
  check('the other one leaves before the start: the reason is on the screen for three seconds, then a run of your own begins', why === 'THE OTHER PLAYER HAS LEFT\nYOU PLAY ALONE' && soon === 0 && g.a.log.restarts > 0 && g.a.played.length === 0, JSON.stringify([why, soon, g.a.log.restarts]));
  const unable = []; for (const guest of [{ cache: { audio: { exists: () => false } } }, { sound: { add() { throw new Error('no sound here'); }, play() {} } }]) { const m = await duel({ guest }); await m.pass(1500); unable.push(m.a, m.b); }
  check('one page could not load the song, or can not open it: both are told, no race begins', unable.length === 4 && unable.every(s => s.words().join().startsWith('YOUR TWO GAMES HAVE DIFFERENT SONG FILES') && !s.played.length), JSON.stringify(unable.map(s => s.words())));
  const h = await duel(); await h.pass(1000); h.b.togglePause(); await h.pass(6000); const ahead = [h.a.played.length, h.b.played.length, h.a.words().join()]; h.b.togglePause(); await h.pass(100); beats(h.a, 0, 60); beats(h.b, 0, 60);
  check('a pause during the countdown: the other one starts on time and sees it, and the one who paused begins with RESUME and gets every note', ahead[0] === 1 && ahead[1] === 0 && ahead[2] === 'PLAYER 2: 0  PAUSED  (TIED)' && h.b.played.join() === h.a.played.join() && h.b.log.from.length === 1 && h.b.log.notes.length > 10 && h.b.log.notes.join(' ') === h.a.log.notes.join(' '), JSON.stringify([ahead, h.a.played, h.b.played, h.a.log.notes.length, h.b.log.notes.length]));
  const q = await duel(); await q.pass(1000); q.a.isDying = true; q.a.race.finish(); q.a.gameOver(); await q.pass(500);
  check('giving up before the start: an ordinary end here, and the other one is told', q.a.title.text === 'GAME OVER' && q.a.words().length === 0 && q.b.words().join().startsWith('THE OTHER PLAYER HAS LEFT'), JSON.stringify([q.a.words(), q.b.words()]));
});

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
