/** Shuffle Rush: is every note on the beat? Beat detection, tempo, tap tempo and whole runs on a virtual clock.
 *  node tests/rhythm.test.mjs */
import { song, worstMiss, rng } from './songs.mjs';
let pass = 0, fail = 0;
function t(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); }
}
const { default: BeatDetector, gridFromTaps, foldTempo, UNSURE_BELOW } = await import('../BeatDetector.js');
const { ConductorMath: M } = await import('../Conductor.js');
const { TapCounter, phaseAt } = await import('../TapTempo.js');
const { heardTempo } = await import('./sim_run.mjs');

console.log('── BeatDetector: made-up songs with a known beat ──');
{
  const songs = [
    { style: 'house', bpm: 128, offset: 0.25 },
    { style: 'house', bpm: 125.4, offset: 0.1, vocals: 0.7, seconds: 90 },          // not a whole number: v2 rounded it and slid off
    { style: 'dnb', bpm: 172.5, offset: 0.31, vocals: 0.6 },
    { style: 'hiphop', bpm: 98.6, offset: 0.12, vocals: 1 },
    { style: 'dembow', bpm: 101.3, offset: 0.44 },
    { style: 'pop', bpm: 118, offset: 0.02, vocals: 1, introBars: 4 }
  ].map((s, i) => ({ seconds: 40, seed: i + 1, ...s }));
  for (const s of songs) {
    const g = await BeatDetector.detectBeatGrid(song(s)), miss = worstMiss(s, g);
    t(`${s.style} at ${s.bpm} BPM, ${s.seconds} s: every beat within 12 ms (worst ${miss.toFixed(1)}), and sure of it`, Math.abs(g.bpm / s.bpm - 1) < 0.002 && miss < 12 && g.confidence >= UNSURE_BELOW, JSON.stringify(g));
  }
  const r = rng(5), flat = (fn) => { const d = Float32Array.from({ length: 44100 * 12 }, (_, i) => fn(i)); return { length: d.length, sampleRate: 44100, duration: 12, numberOfChannels: 1, getChannelData: () => d }; };
  const unsure = [];
  for (const b of [flat(() => r() * 0.4 - 0.2), flat(i => 0.3 * Math.sin(i / 30)), flat(() => 0)]) unsure.push((await BeatDetector.detectBeatGrid(b)).confidence);
  t('noise, a held tone and silence: it says it does not know', unsure.every(c => c < UNSURE_BELOW), unsure.join(' '));
  t('nothing to listen to: 120 BPM, confidence 0', (await BeatDetector.detectBeatGrid(null)).bpm === 120 && (await BeatDetector.detectBeatGrid(null)).confidence === 0);
  t('half and double tempos fold into the range played', foldTempo(64) === 128 && foldTempo(256) === 128 && foldTempo(128) === 128 && foldTempo(0) === 120);
}

console.log('── tap tempo ──');
{
  const r = rng(77), human = (bpm, offset, n, wobble = 0.02) => Array.from({ length: n }, (_, k) => offset + k * 60 / bpm + (r() - 0.5) * 2 * wobble);
  const g = gridFromTaps(human(128, 4.3, 12));
  t('twelve taps, each up to 20 ms off: within 1.5 % of 128 BPM', g && Math.abs(g.bpm / 128 - 1) < 0.015, JSON.stringify(g));
  const gap = human(110, 2, 12); gap.splice(5, 1);
  t('one tap left out does not bend it', Math.abs(gridFromTaps(gap).bpm / 110 - 1) < 0.015);
  t('tapping every second beat gives the same song', Math.abs(gridFromTaps(human(64, 1, 10)).bpm / 128 - 1) < 0.015);
  t('too few taps, or uneven ones, give no answer', gridFromTaps([1, 1.5, 2]) === null && gridFromTaps([1, 1.3, 2.2, 2.4, 3.6, 3.9, 5]) === null);
  const spec = { style: 'house', bpm: 125.4, offset: 0.1, seconds: 60, seed: 9 }, buffer = song(spec);
  const c = new TapCounter((near) => BeatDetector.detectBeatGrid(buffer, near));
  for (const x of human(125.4, 0.1 + 20 * 60 / 125.4, 9)) await c.tap(x);
  t('nine rough taps, then the detector sharpens them: exact to the end of the song', c.grid && c.grid.tapped && worstMiss(spec, c.grid) < 12, JSON.stringify(c.grid));
  await c.tap(60 / 125.4 * 90);
  t('after a long pause a new count starts', c.taps.length === 1 && c.grid === null);
  const other = new TapCounter(async () => ({ bpm: 90, offset: 0, confidence: 1 }));
  for (const x of human(128, 1, 8, 0.004)) await other.tap(x);
  t('the detector can sharpen the player\'s beat but not replace it', Math.abs(other.grid.bpm / 128 - 1) < 0.01);
  t('phaseAt: 0 on the beat, 0.5 halfway', Math.abs(phaseAt({ bpm: 120, offset: 0.25 }, 2.25)) < 1e-9 && Math.abs(phaseAt({ bpm: 120, offset: 0.25 }, 2.5) - 0.5) < 1e-9);
}

console.log('── tempo plan: the music speeds up with the run ──');
{
  let bad = null, last = 0;
  for (let s = 60; s <= 200 && !bad; s += 1.7) {
    last = 0;
    for (let want = 40; want <= 320; want += 5) {
      const p = M.tempoPlan(s, want);
      const ok = p.rate >= 1 && p.rate <= 1.5 + 1e-9 && [1, 2, 4].includes(p.subdivide) && Math.abs(p.bpm - s * p.subdivide * p.rate) < 1e-6 && p.bpm <= 300 + 1e-6 && p.bpm >= last - 1e-6;
      if (!ok) { bad = { s, want, p, last }; break; }
      last = p.bpm;
    }
  }
  t('60–200 BPM songs, any target: speed 1–1.5×, at most 300 BPM, never slower when more is asked for', !bad, JSON.stringify(bad));
  let same = true;
  for (let s = 60; s <= 200; s += 3.3) for (let want = 60; want <= 320; want += 7) { const a = M.tempoPlan(s, want), b = heardTempo(s, want); if (a.rate !== b.rate || a.bpm !== b.bpm) same = false; }
  t('the run simulator (sim_run.mjs) uses the same plan', same);
  const p = (x) => M.tempoPlan(128, x);
  t('a 128 BPM song: itself at 128, 1.25× at 160, 1.5× at 200, double time at 240', p(128).rate === 1 && Math.abs(p(160).rate - 1.25) < 1e-9 && Math.abs(p(200).bpm - 192) < 1e-9 && p(240).subdivide === 2 && p(240).rate === 1);
  t('beatsAhead: 2 beats → 2, 1.4 → 2, 2.5 → 3', M.beatsAhead(1000, 500) === 2 && M.beatsAhead(700, 500) === 2 && M.beatsAhead(1250, 500) === 3);
  t('secondsToNextLine counts in real seconds at any speed', Math.abs(M.secondsToNextLine(10.1, 120, 0) - 0.4) < 1e-9 && Math.abs(M.secondsToNextLine(10.1, 180, 0, 1.5) - 0.4 / 1.5) < 1e-9);
  t('retime: a note 600 ms away comes in 400 when the song goes 1.5× faster; a past one stays', Math.abs(M.retime(1600, 1000, 1 / 1.5) - 1400) < 1e-9 && M.retime(900, 1000, 0.5) === 900);
}

console.log('── whole runs on a virtual clock: does each note land on the song\'s beat (its half-beat in double time)? ──');
{
  const { default: Conductor } = await import('../Conductor.js');
  const log = console.log; console.log = () => {};
  const { default: GameScene } = await import('../GameScene.js');
  console.log = log;
  // stands in for every Phaser object: any property, any call, answers with itself
  const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any), apply: () => any, set: () => true });
  const real = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, clearTimeout: globalThis.clearTimeout }, dice = Math.random;

  /** seed: what the test does to the run (tempo steps, fever, pauses). game: the dice the game itself throws (which lane, which note). */
  function run({ bpm, offset, seed, mobile, minutes = 4 }, game = 1) {
    const r = rng(seed); let now = 0, id = 0; const jobs = [];
    const at = (ms, fn, every = 0) => { jobs.push({ at: now + Math.max(0, ms), fn, every, id: ++id }); return id; };
    const drop = (x) => { const i = jobs.findIndex(j => j.id === x); if (i >= 0) jobs.splice(i, 1); };
    Object.assign(globalThis, { setTimeout: (fn, ms) => at(ms || 0, fn), setInterval: (fn, ms) => at(ms, fn, ms), clearTimeout: drop, clearInterval: drop });
    Math.random = rng(seed * 1000 + game);                 // the game's dice too: a run that fails can be played again
    try {
      const ctx = { state: 'running', get currentTime() { return now / 1000; } };
      const track = {
        rate: 1, isPlaying: true, isPaused: false, _pos: 3, _at: 0,
        get seek() { return this._pos + (this.isPlaying ? (now / 1000 - this._at) * this.rate : 0); },
        setRate(x) { this._pos = this.seek; this._at = now / 1000; this.rate = x; },
        pause() { this._pos = this.seek; this.isPlaying = false; this.isPaused = true; }, resume() { this._at = now / 1000; this.isPlaying = true; this.isPaused = false; }, stop() {}, destroy() {}
      };
      const s = Object.create(GameScene.prototype);
      Object.assign(s, { sys: any, add: any, tweens: any, cameras: any, physics: any, time: any, sound: any, registry: { get: () => undefined }, scale: { width: 1024, height: 768 }, player: any, enemy: any, comboText: any,
        juice: any, backdrop: any, stage: any, callouts: any, isMobile: mobile, beatMarkers: [], beatCount: 0, nextSpawnBeat: 0, chartMode: 'off', chartRun: null, combo: 0, currentBPM: 120, songRate: 1, subdivide: 1, _gridReady: true, currentTrack: track, currentTrackKey: 'x', timingScale: 1,
        laneConfig: [0, 1, 2].map(i => ({ x: i, color: 0, keys: ['A'] })), showFeedback() {}, _stageBeat() {}, showPauseMenu() {}, hidePauseMenu() {}, detectedBPMs: new Map(), slow: 1 });
      s.powerups = { travelScale: () => s.slow, windowScale: () => 1 };
      // a note placed in double time belongs to the half-beat, even if the run has slowed to whole beats when it lands
      s._spawnMarker = function (...a) { const m = GameScene.prototype._spawnMarker.apply(this, a); m.perBeat = this.subdivide; m.fall = m.travelTime; return m; };
      s.rhythmSystem = new Conductor({ sound: { context: ctx } }, 120);
      s.rhythmSystem.on('beat', (i) => s.onBeat(i)); s.rhythmSystem.start();
      console.log = () => {}; s._useGrid({ bpm, offset, confidence: 1 }); console.log = log;
      let notes = 0, worst = 0, defeats = 0, fever = 0, pauses = 0, top = 0, shortest = Infinity, speeds = new Set(), jump = 0, seen = 0;
      const mod = (x, m) => ((x % m) + m) % m;
      for (let next = 0; now < minutes * 60000;) {
        jobs.sort((a, b) => a.at - b.at || a.id - b.id);
        if (jobs.length && jobs[0].at <= next) { const j = jobs.shift(); now = Math.max(now, j.at); if (j.every) { j.at = now + j.every; jobs.push(j); } j.fn(); continue; }
        now = next; next += 1000 / 60;
        // All notes of a frame are measured before any of them changes the speed of the song. Measured one by
        // one, the second of two notes in a frame was asked where the song was at the speed the first had just
        // set, and came out up to 5 ms "off the beat" it had landed on: one run in sixty failed for that.
        const landed = s.beatMarkers.filter(m => now >= m.targetTime);
        for (const m of landed) {
          s.beatMarkers.splice(s.beatMarkers.indexOf(m), 1); m.n = ++notes; shortest = Math.min(shortest, m.fall);
          m.late = now - m.targetTime > 40;                              // sat out a pause: judged before it
          if (m.late) continue;
          const pos = track.seek - (now - m.targetTime) / 1000 * track.rate, step = 60 / bpm / m.perBeat, off = mod(pos - offset, step);
          worst = Math.max(worst, Math.min(off, step - off) / track.rate * 1000);
        }
        for (const m of landed) {
          if (m.late) continue;
          if (m.n % 9 === 0) { const before = s.rhythmSystem.bpm, p0 = s.beatMarkers.map(x => M.markerProgress(x.targetTime, now, x.travelTime)); s._raiseTempo(); defeats++; s.beatMarkers.forEach((x, i) => { jump = Math.max(jump, Math.abs(M.markerProgress(x.targetTime, now, x.travelTime) - p0[i])); }); seen = Math.max(seen, s.rhythmSystem.bpm - before); }
          if (r() < 0.06) { s.feverMode = !s.feverMode; s._applyTempo(); fever++; }
          if (r() < 0.05) s.slow = s.slow === 1 ? 1.25 : 1;
        }
        speeds.add(track.rate.toFixed(3)); top = Math.max(top, s.rhythmSystem.bpm);
        if (r() < 0.0012) { s.togglePause(); now += 700 + r() * 9000; next = now; pauses++; s.togglePause(); }
      }
      s.rhythmSystem.destroy();
      return { notes, worst, shortest, defeats, fever, pauses, top, speeds: speeds.size, jump };
    } finally { Object.assign(globalThis, real); Math.random = dice; console.log = log; }
  }
  const GAMES = 25, sum = (list, key) => list.reduce((a, x) => a + x[key], 0), most = (list, key) => Math.max(...list.map(x => x[key]));
  for (const spec of [{ bpm: 128, offset: 0.25, seed: 3 }, { bpm: 125.4, offset: 0.1, seed: 4, mobile: true }, { bpm: 96.7, offset: 0.4, seed: 5 }, { bpm: 174, offset: 0.2, seed: 6, mobile: true }]) {
    const runs = Array.from({ length: GAMES }, (_, i) => ({ game: i + 1, ...run(spec, i + 1) }));
    const bad = runs.filter(x => !(x.notes > 150 && x.worst < 2 && x.top > spec.bpm * 1.4 && x.speeds > 3 && x.jump < 1e-6 && x.shortest >= 600));
    t(`${spec.bpm} BPM${spec.mobile ? ' on a phone' : ''}, ${GAMES} runs of 4 minutes: ${sum(runs, 'notes')} notes through ${sum(runs, 'defeats')} tempo steps, ${sum(runs, 'fever')} fever changes and ${sum(runs, 'pauses')} pauses, up to ${Math.round(most(runs, 'top'))} BPM: worst note ${most(runs, 'worst').toFixed(2)} ms off the beat`,
      bad.length === 0, JSON.stringify(bad.slice(0, 2)));
  }
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
