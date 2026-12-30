/** Shuffle Rush v2 — pure-logic unit tests (node, no browser).
 *  Self-contained: the game modules `import Phaser from 'phaser'`, so if no `phaser` package is
 *  resolvable from the game folder, a tiny EventEmitter stub is written to <package root>/node_modules/phaser
 *  (the real Phaser needs a DOM and is not what these tests exercise). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUB_DIR = path.join(ROOT, 'node_modules', 'phaser');
let resolvable = true;
try { await import.meta.resolve('phaser', new URL('../Conductor.js', import.meta.url)); } catch (e) { resolvable = false; }
if (!resolvable && !fs.existsSync(path.join(STUB_DIR, 'package.json'))) {
  fs.mkdirSync(STUB_DIR, { recursive: true });
  fs.writeFileSync(path.join(STUB_DIR, 'package.json'), JSON.stringify({ name: 'phaser', version: '0.0.0-teststub', type: 'module', main: 'index.js' }));
  fs.writeFileSync(path.join(STUB_DIR, 'index.js'), `class EventEmitter {
  constructor() { this._l = {}; }
  on(e, f) { (this._l[e] = this._l[e] || []).push(f); return this; }
  once(e, f) { const g = (...a) => { this.off(e, g); f(...a); }; return this.on(e, g); }
  off(e, f) { this._l[e] = (this._l[e] || []).filter(x => x !== f); return this; }
  emit(e, ...a) { (this._l[e] || []).slice().forEach(f => f(...a)); return this; }
  removeAllListeners() { this._l = {}; return this; }
}
export default { Events: { EventEmitter }, Math: {}, Utils: {}, BlendModes: {}, Scale: {}, AUTO: 0 };
`);
  console.log('(wrote Phaser test stub to node_modules/phaser)');
}
const { ConductorMath } = await import('../Conductor.js');
const { default: BeatDetector } = await import('../BeatDetector.js');
const { validateFile, classifyFile, LIMITS } = await import('../MediaPipeline.js');
const { default: PowerupManager } = await import('../Powerups.js');
const { search } = await import('../SearchIndex.js');

let pass = 0, fail = 0;
function t(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('── ConductorMath ──');
t('beatLenMs(120) = 500', ConductorMath.beatLenMs(120) === 500);
t('gridDelta on-grid = 0', Math.abs(ConductorMath.gridDelta(2000, 120, 0)) < 1e-9);
t('gridDelta +40ms late', Math.abs(ConductorMath.gridDelta(2040, 120, 0) - 40) < 1e-9);
t('gridDelta -40ms early (wraps)', Math.abs(ConductorMath.gridDelta(1960, 120, 0) + 40) < 1e-9);
t('gridDelta honors offset', Math.abs(ConductorMath.gridDelta(2100, 120, 100)) < 1e-9);
const W = { perfect: 100, good: 200, ok: 300 };
t('judge 45ms = perfect', ConductorMath.judge(45, W) === 'perfect');
t('judge 100ms boundary = perfect', ConductorMath.judge(100, W) === 'perfect');
t('judge -150ms = good', ConductorMath.judge(-150, W) === 'good');
t('judge 250ms = ok', ConductorMath.judge(250, W) === 'ok');
t('judge 301ms = miss', ConductorMath.judge(301, W) === 'miss');

console.log('── ConductorMath.markerProgress (v2.1 conductor-driven markers) ──');
t('spawn instant = 0', ConductorMath.markerProgress(2000, 1000, 1000) === 0);
t('halfway = 0.5', ConductorMath.markerProgress(2000, 1500, 1000) === 0.5);
t('on the line = 1', ConductorMath.markerProgress(2000, 2000, 1000) === 1);
t('300ms late clamps at 1.15', ConductorMath.markerProgress(2000, 2300, 1000) === 1.15);
t('before spawn clamps at 0', ConductorMath.markerProgress(2000, 500, 1000) === 0);
t('zero travel guards', ConductorMath.markerProgress(2000, 1000, 0) === 1);
{ // pause compensation: shifting targetTime by the paused duration restores progress
  const before = ConductorMath.markerProgress(2000, 1500, 1000);
  const pausedFor = 4000; // audio clock kept running
  const after = ConductorMath.markerProgress(2000 + pausedFor, 1500 + pausedFor, 1000);
  t('pause shift preserves progress', before === after);
}
{ // symmetric judgment: a hit 250ms LATE is 'ok' (v1 destroyed markers at the line → late hits impossible)
  t('late hit judged symmetric', ConductorMath.judge(-250, W) === 'ok' && ConductorMath.judge(250, W) === 'ok');
}

console.log('── BeatDetector (128 BPM click track at 48 kHz; made-up songs are in rhythm.test.mjs) ──');
{
  const sr = 48000, bpm = 128, beatLen = 60 / bpm, offset = 0.25, seconds = 12;
  const data = new Float32Array(sr * seconds);
  for (let b = 0; offset + b * beatLen < seconds; b++) {
    const pos = Math.round((offset + b * beatLen) * sr);
    for (let j = 0; j < 200 && pos + j < data.length; j++) data[pos + j] = 1 - j / 200; // decaying click
  }
  const grid = await BeatDetector.detectBeatGrid({ length: data.length, sampleRate: sr, duration: seconds, getChannelData: () => data });
  t(`tempo 128 at the file's own sample rate (got ${grid.bpm}; v1 assumed 44.1 kHz and said 118)`, Math.abs(grid.bpm - 128) < 0.1);
  t(`first beat at 0.25 s (got ${grid.offset.toFixed(3)})`, Math.abs(grid.offset - offset) < 0.012);
  t('confidence reported', grid.confidence > 0.5, String(grid.confidence));
  t('detectBPM gives just the tempo', await BeatDetector.detectBPM({ length: data.length, sampleRate: sr, duration: seconds, getChannelData: () => data }) === grid.bpm);
}
console.log('── MediaPipeline.validateFile ──');
const F = (name, type, size) => ({ name, type, size });
t('mp3 ok', validateFile(F('a.mp3', 'audio/mpeg', 5e6)).ok);
t('flac classified audio', classifyFile(F('a.flac', '', 1e6)) === 'audio');
t('audio over 40MB rejected', !validateFile(F('a.wav', 'audio/wav', LIMITS.audio + 1)).ok);
t('gif classified gif', classifyFile(F('d.gif', 'image/gif', 1e6)) === 'gif');
t('mp4 ok under cap', validateFile(F('v.mp4', 'video/mp4', 50e6)).ok);
t('video over 80MB rejected', !validateFile(F('v.mp4', 'video/mp4', LIMITS.video + 1)).ok);
t('exe rejected', !validateFile(F('x.exe', 'application/x-dos', 100)).ok);
t('empty file rejected', !validateFile(F('a.mp3', 'audio/mpeg', 0)).ok);

console.log('── PowerupManager (fake clock) ──');
{
  let now = 1000;
  const healed = [];
  const pm = new PowerupManager({ player: { heal: n => healed.push(n) } }, { nowFn: () => now });
  t('baseline windowScale 1', pm.windowScale() === 1);
  pm.apply('time_dilator');
  t('dilator active → 1.4', pm.windowScale() === 1.4);
  now += 10001;
  t('dilator expired → 1', pm.windowScale() === 1);
  pm.apply('double_down');
  t('double_down → 2x', pm.scoreMult() === 2);
  pm.apply('groove_shield');
  t('shield consumes once', pm.consumeShield() === true && pm.consumeShield() === false);
  pm.apply('combo_keeper');
  t('combo keeper consumes once', pm.consumeComboKeeper() === true && pm.consumeComboKeeper() === false);
  pm.apply('second_wind');
  t('second wind heals 25', healed[0] === 25);
  pm.apply('slow_groove');
  t('slow groove → 1.25 travel', pm.travelScale() === 1.25);
}

console.log('── SearchIndex ──');
{
  const items = [
    { title: 'Rave Planet', artist: 'Matrika' },
    { title: 'Supercell', artist: 'Tatami' },
    { title: 'Find Home', artist: 'Arenas' }
  ];
  const keys = [{ name: 'title', weight: 2 }, { name: 'artist', weight: 1 }];
  t('exact title first', search(items, 'supercell', keys)[0].title === 'Supercell');
  t('prefix match', search(items, 'rav', keys)[0].title === 'Rave Planet');
  t('artist match', search(items, 'tatami', keys)[0].artist === 'Tatami');
  t('subsequence match', search(items, 'fnd hm'.replace(' ',''), keys)[0].title === 'Find Home');
  t('no match empty', search(items, 'zzzz', keys).length === 0);
  t('empty query returns all', search(items, '', keys).length === 3);
}

// ═══════════════ v2.2 ═══════════════
const LB = await import('../LeaderboardService.js');
const FX = await import('../SafetyFX.js');
console.log('── v2.2 LeaderboardService: names, hashes, keys ──');
{
  t('fnv1a is deterministic 8-hex', LB.fnv1a('shuffle') === LB.fnv1a('shuffle') && /^[0-9a-f]{8}$/.test(LB.fnv1a('shuffle')) && LB.fnv1a('a') !== LB.fnv1a('b'));
  t('rulesHash differs by timing mode and NO-FAIL', new Set([LB.rulesHash({ timingMode: 'normal' }), LB.rulesHash({ timingMode: 'strict' }), LB.rulesHash({ timingMode: 'normal', noFail: true })]).size === 3);
  t('sanitizeName keeps normal names', LB.sanitizeName('  Max_G  ') === 'Max_G' && LB.sanitizeName('Zoë 2') === 'Zoë 2');
  t('sanitizeName clamps to 16 chars and strips symbols', LB.sanitizeName('<script>BigNameOverSixteen</script>') === 'scriptBigNameOve');
  t('sanitizeName rejects too short / empty', LB.sanitizeName('a') === null && LB.sanitizeName('   ') === null && LB.sanitizeName(null) === null);
  const bad = ['shpxre', 'ovgpu99', 'kkk'].map(s => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97)));
  t('sanitizeName blocks listed words incl. leetspeak and whole-word short ones', bad.every(n => LB.sanitizeName(n) === null) && LB.sanitizeName('f u c k') === null && LB.sanitizeName('sh1t') === null, JSON.stringify(bad.map(LB.sanitizeName)));
  t('sanitizeName avoids classic false positives (Grape, Nazir, Torpedo, Essex)', ['Grape', 'Nazir', 'Torpedo', 'Essex'].every(n => LB.sanitizeName(n) === n));
  const jwt = (role) => 'x.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.y';
  t('isForbiddenKey: sb_secret_ and service_role JWT are refused; publishable/anon allowed', LB.isForbiddenKey('sb_secret_abc') && LB.isForbiddenKey(jwt('service_role')) && !LB.isForbiddenKey(jwt('anon')) && !LB.isForbiddenKey('sb_publishable_abc'));
}
console.log('── v2.2 replays + ghosts ──');
{
  const rec = new LB.ReplayRecorder({ board: 'endless', rules: 'r1' });
  t('recorder ignores events before start', rec.record(10, 0, 'PERFECT!', 200) === false);
  rec.start(1000);
  rec.record(1500, 0, 'PERFECT!', 200); rec.record(1700, 2, 'GOOD!', 350); rec.addPause(1000);
  rec.record(3000, 1, 'MISS', 350); rec.record(3100, 1, 'HIT!', 450);
  const r = rec.toJSON(3500);
  t('events are [ms, lane, code, score] with pause time removed', JSON.stringify(r.events) === JSON.stringify([[500, 0, 'P', 200], [700, 2, 'G', 350], [1000, 1, 'M', 350], [1100, 1, 'H', 450]]), JSON.stringify(r.events));
  t('replay header: v1, board, rules, duration, final score', r.v === 1 && r.board === 'endless' && r.rules === 'r1' && r.durationMs === 1500 && r.finalScore === 450);
  t('validateReplay accepts a recorded run', LB.validateReplay(r).ok);
  t('validateReplay rejects time going backwards / score going down / bad codes', !LB.validateReplay({ ...r, events: [[5, 0, 'P', 10], [4, 0, 'P', 20]] }).ok && !LB.validateReplay({ ...r, events: [[1, 0, 'P', 30], [2, 0, 'P', 20]] }).ok && !LB.validateReplay({ ...r, events: [[1, 0, 'Z', 30]] }).ok);
  t('recorder caps the event count', (() => { const x = new LB.ReplayRecorder({ maxEvents: 3 }); x.start(0); for (let i = 0; i < 10; i++) x.record(i, 0, 'HIT!', i); return x.events.length === 3; })());
  const g = new LB.GhostPlayer(r, { name: 'Rival' });
  t('ghost advances on the clock', g.advance(0) === 0 && g.advance(650) === 200 && g.advance(1050) === 350 && g.advance(99999) === 450 && g.finished);
  t('ghost lead: positive = you are ahead', g.lead(500) === 50 && g.lead(400) === -50);
}
console.log('── v2.2 LocalAdapter + service (in-memory kv) ──');
{
  const store = new Map();
  const kv = { async getKV(k, f = null) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : f; }, async setKV(k, v) { store.set(k, JSON.parse(JSON.stringify(v))); return true; } };
  const svc = new LB.LeaderboardService();
  const logs = []; const origLog = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
  svc.init({ kv, config: null });
  console.log = origLog;
  t('no config → "leaderboard: local mode" logged once, status local', logs.filter(l => l === 'leaderboard: local mode').length === 1 && svc.status === 'local' && !svc.isRemoteConfigured);
  const mk = (score) => { const rr = new LB.ReplayRecorder({ rules: 'r' }); rr.start(0); rr.record(100, 1, 'PERFECT!', score); return rr.toJSON(200); };
  for (let i = 1; i <= 12; i++) await svc.submitScore({ name: 'P' + i, score: i * 100, enemies: i, replay: mk(i * 100) });
  const top = await svc.top10('endless');
  t('local board keeps the top 10, best first', top.length === 10 && top[0].score === 1200 && top[9].score === 300 && top.every(e => e.hasReplay));
  const res = await svc.submitScore({ name: 'Low', score: 5 });
  t('a run outside the top 10 reports rank 0; remote skipped', res.rank === 0 && res.remote === 'skipped');
  const gh = await svc.ghost('endless', 1, { rules: 'r' });
  t('ghost(#1) is the best run as a GhostPlayer', gh instanceof LB.GhostPlayer && gh.name === 'P12' && gh.finalScore === 1200);
  t('ghost refuses a different rules hash', (await svc.ghost('endless', 1, { rules: 'other' })) === null);
  await svc.submitScore({ name: 'Bad', score: 9999, replay: { v: 1, events: [[5, 0, 'P', 10], [1, 0, 'P', 20]] } });
  t('an invalid replay is dropped, the score is still kept', (await svc.top10())[0].score === 9999 && !(await svc.top10())[0].hasReplay);
  const svc2 = new LB.LeaderboardService(); const errs = []; const oe = console.error; console.error = (...a) => errs.push(a.join(' '));
  svc2.init({ kv, config: { url: 'https://x.supabase.co', publishableKey: 'sb_secret_nope' } }); console.error = oe;
  t('a secret key in the config is refused → local mode', svc2.status === 'local' && !svc2.isRemoteConfigured && errs.length === 1);
}
console.log('── v2.2 SafetyFX (WCAG 2.3.1 flash budget, reduced motion) ──');
{
  let now = 0; const lim = new FX.FlashLimiter({ now: () => now });
  const pattern = [0, 100, 200, 300, 400, 1000, 1150, 1201, 1300, 2500];
  const allowed = pattern.filter(tm => { now = tm; return lim.allow(); });
  let worst = 0; for (const a of allowed) worst = Math.max(worst, allowed.filter(b => b >= a && b <= a + 1000).length);
  t('never more than 3 flash starts in any closed 1-second interval', worst <= 3 && allowed.length >= 6, `allowed=${JSON.stringify(allowed)} worst=${worst}`);
  t('saturated red is detected and lightened below the 0.8 ratio', FX.isSaturatedRed(255, 0, 0) && !FX.isSaturatedRed(...FX.safeFlashColor(255, 0, 0)) && FX.safeFlashColor(0, 255, 255).join() === '0,255,255');
  const calls = []; const cam = { flash: (...a) => { calls.push(['flash', ...a]); return cam; }, shake: (...a) => { calls.push(['shake', ...a]); return cam; } };
  const reg = new Map([['reducedMotion', false]]); const registry = { get: (k) => reg.get(k) };
  now = 0; const stats = FX.installCameraSafety({ cameras: { main: cam } }, registry, { limiter: new FX.FlashLimiter({ now: () => now }) });
  for (let i = 0; i < 6; i++) { now = i * 50; cam.flash(300, 255, 0, 0); }
  cam.shake(100, 0.01);
  t('patched camera: 6 rapid flashes → 3 shown, 3 dropped, red recoloured', stats.flashesShown === 3 && stats.flashesDropped === 3 && stats.flashesRecoloured === 3 && calls.filter(c => c[0] === 'flash').every(c => c[2] === 255 && c[3] > 0));
  reg.set('reducedMotion', true); now = 5000; cam.flash(200); cam.shake(100, 0.01);
  t('REDUCED MOTION: no flashes, no shakes', stats.flashesDropped === 4 && stats.shakesSkipped === 1 && calls.filter(c => c[0] === 'shake').length === 1);
  t('installing twice returns the same stats (no double patch)', FX.installCameraSafety({ cameras: { main: cam } }, registry) === stats);
  // v2.4: the lights on the beat, and the lanes, keep to the same rule
  t('beat lights: every beat below 180 BPM, every second beat from 180, fewer than three a second at any tempo a run reaches',
    FX.beatStride(128) === 1 && FX.beatStride(179.9) === 1 && FX.beatStride(180) === 2 && FX.beatStride(192) === 2 && FX.beatStride(300) === 2 && FX.beatStride(0) === 1 && FX.beatStride(NaN) === 1
    && Array.from({ length: 261 }, (_, i) => 40 + i).every(bpm => bpm / 60 / FX.beatStride(bpm) < 3));
  const inAnySecond = (list) => Math.max(0, ...list.map(a => list.filter(b => b >= a && b <= a + 1000).length));
  let at = 0; const alone = new FX.FlashLimiter({ now: () => at }), lanesOnly = [];
  for (at = 0; at <= 5000; at += 50) if (alone.allow(1)) lanesOnly.push(at);
  t('lanes alone: two light up in any second, however fast the hits come', inAnySecond(lanesOnly) === 2 && lanesOnly.length >= 8, JSON.stringify(lanesOnly));
  const shared = new FX.FlashLimiter({ now: () => at }), lane = [], camera = [];
  for (at = 0; at <= 5000; at += 50) { if (shared.allow(1)) lane.push(at); if (at % 400 === 0 && shared.allow()) camera.push(at); }
  t('lanes and camera share one budget: three flashes in any second, and the camera still gets its turn', inAnySecond([...lane, ...camera].sort((a, b) => a - b)) <= 3 && inAnySecond(lane) <= 2 && camera.length >= 4 && lane.length >= 2, `lane=${lane} camera=${camera}`);
}

// ═══════════════ v2.3 ═══════════════
const SR = await import('../ScoreRules.js');
const SIM = await import('./sim_run.mjs');
console.log('── v2.3 ScoreRules mirrors the game (drift guard) ──');
{
  const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const gs = src('GameScene.js'), pw = src('Powerups.js'), cd = src('Conductor.js');
  t('points/damage: HIT 100/20 · GOOD 150/25 · PERFECT 200/30', /let points = 100;\s*let damage = 20;/.test(gs) && /points = 200;\s*damage = 30;/.test(gs) && /points = 150;\s*damage = 25;/.test(gs)
    && SR.SCORE_RULES.points.P === 200 && SR.SCORE_RULES.points.G === 150 && SR.SCORE_RULES.points.H === 100 && SR.SCORE_RULES.damage.P === 30 && SR.SCORE_RULES.damage.G === 25 && SR.SCORE_RULES.damage.H === 20);
  t('doubling is Math.round(points × scoreMult) and scoreMult is 2 or 1', /points = Math\.round\(points \* \(this\.powerups \? this\.powerups\.scoreMult\(\) : 1\)\);/.test(gs) && /scoreMult\(\)\s*\{ return this\.nowFn\(\) < this\.fx\.scoreMultUntil \? 2 : 1; \}/.test(pw));
  t('DOUBLE DOWN lasts 12 s, pickups 6 s, both on the run\'s own clock', /double_down:\s*\{[^}]*durationMs: 12000/.test(pw) && /const STAR_MS = 6000;/.test(pw) && !/delayedCall/.test(pw) && /nowFn: \(\) => this\._runMs\(\)/.test(gs) &&SR.SCORE_RULES.doubleDownMs === 12000 && SR.SCORE_RULES.pickupLifeMs === 6000);
  t('enemy HP 100, then 100 + 20 × defeats; next enemy after 500 ms of the run\'s own time', /new Enemy\(this, width \* 0\.75, height \* 0\.52, this\.tour \? this\.tour\.health\(0\) : 100\)/.test(gs) && /this\._nextEnemy = \{ at: this\._runMs\(\) \+ 500, health: this\.tour \? this\.tour\.health\(this\.enemiesDefeated\) : 100 \+ \(this\.enemiesDefeated \* 20\), tempo \};/.test(gs) && SR.SCORE_RULES.respawnMs === 500 && SR.SCORE_RULES.firstEnemyHp === 100 && SR.SCORE_RULES.enemyHpStep === 20);
  t('BPM clamped to 40..300, at most one marker per beat', /Math\.max\(40, Math\.min\(300, n\)\)/.test(cd) && /if \(this\.beatCount < this\.nextSpawnBeat\) return;/.test(gs) && SR.SCORE_RULES.maxBpm === 300);
  t('v2.3 respawn guard in place (no damage, no extra defeat while the next enemy is on its way)', /if \(!this\._enemyRespawning\) \{/.test(gs) && /this\._enemyRespawning = true;/.test(gs) && /this\.enemy = new Enemy\(this, width \* 0\.75, height \* 0\.52, next\.health\);\s*this\._enemyRespawning = false;/.test(gs) && /this\._enemyRespawning = false;.*\r?\n\s*this\._nextEnemy = null;/.test(gs) && /if \(!next \|\| this\._runMs\(\) < next\.at\) return;\s*this\._nextEnemy = null;/.test(gs));
  t('v2.3 DOUBLE DOWN pick-ups are written into the replay', /if \(id === 'double_down'\) this\._recordFx\('D'\)/.test(gs));
  t('six valid rules fingerprints (3 timing modes × NO-FAIL)', SR.VALID_RULES.size === 6 && SR.VALID_RULES.has(LB.rulesHash({ timingMode: 'strict', noFail: true })) && !SR.VALID_RULES.has(LB.rulesHash({ timingMode: 'turbo' })));
  t('LeaderboardService re-exports the shared helpers unchanged', LB.rulesHash === SR.rulesHash && LB.sanitizeName === SR.sanitizeName && LB.fnv1a === SR.fnv1a && LB.MAX_EVENTS === SR.CHECK_LIMITS.maxEvents && LB.MAX_EVENTS === 9000);
}
console.log('── v2.3 honest runs always pass (simulated, seeded) ──');
{
  const failures = []; const sum = { hits: 0, doubled: 0, dd: 0, kills: 0, events: 0, maxEvents: 0, pauses: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    const opts = { seed, seconds: 30 + (seed % 9) * 55, timingMode: SR.SCORE_RULES.timingModes[seed % 3], noFail: seed % 2 === 0,
      skill: 0.55 + (seed % 5) * 0.1, perfectBias: 0.2 + (seed % 4) * 0.25, mobile: seed % 7 === 0, pauses: seed % 4 };
    const { run, truth } = SIM.simulateRun(LB, opts);
    const v = SR.checkRun(run);
    if (!v.ok) failures.push({ seed, code: v.code, reason: v.reason });
    sum.hits += truth.hits; sum.doubled += truth.doubled; sum.dd += truth.doubleDowns; sum.kills += truth.kills;
    sum.events += run.replay.events.length; sum.maxEvents = Math.max(sum.maxEvents, run.replay.events.length);
  }
  t(`400 honest runs (30 s – 8 min, every timing mode, NO-FAIL, phone speed, pauses, lagging respawns) all pass`, failures.length === 0, JSON.stringify(failures.slice(0, 3)));
  t(`…and they really exercise the rules (${sum.hits} hits, ${sum.doubled} doubled, ${sum.dd} DOUBLE DOWNs, ${sum.kills} defeats, up to ${sum.maxEvents} judgments/run)`, sum.doubled > 100 && sum.dd > 20 && sum.kills > 400 && sum.maxEvents > 600);
  const heavy = SIM.simulateDoubleHeavy(LB, 7);
  const hv = SR.checkRun(heavy);
  t('a run where every defeat drops a DOUBLE DOWN passes', hv.ok && hv.stats.doubled > 200 && hv.stats.doubleDowns === heavy.enemies, JSON.stringify(hv.code ? hv : hv.stats));
  const long = SIM.simulateRun(LB, { seed: 99, seconds: 2700, skill: 0.97, perfectBias: 0.9, pauses: 0 });
  const lv = SR.checkRun(long.run);
  t(`a 45-minute high-skill run (${long.run.replay.events.length} judgments) passes`, lv.ok && long.run.replay.events.length > 4500, JSON.stringify(lv.code ? lv : lv.stats));
  // the defeat bounds: a shorter respawn delay never yields fewer defeats
  let mono = true;
  for (let seed = 500; seed < 560; seed++) {
    const ev = SIM.simulateRun(LB, { seed, seconds: 240 }).run.replay.events;
    const ks = [400, 500, 700, 1000, 1500, 2500].map(w => SR.simulateKills(ev, w).kills);
    for (let i = 1; i < ks.length; i++) if (ks[i] > ks[i - 1]) mono = false;
  }
  t('simulateKills: defeats never increase as the respawn delay grows (60 runs × 6 delays)', mono);
}
console.log('── v2.3 forged runs are rejected ──');
{
  const base = SIM.simulateRun(LB, { seed: 4242, seconds: 300, skill: 0.9 }).run;
  const ok0 = SR.checkRun(base);
  t('(baseline) the untouched run passes', ok0.ok, JSON.stringify(ok0));
  const clone = (r) => JSON.parse(JSON.stringify(r));
  const expect = (name, r, code) => { const v = SR.checkRun(r); t(`${name} → ${code}`, !v.ok && v.code === code, JSON.stringify(v)); };
  const bumpFrom = (r, i, by) => { for (let k = i; k < r.replay.events.length; k++) r.replay.events[k][3] += by; r.replay.finalScore += by; r.score += by; };
  let r = clone(base); r.score += 1000; expect('submitted score edited (+1000)', r, 'score');
  r = clone(base); r.score += 1000; r.replay.finalScore += 1000; expect('score and replay total edited together', r, 'score');
  r = clone(base); { const i = r.replay.events.findIndex(e => e[2] === 'P'); bumpFrom(r, i, 50); } expect('one PERFECT made worth 250 (all later events shifted to match)', r, 'points');
  r = clone(base); { const i = r.replay.events.findIndex(e => e[2] === 'M'); bumpFrom(r, i, 100); } expect('a MISS that adds points', r, 'points');
  r = clone(base); { const i = r.replay.events.findIndex(e => e[2] === 'G'); bumpFrom(r, i, 150); } expect('a GOOD doubled with no DOUBLE DOWN picked up', r, 'double');
  r = clone(base); r.enemies += 3; expect('ENEMIES inflated by 3', r, 'enemies');
  r = clone(base); r.enemies = 0; expect('ENEMIES set to 0', r, 'enemies');
  r = clone(base); r.rules = r.replay.rules = 'deadbeef'; expect('an unknown rules fingerprint', r, 'rules');
  r = clone(base); r.rules = LB.rulesHash({ timingMode: 'relaxed' }); expect('rules sent ≠ rules recorded', r, 'rules');
  r = clone(base); r.board = 'chart:x'; expect('board sent ≠ board recorded', r, 'board');
  r = clone(base); r.replay.truncated = true; expect('a truncated replay', r, 'truncated');
  r = clone(base); r.replay.durationMs = 5; expect('run length shorter than its events', r, 'duration');
  r = clone(base); r.replay.fx = [[10, 'X']]; expect('an unknown power-up code', r, 'shape');
  r = clone(base); r.replay.events[5][0] = r.replay.events[4][0] - 1; expect('time running backwards', r, 'shape');
  // hand-built: 4 PERFECTs defeat enemy #1 (100 HP), a DOUBLE DOWN follows
  const mk = (hits, { fx = [], enemies = 1, rules = LB.rulesHash({}) } = {}) => {
    let s = 0; const events = hits.map(([ms, code, dbl]) => { s += SR.SCORE_RULES.points[code] * (dbl ? 2 : 1); return [ms, 1, code, s]; });
    return { board: 'endless', rules, score: s, enemies, replay: { v: 1, board: 'endless', rules, durationMs: (hits.length ? hits[hits.length - 1][0] : 0) + 1000, finalScore: s, events, fx } };
  };
  const kill = [[500, 'P'], [1000, 'P'], [1500, 'P'], [2000, 'P']];
  const good = mk([...kill, [2600, 'P', true], [13900, 'P', true]], { fx: [[2100, 'D']] });
  t('(hand-built) doubled hits inside the 12 s after a DOUBLE DOWN pass', SR.checkRun(good).ok, JSON.stringify(SR.checkRun(good)));
  expect('a doubled hit 12.5 s after the DOUBLE DOWN', mk([...kill, [2600, 'P', true], [14600, 'P', true]], { fx: [[2100, 'D']] }), 'double');
  expect('a DOUBLE DOWN before any enemy could fall', mk([[400, 'P', false], ...kill.slice(1), [2600, 'P', true]], { fx: [[450, 'D']] }), 'double');
  expect('two DOUBLE DOWNs from one defeat', mk([...kill, [2600, 'P', true]], { fx: [[2100, 'D'], [2200, 'D']] }), 'double');
  expect('25 hits inside one second', mk(Array.from({ length: 25 }, (_, i) => [1000 + i * 40, 'H'])), 'rate');
  expect('6 hits a second for a minute (the game spawns at most 5)', mk(Array.from({ length: 360 }, (_, i) => [1000 + Math.floor(i * 1000 / 6), 'H']), { enemies: 15 }), 'rate');
}
console.log('── v2.3 recorder + service: fx, truncation, local pre-check, no queue for rejected runs ──');
{
  const rec = new LB.ReplayRecorder({ maxEvents: 3 }); rec.start(0);
  for (let i = 0; i < 5; i++) rec.record(i * 100, 0, 'HIT!', (i + 1) * 100);
  rec.recordFx(150, 'D'); rec.recordFx(120, 'D');
  const j = rec.toJSON(1000);
  t('a full recorder marks the replay truncated (the run goes on, online it cannot be checked)', j.truncated === true && j.events.length === 3);
  t('fx moments are kept in order (never run backwards)', JSON.stringify(j.fx) === JSON.stringify([[150, 'D'], [150, 'D']]));
  t('durationMs is never shorter than the last event', new LB.ReplayRecorder().toJSON().durationMs === 0);

  const store = new Map();
  const kv = { async getKV(k, f = null) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : f; }, async setKV(k, v) { store.set(k, JSON.parse(JSON.stringify(v))); return true; } };
  const quiet = async (fn) => { const o = [console.log, console.warn]; console.log = console.warn = () => {}; try { return await fn(); } finally { [console.log, console.warn] = o; } };
  const svc = new LB.LeaderboardService(); await quiet(() => svc.init({ kv, config: null }));
  const calls = []; let mode = 'ok';
  svc.remote = { kind: 'remote', async submit(e) { calls.push(e); if (mode === 'ok') return { ok: true, rank: 7 }; const err = new Error('submit-score ' + (mode === 'reject' ? '422 rejected' : '503')); err.status = mode === 'reject' ? 422 : 503; err.permanent = mode === 'reject'; throw err; } };
  const honest = SIM.simulateRun(LB, { seed: 77, seconds: 90 }).run;
  const entry = { name: 'Max', score: honest.score, enemies: honest.enemies, replay: honest.replay };
  let res = await quiet(() => svc.submitScore(entry));
  t('an honest run is sent online and reports its world rank', res.remote === 'sent' && res.remoteRank === 7 && calls.length === 1);
  res = await quiet(() => svc.submitScore({ ...entry, score: entry.score + 5000 }));
  t('a run that fails the local check stays local (never sent, never queued)', res.remote === 'local-only' && calls.length === 1 && (await svc.pendingCount()) === 0 && /score/.test(res.reason));
  mode = 'reject'; res = await quiet(() => svc.submitScore(entry));
  t('a server rejection (422) is final: not queued', res.remote === 'rejected' && (await svc.pendingCount()) === 0);
  mode = 'down'; res = await quiet(() => svc.submitScore(entry));
  t('a server outage (503) queues the run for later', res.remote === 'queued' && (await svc.pendingCount()) === 1 && svc.status === 'offline');
  mode = 'reject'; await quiet(() => svc.flushPending());
  t('flushPending drops a queued run the server rejects', (await svc.pendingCount()) === 0);
  mode = 'ok'; res = await quiet(() => svc.submitScore({ ...entry, board: 'chart:demo' }));
  t('chart boards stay on this device', res.remote === 'local-only' && /chart/.test(res.reason));
}

console.log('── v2.4 the online board comes and goes: no run is lost, none is sent twice ──');
{
  const store = new Map(), copy = (v) => JSON.parse(JSON.stringify(v)), wait = (ms) => new Promise(r => setTimeout(r, ms)); let full = false;
  const kv = { async getKV(k, f = null) { await wait(1); return store.has(k) ? copy(store.get(k)) : f; }, async setKV(k, v) { await wait(1); if (full) return false; store.set(k, copy(v)); return true; } };
  const quiet = async (fn) => { const o = [console.log, console.warn]; console.log = console.warn = () => {}; try { return await fn(); } finally { [console.log, console.warn] = o; } };
  const honest = SIM.simulateRun(LB, { seed: 78, seconds: 60 }).run, run = (name) => ({ name, score: honest.score, enemies: honest.enemies, replay: honest.replay });
  const down = new Set(), got = [], tried = [], svc = new LB.LeaderboardService(); await quiet(() => svc.init({ kv, config: null }));
  svc.remote = { kind: 'remote', async submit(e) { tried.push([e.name, e.id]); await wait(3); if (down.has('all') || down.has(e.name)) { const err = new Error('503'); err.status = 503; throw err; } got.push(e.name); return { ok: true, rank: 1 }; } };
  const waiting = async () => (await svc._pending()).map(e => e.name).sort().join();
  down.add('all'); await quiet(() => Promise.all(['A', 'B', 'C'].map(n => svc.submitScore(run(n)))));
  t('three runs that fail at the same moment all wait, and the board says offline', (await waiting()) === 'A,B,C' && svc.status === 'offline', await waiting());
  down.delete('all'); down.add('D');
  const [n1, n2] = await quiet(() => Promise.all([svc.flushPending(), svc.flushPending(), svc.submitScore(run('D'))]));
  t('two flushes at once are one: every run is sent once; a run that joins meanwhile is not lost', got.join() === 'A,B,C' && n1 === 3 && n2 === 3 && (await waiting()) === 'D', JSON.stringify({ got, n1, n2 }) + await waiting());
  await quiet(() => svc.flushPending()); t('still no answer: it stays, and the board says offline', (await waiting()) === 'D' && svc.status === 'offline');
  down.delete('D'); await quiet(() => svc.flushPending()); t('an answer: it goes, and the board says online', (await waiting()) === '' && svc.status === 'online' && got.join() === 'A,B,C,D');
  store.set('scores:pending', ['OLD1', 'OLD2'].map(n => copy(svc._normalize(run(n))))); down.add('OLD1'); await quiet(() => svc.flushPending());
  down.delete('OLD1'); await quiet(() => svc.flushPending());
  t('runs that an older version left waiting go too', (await waiting()) === '' && got.slice(-2).join() === 'OLD1,OLD2');
  full = true; down.add('all'); const e = await quiet(() => svc.submitScore(run('E')));
  t('a browser that stores nothing: no local rank is claimed, and the reason is given', e.stored === false && e.rank === 0 && e.remote === 'queued' && /did not store/.test(e.reason), JSON.stringify(e));
  down.delete('all'); await quiet(() => svc.flushPending()); await quiet(() => svc.flushPending());
  t('…but the run is still sent, once, when the connection is back', got.filter(n => n === 'E').length === 1 && (await waiting()) === '');
  const { RUN_ID } = await import('../supabase/functions/submit-score/handler.js'), idsOf = (n) => tried.filter(x => x[0] === n).map(x => x[1]), retried = ['A', 'B', 'C', 'D', 'E', 'OLD1'];
  t('v2.4.1: a run has one id for all its tries, from the first one on, and no other run has it', retried.every(n => idsOf(n).length >= 2 && new Set(idsOf(n)).size === 1 && RUN_ID.test(idsOf(n)[0])) && new Set(retried.map(n => idsOf(n)[0])).size === retried.length, JSON.stringify(tried));
  let tries = 0; const urls = [], client = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } };
  const ad = new LB.SupabaseAdapter({ url: 'https://x.supabase.co', publishableKey: 'sb_publishable_x' }, { timeoutMs: 300, importer: async (u) => { urls.push(u); if (++tries === 1) throw new Error('no network'); return { createClient: () => client }; } });
  const first = await ad.ready().then(() => 'ok', () => 'failed'), again = await Promise.all([ad.ready(), ad.ready()]);
  t('a failed connection is tried again, once for everybody who asks, from an address the browser has not given up on', first === 'failed' && again.every(Boolean) && tries === 2 && new Set(urls).size === 2, JSON.stringify(urls));
  const goth = '\u{10330}', name = SR.sanitizeName('a' + goth.repeat(20)); let whole = true; try { encodeURIComponent(name); } catch (x) { whole = false; }
  t('names are counted in whole letters, as the database does', SR.sanitizeName(goth) === null && SR.sanitizeName(goth + goth) === goth + goth && [...name].length === 16 && whole && SR.sanitizeName('ABCDEFGHIJKLMNOPQRS') === 'ABCDEFGHIJKLMNOP');
}

console.log('── v2.3 Charts (format, recorder, spawner) + calibration fix ──');
{
  const CH = await import('../Charts.js');
  const laneKeys = [['1', '2', '3', 'Q', 'W', 'E', 'A', 'S', 'D', 'Z', 'X', 'LEFT'], ['4', '5', '6', '7', 'R', 'T', 'Y', 'U', 'F', 'G', 'H', 'C', 'V', 'B', 'SPACE', 'UP', 'DOWN'], ['8', '9', '0', 'I', 'O', 'P', 'J', 'K', 'L', 'N', 'M', 'RIGHT']];
  const good = { v: 1, meta: { title: 'Demo', artist: 'Max', bpm: 120, offset: 0.05 }, notes: [[500, 0, 'A'], [1000, 1, 'SPACE'], [1000, 2, 'K'], [1500, 0, 'A']] };
  t('a valid chart passes (incl. a two-lane chord)', CH.validateChart(good, laneKeys).ok, JSON.stringify(CH.validateChart(good, laneKeys)));
  const variants = [
    { ...good, notes: [[1000, 0, 'A'], [500, 1, 'R']] },
    { ...good, notes: [[500, 0, 'K']] },
    { ...good, meta: { ...good.meta, bpm: 999 } },
    { ...good, notes: [[500, 0, 'A'], [520, 0, 'S']] },
    { ...good, v: 2 },
    { ...good, notes: [] }
  ];
  t('rejects: notes out of order, a key from another lane, BPM 999, same-lane notes 20 ms apart, wrong version, no notes', variants.every(c => !CH.validateChart(c, laneKeys).ok), JSON.stringify(variants.map(c => CH.validateChart(c, laneKeys).reason)));
  const b = CH.chartBoard('Rave Planet!! (Extended Mix 2026)');
  t('chartBoard: "chart:" + slug, never longer than the database allows (32)', b.startsWith('chart:rave-planet-extended') && b.length <= 32 && CH.chartBoard('') === 'chart:song' && CH.chartBoard('rave-planet') === 'chart:rave-planet', b);
  t('quantize snaps to the beat grid (120 BPM sixteenths = 125 ms, with offset)', JSON.stringify(CH.quantizeNotes([[130, 0, 'A'], [180, 1, 'R']], { bpm: 120, division: 4 })) === '[[125,0,"A"],[125,1,"R"]]' && CH.quantizeNotes([[180, 0, 'A']], { bpm: 120, offsetMs: 50, division: 4 })[0][0] === 175);
  const rec = new CH.ChartRecorder({ songKey: 'demo', title: 'Demo', artist: 'Max' });
  [[1010, 0, 'A'], [1500, 1, 'R'], [1020, 0, 'A'], [2003, 2, 'K'], [-5, 0, 'A']].forEach(([ms, l, k]) => rec.tap(ms, l, k));
  const made = rec.toChart({ bpm: 120, offset: 0, quantize: { division: 4 } });
  t('recorder: sorted, double taps on one lane merged, negative times ignored, snapped to the grid', JSON.stringify(made.notes) === '[[1000,0,"A"],[1500,1,"R"],[2000,2,"K"]]' && made.meta.bpm === 120 && made.meta.title === 'Demo', JSON.stringify(made.notes));
  t('a recorded chart validates against the game\'s lanes', CH.validateChart(made, laneKeys).ok);
  const sp = new CH.ChartSpawner(good);
  t('spawner: a note appears one travel-time before it sounds, in order, once', sp.due(0, 1000).length === 3 && sp.due(0, 1000).length === 0 && sp.due(100, 1000).length === 0 && sp.due(600, 1000).length === 1 && sp.finished);
  sp.reset(900);
  t('spawner.reset skips notes already in the past (loop/seek)', sp.remaining === 3 && sp.due(900, 0).length === 0 && sp.due(1000, 0).length === 2);
  const one = CH.chartBoard('custom-track-1733800000000-1'), two = CH.chartBoard('custom-track-1733800000000-2');
  t('songs whose keys differ only at the end have their own boards', one !== two && one.length <= 32 && two.length <= 32 && one === CH.chartBoard('custom-track-1733800000000-1') && /^chart:[a-z0-9_-]+$/.test(one), one + ' ' + two);
  {
    const disk = new Map(), wait = () => new Promise(r => setTimeout(r, 1)); let refuse = '';
    const kv = { async getKV(k, f) { await wait(); return disk.has(k) ? JSON.parse(JSON.stringify(disk.get(k))) : f; }, async setKV(k, v) { await wait(); if (refuse && k.startsWith(refuse)) return false; disk.set(k, JSON.parse(JSON.stringify(v))); return true; } };
    const all = await Promise.all(['a', 'b', 'c'].map(k => CH.storeChart(kv, k, good)));
    t('three charts saved at the same moment are all on the list', all.every(v => v === true) && disk.get(CH.CHART_INDEX_KEY).sort().join() === 'a,b,c');
    t('taking one away leaves the others', (await CH.storeChart(kv, 'b', null)) === true && disk.get(CH.CHART_INDEX_KEY).sort().join() === 'a,c');
    refuse = 'chart:'; const no1 = await CH.storeChart(kv, 'd', good); refuse = CH.CHART_INDEX_KEY; const no2 = await CH.storeChart(kv, 'e', good); refuse = '';
    t('a chart that the browser did not store is not reported as saved, and the next one works', no1 === false && no2 === false && !disk.get(CH.CHART_INDEX_KEY).includes('d') && (await CH.storeChart(kv, 'f', good)) === true);
    const song = 'custom-track-1733800000000-77', was = 'chart:custom-track-1733800000000', is = CH.chartBoard(song), run = { id: 'r', name: 'P', score: 900, replay: { board: was, events: [] } };
    disk.clear(); disk.set(CH.CHART_INDEX_KEY, [song, 'rave-planet']); disk.set('scores:' + was, [run]); disk.set('scores:chart:rave-planet', [run]); await CH.adoptOldBoards(kv);
    const first = disk.get('scores:' + is), left = JSON.stringify([disk.get('scores:' + was), disk.get('scores:chart:rave-planet')]) === JSON.stringify([[run], [run]]);
    t('a run of v2.3 on the chart of an uploaded song is found under the board\'s name of today; the old entry stays as it was', is !== was && first?.length === 1 && first[0].score === 900 && first[0].replay.board === is && left, JSON.stringify(first));
    disk.set('scores:' + is, [{ ...run, score: 1200 }]); await CH.adoptOldBoards(kv); const kept = disk.get('scores:' + is)[0].score === 1200;
    disk.delete('scores:' + is); disk.set(CH.CHART_INDEX_KEY, [song, 'custom-track-1733800000000-78']); await CH.adoptOldBoards(kv); const nobody = disk.size === 3; disk.delete(CH.CHART_INDEX_KEY);
    t('the next start leaves what has been played since; runs that two songs shared go to neither; without charts nothing is written', kept && nobody && await CH.adoptOldBoards(kv).then(() => disk.size === 2), JSON.stringify([kept, nobody, [...disk.keys()]]));
    const late = new CH.ChartRecorder({ songKey: 'x', title: 'X' }), end = CH.CHART_LIMITS.maxSongMs;
    const early = late.tap(end - 2000, 0, 'A'), last = late.tap(end - 3, 1, 'R'), over = late.tap(end + 1, 2, 'K'), chart = late.toChart({ bpm: 71, quantize: { division: 4 } });
    t('a tap after the longest song allowed is not taken, and snapping never moves one past it', early && last && !over && late.count === 2 && chart.notes.length >= 1 && CH.validateChart(chart, laneKeys).ok, JSON.stringify(chart.notes));
  }
  const gs = fs.readFileSync(path.join(ROOT, 'GameScene.js'), 'utf8');
  t('calibration fix: beat anchors use the raw audio clock (the offset no longer cancels out)', /this\._lastBeatAtMs = info && typeof info\.atTime === 'number' \? info\.atTime \* 1000 : null;/.test(gs) && /Math\.abs\(this\._lastBeatAtMs - rawNow\) < 150/.test(gs) && !/info\.atTime \* 1000 - \(this\.rhythmSystem\.userLatencyMs/.test(gs));
  t('one marker factory for random beats and charts', (gs.match(/this\._spawnMarker\(/g) || []).length === 2 && /_spawnMarker\(laneIdx, selectedKey, targetTime, travelTime\) \{/.test(gs));
}

console.log('── settings: how much room the uploads have ──');
{
  const { default: SettingsScene, storageRoom } = await import('../SettingsScene.js'), { default: MediaLibrary } = await import('../MediaLibrary.js'), MB = 1048576, GB = 1073741824;
  t('a tap on STORAGE says how much is used of what the browser allows, in MB or GB', storageRoom({ usage: 12.34 * MB, quota: 2.5 * GB }) === ' Used: 12.3 MB of about 2.5 GB.' && storageRoom({ usage: 0, quota: 300 * MB }) === ' Used: 0.0 MB of about 300 MB.', storageRoom({ usage: 12.34 * MB, quota: 2.5 * GB }) + '|' + storageRoom({ usage: 0, quota: 300 * MB }));
  t('and says nothing about room when the browser does not tell', storageRoom({ usage: 5 * MB, quota: 0 }) === '' && storageRoom(null) === '' && storageRoom({}) === '');
  // The browser asks the player whether to keep the uploads. Meanwhile the player may leave SETTINGS and come back.
  const ask = MediaLibrary.requestPersist, status = MediaLibrary.storageStatus; MediaLibrary.storageStatus = async () => ({});
  const visit = async (leaves) => {
    let answer; MediaLibrary.requestPersist = () => new Promise(done => { answer = done; });
    const line = { said: [], setText(x) { this.said.push(x); } }, s = Object.assign(Object.create(SettingsScene.prototype), { sys: { isActive: () => true }, _visit: 1, _page: 2, _videoStatus: line, _refresh() {} });
    const done = s._keepUploads(); if (leaves) { s._visit = 2; s._videoStatus = line; } answer(true); await done; return line.said.length;
  };
  const stayed = await visit(false), back = await visit(true); Object.assign(MediaLibrary, { requestPersist: ask, storageStatus: status });
  t('the answer to STORAGE is shown to who waited for it, not on a later visit', stayed === 1 && back === 0, `${stayed} ${back}`);
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
