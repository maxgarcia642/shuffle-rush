/**
 * A seeded stand-in for a real endless run, used to prove the score check never rejects an
 * honest player. It follows GameScene's rules (one marker per beat at most, 1–3 beat gaps, denser
 * and a tenth faster in fever, +10 BPM per defeat and per 50 combo up to 300, music that speeds up
 * with the run, notes that land on whole beats, enemy HP 100 + 20 × defeats, no damage while the
 * next enemy is on its way, DOUBLE DOWN = 12 s of wall-clock time, pauses that stop play time but
 * not the wall clock) and records through the game's own ReplayRecorder.
 * The respawn delay is drawn per defeat (480–1500 ms) to imitate a device that lags.
 */

/** ConductorMath.tempoPlan, repeated so that this file imports nothing and also runs in Deno.
 *  rhythm.test.mjs fails if the two ever differ. → { rate, bpm } */
export function heardTempo(songBpm, targetBpm) {
  const target = Math.max(songBpm, Math.min(300, targetBpm));
  let best = null;
  for (const notesPerBeat of [1, 2, 4]) {
    const base = songBpm * notesPerBeat;
    if (base > 300) break;
    const rate = Math.max(1, Math.min(1.5, target / base, 300 / base)), off = Math.abs(base * rate - target);
    if (!best || off < best.off - 1e-6) best = { rate, bpm: base * rate, off };
  }
  return best;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function simulateRun(LB, { seed = 1, seconds = 120, timingMode = 'normal', noFail = false, skill = 0.85, perfectBias = 0.5, mobile = false, pauses = 2, nameEntryMs = 4000, songBpm = 90 + (seed * 37) % 91 } = {}) {
  const rnd = mulberry32(seed);
  const rules = LB.rulesHash({ timingMode, noFail });
  const timingScale = ({ relaxed: 1.3, normal: 1, strict: 0.7 })[timingMode] || 1;
  const rec = new LB.ReplayRecorder({ board: 'endless', rules });
  const audio0 = 50000;
  rec.start(audio0);

  let pausedSoFar = 0;                       // wall time spent paused so far
  const audioAt = (play) => audio0 + play + pausedSoFar;
  const wallAt = (play) => play + pausedSoFar;

  let bpm = songBpm, heard = heardTempo(songBpm, songBpm), beatCount = 0, nextSpawnBeat = 0, combo = 0, score = 0, kills = 0;
  let hp = 100, respawnUntil = -Infinity, doubleUntilWall = -Infinity, dilateUntilWall = -Infinity, slowUntilWall = -Infinity;
  let shield = false, comboKeeper = false, fever = false;
  const endPlay = seconds * 1000;
  const q = [];
  const push = (ev) => { let i = q.length; while (i > 0 && q[i - 1].t > ev.t) i--; q.splice(i, 0, ev); };
  // GameScene._applyTempo: the next beat and the notes on their way down move with the music
  const applyTempo = (t) => {
    const was = heard;
    heard = heardTempo(songBpm, Math.min(300, bpm * (fever ? 1.1 : 1)));
    if (heard.bpm === was.bpm) return;
    for (const e of q) {
      if (e.t <= t) continue;
      if (e.type === 'judge') e.t = t + (e.t - t) * was.rate / heard.rate;
      else if (e.type === 'beat') e.t = t + (e.t - t) * was.bpm / heard.bpm;
    }
    q.sort((a, b) => a.t - b.t);
  };
  push({ t: 100, type: 'beat' });
  for (let i = 0; i < pauses; i++) push({ t: Math.floor(rnd() * endPlay), type: 'pause', ms: 1000 + Math.floor(rnd() * 20000) });

  const truth = { hits: 0, misses: 0, doubled: 0, doubleDowns: 0, kills: 0 };
  while (q.length) {
    const ev = q.shift();
    if (ev.t > endPlay) break;
    const t = ev.t;
    if (ev.type === 'pause') { pausedSoFar += ev.ms; rec.addPause(ev.ms); continue; }
    if (ev.type === 'beat') {
      beatCount++;
      const beatMs = 60000 / heard.bpm;
      push({ t: t + beatMs, type: 'beat' });                 // Conductor reads the CURRENT bpm
      if (beatCount < nextSpawnBeat) continue;
      const c = rnd();
      let gap = 3;
      if (fever) { if (c < 0.4) gap = 1; else if (c < 0.7) gap = 2; }
      else if (c < 0.05) gap = 1;
      else if (c < 0.25) gap = 2;
      nextSpawnBeat = beatCount + gap;
      const travel = Math.max(600, beatMs * (mobile ? 1.4 : 2.0)) * (wallAt(t) < slowUntilWall ? 1.25 : 1);
      const target = t + Math.max(1, Math.ceil(travel / beatMs - 1e-6)) * beatMs;
      const lane = Math.floor(rnd() * 3);
      const hit = rnd() < skill;
      const wScaleNow = (wallAt(t) < dilateUntilWall ? 1.4 : 1) * timingScale;
      if (hit) {
        const r = rnd();
        const band = r < perfectBias ? 0.95 * 100 : r < perfectBias + (1 - perfectBias) * 0.6 ? 199 : 299;
        const d = (rnd() * 2 - 1) * band * Math.min(1, wScaleNow);
        const at = Math.max(t, target + d);                       // a marker can't be hit before it spawns
        push({ t: at, type: 'judge', lane, hit: true, absD: Math.abs(target - at) });
      } else {
        push({ t: target + 300 * wScaleNow + 5 + rnd() * 16, type: 'judge', lane, hit: false });
      }
      continue;
    }
    if (ev.type === 'grab') {
      const w = wallAt(t);
      if (ev.id === 'double_down') { doubleUntilWall = w + 12000; rec.recordFx(audioAt(t), 'D'); truth.doubleDowns++; }
      else if (ev.id === 'time_dilator') dilateUntilWall = w + 10000;
      else if (ev.id === 'slow_groove') slowUntilWall = w + 8000;
      else if (ev.id === 'groove_shield') shield = true;
      else if (ev.id === 'combo_keeper') comboKeeper = true;
      continue;
    }
    // judge
    const w = wallAt(t);
    if (!ev.hit) {
      if (shield) { shield = false; continue; }               // GROOVE SHIELD: the miss is not recorded
      if (comboKeeper) comboKeeper = false; else combo = 0;
      truth.misses++;
      rec.record(audioAt(t), ev.lane, 'MISS', score);
      if (combo < 20 && fever) { fever = false; applyTempo(t); }
      continue;
    }
    const wScale = (w < dilateUntilWall ? 1.4 : 1) * timingScale;
    let judgment = 'HIT!', points = 100, damage = 20;
    if (ev.absD < 100 * wScale) { judgment = 'PERFECT!'; points = 200; damage = 30; }
    else if (ev.absD < 200 * wScale) { judgment = 'GOOD!'; points = 150; damage = 25; }
    const mult = w < doubleUntilWall ? 2 : 1;
    if (mult === 2) truth.doubled++;
    score += points * mult;
    combo++; truth.hits++;
    if (combo % 50 === 0) { bpm = Math.min(300, bpm + 10); applyTempo(t); }
    if (combo >= 20 && !fever) { fever = true; applyTempo(t); }
    rec.record(audioAt(t), ev.lane, judgment, score);
    if (t >= respawnUntil) {
      hp -= damage;
      if (hp <= 0) {
        kills++; truth.kills++;
        bpm = Math.min(bpm + 10, 300); applyTempo(t);
        hp = 100 + 20 * kills;
        respawnUntil = t + 480 + rnd() * 1020;               // a lagging device stretches the 500 ms
        if (rnd() < 0.35) {
          const ids = ['time_dilator', 'groove_shield', 'double_down', 'combo_keeper', 'second_wind', 'slow_groove'];
          const id = ids[Math.floor(rnd() * ids.length)];
          if (rnd() < 0.85) push({ t: t + 200 + rnd() * 5500, type: 'grab', id });
        }
      }
    }
  }
  const replay = rec.toJSON(audioAt(endPlay) + nameEntryMs);
  return { run: { board: 'endless', rules, score, enemies: kills, replay }, truth };
}

/** A forced DOUBLE DOWN-heavy run: every defeat drops a DOUBLE DOWN that is grabbed at once. */
export function simulateDoubleHeavy(LB, seed = 7) {
  const rnd = mulberry32(seed);
  const rules = LB.rulesHash({ timingMode: 'normal', noFail: false });
  const rec = new LB.ReplayRecorder({ board: 'endless', rules });
  rec.start(0);
  let t = 0, score = 0, hp = 100, kills = 0, backAt = -Infinity, until = -Infinity;
  for (let i = 0; i < 1500; i++) {
    t += 220 + Math.floor(rnd() * 200);
    const doubled = t < until;
    score += 200 * (doubled ? 2 : 1);
    rec.record(t, i % 3, 'PERFECT!', score);
    if (t >= backAt) { hp -= 30; if (hp <= 0) { kills++; hp = 100 + 20 * kills; backAt = t + 500; rec.recordFx(t + 150, 'D'); until = t + 150 + 12000; } }
  }
  return { board: 'endless', rules, score, enemies: kills, replay: rec.toJSON(t + 1000) };
}
