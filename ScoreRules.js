/**
 * ScoreRules (v2.3) — Shuffle Rush's scoring rules, written once and used in two places:
 *   • the browser (LeaderboardService): shape checks for ghost replays, and a pre-check before a
 *     run is sent online (a run that fails it stays on this device);
 *   • the Supabase Edge Function "submit-score": the check that counts. Its folder holds a
 *     byte-identical copy of this file (tests/function_handler.test.mjs compares the two).
 * Pure ES module: no imports, no DOM. Runs in browsers, Node and Deno.
 *
 * What checkRun() proves, and what it can't
 *   It re-adds the run from its replay with the game's own numbers (PERFECT 200 · GOOD 150 ·
 *   HIT 100, ×2 only inside a recorded DOUBLE DOWN), replays the enemy fights to bound the
 *   ENEMIES count, and caps hits per second at what one marker per beat at 300 BPM allows.
 *   Editing the score, inventing points, or claiming more hits than the game can spawn is caught.
 *   A replay forged to obey every rule (a perfect "bot" run) still passes: the notes are random
 *   on the player's device, so no server can know which notes really fell.
 *
 * Every number below mirrors game code; tests/run.mjs reads GameScene.js, Powerups.js and
 * Conductor.js and fails if one of them drifts.
 */

export const REPLAY_VERSION = 1;

export const SCORE_RULES = Object.freeze({
  points: Object.freeze({ P: 200, G: 150, H: 100, M: 0 }),   // GameScene.onHitInput
  damage: Object.freeze({ P: 30, G: 25, H: 20, M: 0 }),      // GameScene.onHitInput → enemy.takeDamage
  doubleDownMs: 12000,      // Powerups.js double_down, in replay time (up to v2.3 on the wall clock: a pause could shorten it)
  pickupLifeMs: 6000,       // Powerups.js: an uncollected pickup disappears after 6 s of play
  firstEnemyHp: 100,        // GameScene: new Enemy(…, 100)
  enemyHpStep: 20,          // GameScene.spawnNewEnemy: 100 + defeated × 20
  respawnMs: 500,           // GameScene.spawnNewEnemy: the next enemy comes after 500 ms of play
  maxBpm: 300,              // Conductor.setBPM clamps to 40..300, and onBeat spawns at most one marker per beat
  timingModes: Object.freeze(['relaxed', 'normal', 'strict'])
});

export const CHECK_LIMITS = Object.freeze({
  maxEvents: 9000,          // = ReplayRecorder's cap. A longer run is marked "truncated" and stays on the device.
  maxFx: 2000,
  maxDurationMs: 6 * 3600 * 1000,
  maxScore: 50000000,       // = the database check on scores.score
  maxEnemies: 1000000,
  doubleToleranceMs: 250,   // around a DOUBLE DOWN: audio clock vs wall clock, up to v2.3
  respawnMinMs: 400,        // the 500 ms respawn is never shorter in replay time…
  respawnMaxMs: 2500,       // …but up to v2.3 it ran on Phaser's clock, which a struggling device slows down
  burstWindowMs: 1000,
  burstMaxHits: 20,         // ≤ 5 markers/s at 300 BPM; stacked markers after a long stall can bunch up
  avgHitsPerSecond: 5.2,    // over the whole run: one marker per beat at 300 BPM = 5/s
  avgSlackHits: 15
});

const CODES = new Set(['P', 'G', 'H', 'M']);
const FX_CODES = new Set(['D']);   // D = DOUBLE DOWN picked up

/** 32-bit FNV-1a → 8 hex chars. Deterministic, dependency-free. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Rules fingerprint: a ghost only races runs recorded under the same timing mode + NO-FAIL. */
export function rulesHash({ timingMode = 'normal', noFail = false } = {}) {
  return fnv1a(`sr-v2|${timingMode}|${noFail ? 1 : 0}`);
}

/** The six fingerprints the game can produce (3 timing modes × NO-FAIL on/off). */
export const VALID_RULES = Object.freeze(new Set(
  SCORE_RULES.timingModes.flatMap(m => [rulesHash({ timingMode: m, noFail: false }), rulesHash({ timingMode: m, noFail: true })])
));

/** Boards that may go online. Chart boards ('chart:<songKey>') stay on the device for now. */
export const ONLINE_BOARDS = Object.freeze(new Set(['endless']));

// ── display names: 2–16 characters, letters/digits/space/_ . -, small blocklist ─────────
// Stems are ROT13-encoded so the source doesn't ship a readable list of slurs.
const rot13 = (s) => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97));
// Substring stems (rarely inside innocent names) vs whole words (would hit names like "Grape",
// "Nazir" or "Torpedo" as substrings).
const BLOCK_STEMS = ['shpx', 'fuvg', 'ovgpu', 'phag', 'avtt', 'snttbg', 'uvgyre', 'cbea', 'jubre', 'fyhg', 'ergneq', 'qvpxurnq', 'chffl', 'zbyrfg', 'cnrqb', 'xvyy lbhefrys']
  .map(rot13).map(s => s.replace(/\s+/g, ''));
const BLOCK_WORDS = ['kkk', 'xxx', 'xlf', 'frk', 'encr', 'anmv', 'crqb'].map(rot13);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's' };

export function sanitizeName(raw) {
  const clean = String(raw ?? '').normalize('NFKC')
    .replace(/[^\p{L}\p{N} _.\-]/gu, '')
    .replace(/\s+/g, ' ').trim();
  const s = [...clean].slice(0, 16).join('').trim();                        // whole characters, as the database counts them:
  if ([...s].length < 2) return null;                                       // .length and .slice() cut some letters in half
  const words = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    .map(w => w.replace(/[0134578@$]/g, ch => LEET[ch] || ch));
  const flat = words.join('');
  if (BLOCK_STEMS.some(st => flat.includes(st))) return null;
  if (words.some(w => BLOCK_WORDS.includes(w))) return null;
  return s;
}

/**
 * Shape + sanity check (used for every ghost the game loads). Returns { ok, reason }.
 * Events: [ms, lane, code, scoreAfter] — ms is play time since the run started (pauses removed).
 * Optional: fx [[ms, 'D'], …] (DOUBLE DOWN pick-ups) and truncated: true (the recorder was full).
 */
export function validateReplayShape(r, limits = CHECK_LIMITS) {
  if (!r || typeof r !== 'object') return { ok: false, reason: 'no replay' };
  if (r.v !== REPLAY_VERSION) return { ok: false, reason: 'unknown replay version ' + r.v };
  if (!Array.isArray(r.events)) return { ok: false, reason: 'events missing' };
  if (r.events.length > limits.maxEvents) return { ok: false, reason: 'too many events' };
  let lastMs = 0, lastScore = 0;
  for (const e of r.events) {
    if (!Array.isArray(e) || e.length !== 4) return { ok: false, reason: 'bad event' };
    const [ms, lane, code, score] = e;
    if (!Number.isInteger(ms) || ms < lastMs) return { ok: false, reason: 'time not monotonic' };
    if (!Number.isInteger(lane) || lane < 0 || lane > 9) return { ok: false, reason: 'bad lane' };
    if (!CODES.has(code)) return { ok: false, reason: 'bad judgment code' };
    if (!Number.isInteger(score) || score < lastScore) return { ok: false, reason: 'score went down' };
    lastMs = ms; lastScore = score;
  }
  if (r.fx !== undefined) {
    if (!Array.isArray(r.fx) || r.fx.length > limits.maxFx) return { ok: false, reason: 'bad fx list' };
    let fxMs = 0;
    for (const f of r.fx) {
      if (!Array.isArray(f) || f.length !== 2 || !Number.isInteger(f[0]) || f[0] < fxMs || !FX_CODES.has(f[1])) return { ok: false, reason: 'bad fx event' };
      fxMs = f[0];
    }
  }
  return { ok: true, reason: '' };
}

/**
 * Replays the enemy fights. GameScene (v2.3) ignores hits while the next enemy is on its way,
 * so with a fixed respawn delay the defeats are fully determined by the hits. Since v2.4 that
 * delay is 500 ms of replay time. In a v2.3 run it varies (Phaser's clock), so callers run this
 * twice — with the shortest and longest plausible delay — and the true count lies between the two
 * (a shorter delay never produces fewer defeats; see tests).
 */
export function simulateKills(events, respawnMs, R = SCORE_RULES) {
  let hp = R.firstEnemyHp, kills = 0, backAt = -Infinity;
  const times = [];
  for (const e of events) {
    const dmg = R.damage[e[2]] || 0;
    if (!dmg || e[0] < backAt) continue;
    hp -= dmg;
    if (hp <= 0) {
      kills++; times.push(e[0]);
      hp = R.firstEnemyHp + R.enemyHpStep * kills;
      backAt = e[0] + respawnMs;
    }
  }
  return { kills, times };
}

/**
 * The full check. run = { board, rules, score, enemies, replay }.
 * → { ok: true, stats } or { ok: false, code, reason }.
 * Codes: shape · truncated · board · rules · score · enemies · duration · points · rate · double
 */
export function checkRun(run, { limits = CHECK_LIMITS, rules: R = SCORE_RULES } = {}) {
  const fail = (code, reason) => ({ ok: false, code, reason });
  const { board, rules, score, enemies, replay } = run || {};
  const shape = validateReplayShape(replay, limits);
  if (!shape.ok) return fail('shape', shape.reason);
  if (replay.truncated) return fail('truncated', `the run is longer than the ${limits.maxEvents}-judgment replay limit`);
  if (typeof board !== 'string' || replay.board !== board) return fail('board', 'replay board does not match');
  if (!VALID_RULES.has(replay.rules) || replay.rules !== rules) return fail('rules', 'unknown or mismatched rules fingerprint');
  if (!Number.isInteger(score) || score < 0 || score > limits.maxScore) return fail('score', 'score out of range');
  if (!Number.isInteger(enemies) || enemies < 0 || enemies > limits.maxEnemies) return fail('enemies', 'enemy count out of range');

  const ev = replay.events;
  const lastMs = ev.length ? ev[ev.length - 1][0] : 0;
  if (!Number.isInteger(replay.durationMs) || replay.durationMs < lastMs || replay.durationMs > limits.maxDurationMs) return fail('duration', 'run length does not fit its events');
  const final = ev.length ? ev[ev.length - 1][3] : 0;
  if (replay.finalScore !== final) return fail('score', 'replay final score ≠ last event');
  if (score !== final) return fail('score', `submitted score ${score} ≠ replay score ${final}`);

  // 1. points: every judgment adds exactly its value, or double that value
  let prev = 0;
  const hitTimes = [], doubled = [];
  for (const [ms, , code, s] of ev) {
    const d = s - prev, base = R.points[code];
    if (code === 'M') {
      if (d !== 0) return fail('points', `a MISS added ${d} points at ${ms} ms`);
    } else {
      hitTimes.push(ms);
      if (d === 2 * base) doubled.push(ms);
      else if (d !== base) return fail('points', `${code} worth ${d} at ${ms} ms (the game gives ${base}, or ${2 * base} during DOUBLE DOWN)`);
    }
    prev = s;
  }

  // 2. rate: no more hits than the game can spawn markers
  for (let i = 0, j = 0; i < hitTimes.length; i++) {
    while (hitTimes[j] < hitTimes[i] - limits.burstWindowMs + 1) j++;
    if (i - j + 1 > limits.burstMaxHits) return fail('rate', `${i - j + 1} hits within ${limits.burstWindowMs} ms at ${hitTimes[i]} ms`);
  }
  const maxAvg = Math.floor(limits.avgHitsPerSecond * lastMs / 1000 + limits.avgSlackHits);
  if (hitTimes.length > maxAvg) return fail('rate', `${hitTimes.length} hits in ${Math.round(lastMs / 1000)} s (the game spawns at most ${maxAvg})`);

  // 3. enemies: between the fewest and the most defeats these hits allow
  const most = simulateKills(ev, limits.respawnMinMs, R);
  const fewest = simulateKills(ev, limits.respawnMaxMs, R).kills;
  if (enemies < fewest || enemies > most.kills) return fail('enemies', `${enemies} enemies claimed; these hits defeat ${fewest}–${most.kills}`);

  // 4. DOUBLE DOWN: each pick-up needs its own earlier defeat; doubled hits sit inside a 12 s window
  const D = (replay.fx || []).filter(f => f[1] === 'D').map(f => f[0]);
  const tol = limits.doubleToleranceMs;
  for (let j = 0; j < D.length; j++) {
    if (j >= most.times.length || D[j] < most.times[j] - tol) return fail('double', `DOUBLE DOWN #${j + 1} at ${D[j]} ms comes before an enemy could have dropped it`);
  }
  for (let i = 0, k = -1; i < doubled.length; i++) {
    const t = doubled[i];
    while (k + 1 < D.length && D[k + 1] <= t + tol) k++;
    if (k < 0 || t > D[k] + R.doubleDownMs + tol) return fail('double', `doubled points at ${t} ms with no DOUBLE DOWN active`);
  }

  return {
    ok: true,
    stats: { hits: hitTimes.length, misses: ev.length - hitTimes.length, doubled: doubled.length, doubleDowns: D.length, enemiesRange: [fewest, most.kills], durationMs: replay.durationMs }
  };
}
