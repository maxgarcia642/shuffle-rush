/**
 * LeaderboardService (v2.2, server-checked submits since v2.3) — local-first leaderboard + async "ghost" replays.
 *
 * One interface, two adapters:
 *   submitScore({ name, score, enemies, board, replay }) · top10(board) · ghost(board, rank)
 * - LocalAdapter is always present: top-10 lists (with replays) in IndexedDB through
 *   MediaLibrary.setKV/getKV under 'scores:<board>'. GameScene's old localStorage keys
 *   (shuffleRushLeaderboard / shuffleRushHighScore) keep working exactly as before.
 * - SupabaseAdapter is created ONLY when LeaderboardConfig.js holds a project URL and a
 *   publishable key. It signs players in anonymously (no email, no personal data), reads
 *   public.scores directly (row-level security: read-only for the browser) and, since v2.3,
 *   WRITES only through the Edge Function "submit-score", which re-checks the replay with
 *   ScoreRules.js before it inserts (docs/leaderboard.sql, supabase/functions/submit-score).
 *   Offline, timeout or a paused free project → local mode, the score is queued and retried.
 *   A run the rules reject is never queued: it stays on this device.
 *   v2.4.1: a run has its id before it is sent for the first time and keeps it while it waits, so
 *   the board can tell the same run sent again (its answer got lost) from a new one.
 *
 * Why "board" and not "song": a Shuffle Rush run is endless and chains random tracks, so
 * one run is not one song. Runs are ranked on the 'endless' board; a ghost only plays
 * against runs recorded under the same rules (timing mode + NO-FAIL), checked by rulesHash.
 *
 * Replay format v1 (small enough for a JSON column):
 *   { v: 1, board, rules, durationMs, finalScore, events: [[ms, lane, code, scoreAfter], ...],
 *     fx: [[ms, 'D'], ...] (v2.3: DOUBLE DOWN pick-ups), truncated?: true (recorder was full) }
 *   ms = play time since the run started (pauses excluded), on the conductor clock
 *   code = 'P' PERFECT · 'G' GOOD · 'H' HIT · 'M' MISS
 */
import {
  REPLAY_VERSION, CHECK_LIMITS, ONLINE_BOARDS, fnv1a, rulesHash, sanitizeName, validateReplayShape, checkRun
} from './ScoreRules.js';
export { REPLAY_VERSION, fnv1a, rulesHash, sanitizeName, checkRun };

export const MAX_EVENTS = CHECK_LIMITS.maxEvents;   // 9000 (v2.2: 6000)
export const MAX_FX = CHECK_LIMITS.maxFx;
export const LOCAL_KEEP = 10;
export const PENDING_MAX = 20;
// Exact pinned build of the official client (npm: @supabase/supabase-js 2.119.2, Nov 2026).
export const SUPABASE_ESM_URL = 'https://esm.sh/@supabase/supabase-js@2.119.2';

export const JUDGMENT_CODES = { 'PERFECT!': 'P', 'GOOD!': 'G', 'HIT!': 'H', MISS: 'M' };
const CODES = new Set(['P', 'G', 'H', 'M']);

/** True for keys that must never ship in browser code: sb_secret_… or a legacy service_role JWT. */
export function isForbiddenKey(key) {
  const k = String(key || '');
  if (/^sb_secret_/i.test(k)) return true;
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(json)?.role === 'service_role';
    } catch (e) { return false; }
  }
  return false;
}

// ── replays ──────────────────────────────────────────────────────────────────────────
export class ReplayRecorder {
  constructor({ board = 'endless', rules = '', maxEvents = MAX_EVENTS, maxFx = MAX_FX } = {}) {
    this.board = board; this.rules = rules; this.maxEvents = maxEvents; this.maxFx = maxFx;
    this.events = []; this.fx = []; this.truncated = false; this.t0 = null; this.pausedMs = 0; this.finalScore = 0;
  }
  start(nowMs) { this.t0 = nowMs; this.pausedMs = 0; this.events = []; this.fx = []; this.truncated = false; this.finalScore = 0; }
  get started() { return this.t0 !== null; }
  addPause(ms) { if (ms > 0 && Number.isFinite(ms)) this.pausedMs += ms; }
  elapsed(nowMs) { return this.t0 === null ? 0 : Math.max(0, Math.round(nowMs - this.t0 - this.pausedMs)); }
  /** judgment: 'PERFECT!' | 'GOOD!' | 'HIT!' | 'MISS' (or a one-letter code). */
  record(nowMs, lane, judgment, scoreAfter) {
    if (this.t0 === null) return false;
    if (this.events.length >= this.maxEvents) { this.truncated = true; return false; }   // the run goes on; online it can't be checked
    const code = JUDGMENT_CODES[judgment] || String(judgment || '').charAt(0).toUpperCase();
    if (!CODES.has(code)) return false;
    let ms = this.elapsed(nowMs);
    const last = this.events[this.events.length - 1];
    if (last && ms < last[0]) ms = last[0];                       // keep the stream monotonic
    const score = Math.max(last ? last[3] : 0, Math.round(scoreAfter) || 0);
    this.events.push([ms, Math.max(0, Math.min(9, lane | 0)), code, score]);
    this.finalScore = score;
    return true;
  }
  /** v2.3: power-up moments the server needs to re-add the score ('D' = DOUBLE DOWN picked up). */
  recordFx(nowMs, code) {
    if (this.t0 === null || this.fx.length >= this.maxFx) return false;
    let ms = this.elapsed(nowMs);
    const last = this.fx[this.fx.length - 1];
    if (last && ms < last[0]) ms = last[0];
    this.fx.push([ms, String(code)]);
    return true;
  }
  toJSON(nowMs = null) {
    let durationMs = nowMs !== null ? this.elapsed(nowMs) : (this.events.length ? this.events[this.events.length - 1][0] : 0);
    const lastMs = this.events.length ? this.events[this.events.length - 1][0] : 0;
    if (durationMs < lastMs) durationMs = lastMs;
    const out = { v: REPLAY_VERSION, board: this.board, rules: this.rules, durationMs, finalScore: this.finalScore, events: this.events.map(e => e.slice()), fx: this.fx.map(f => f.slice()) };
    if (this.truncated) out.truncated = true;
    return out;
  }
}

/** Shape + sanity check (ScoreRules.validateReplayShape). Returns { ok, reason }. */
export function validateReplay(r) { return validateReplayShape(r); }

/** Plays a recorded run back against the clock: "where was the rival at this point?" */
export class GhostPlayer {
  constructor(replay, { name = 'GHOST', source = 'local' } = {}) {
    this.replay = replay; this.name = name; this.source = source;
    this.i = 0; this.score = 0; this.last = null;
  }
  advance(elapsedMs) {
    const ev = this.replay.events;
    while (this.i < ev.length && ev[this.i][0] <= elapsedMs) { this.last = ev[this.i]; this.score = ev[this.i][3]; this.i++; }
    return this.score;
  }
  get finished() { return this.i >= this.replay.events.length; }
  get finalScore() { return this.replay.finalScore || 0; }
  /** Positive = you are ahead of the ghost. */
  lead(myScore) { return Math.round(myScore) - this.score; }
}

// ── adapters ─────────────────────────────────────────────────────────────────────────
const newId = () => Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
const summarize = (e, i) => ({ rank: i + 1, id: e.id, name: e.name, score: e.score, enemies: e.enemies || 0, date: e.date || '', hasReplay: !!e.replay });

export class LocalAdapter {
  constructor(kv) { this.kv = kv; this.kind = 'local'; }
  _key(board) { return 'scores:' + board; }
  async _list(board) { const v = await this.kv.getKV(this._key(board), []); return Array.isArray(v) ? v : []; }
  /** → { id, rank, stored }. rank 0: not in the top 10. stored false: the browser did not keep it (its storage is full or switched off). */
  async submit(entry) {
    const list = await this._list(entry.board);
    const id = entry.id || newId();
    list.push({ id, name: entry.name, score: entry.score, enemies: entry.enemies || 0, date: entry.date || new Date().toISOString().slice(0, 10), replay: entry.replay || null });
    list.sort((a, b) => b.score - a.score);
    const top = list.slice(0, LOCAL_KEEP);
    const stored = (await this.kv.setKV(this._key(entry.board), top)) !== false;      // setKV answers false, it does not throw
    return { id, rank: stored ? top.findIndex(e => e.id === id) + 1 : 0, stored };
  }
  async top10(board) { return (await this._list(board)).slice(0, LOCAL_KEEP).map(summarize); }
  async clear(board) { await this.kv.setKV(this._key(board), []); }
  async ghost(board, rank = 1) {
    const e = (await this._list(board))[rank - 1];
    return e && e.replay ? { replay: e.replay, name: e.name, score: e.score } : null;
  }
}

function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(what + ' timed out after ' + ms + ' ms')), ms); })])
    .finally(() => clearTimeout(t));
}
function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
  if (typeof AbortController === 'undefined') return undefined;
  const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal;
}

/** v2.3: the project is set up but its owner hasn't switched on anonymous sign-ins yet. */
function anonDisabledError() {
  const e = new Error('anonymous sign-ins are switched off in Supabase (Authentication → Sign In / Providers → Allow anonymous sign-ins)');
  e.code = 'anon_disabled';
  return e;
}

export class SupabaseAdapter {
  /** config: { url, publishableKey, esmUrl? }; importer(url) → module (tests inject one). */
  constructor(config, { importer = (u) => import(/* @vite-ignore */ u), timeoutMs = 5000 } = {}) {
    this.config = config; this.importer = importer; this.timeoutMs = timeoutMs; this.kind = 'remote';
    this.client = null; this.userId = null; this._ready = null; this._made = null; this._tries = 0;
  }
  /** Signed in and ready. A failure is not kept, so the board comes back with the connection: the next call tries again. */
  ready() {
    if (!this._ready) {
      const mine = this._ready = this._init();
      mine.catch(() => { if (this._ready === mine) this._ready = null; });
    }
    return this._ready;
  }
  async _init() {
    if (!this._made) {
      // some browsers remember a failed import by its address: '#1' and so on makes them fetch it again
      const url = (this.config.esmUrl || SUPABASE_ESM_URL) + (this._tries ? '#' + this._tries : ''); this._tries++;
      const mod = await withTimeout(this.importer(url), this.timeoutMs * 2, 'loading supabase-js');
      this._made = mod.createClient(this.config.url, this.config.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
    const client = this._made;                                // one for the page, however often signing in is tried
    // Reuse a saved session first: sign-ups are rate-limited per IP (30/h by default), and a
    // fresh anonymous user on every visit would also litter auth.users with orphans.
    const got = await withTimeout(client.auth.getSession(), this.timeoutMs, 'getSession');
    let session = got && got.data ? got.data.session : null;
    if (!session) {
      // v2.3: ask Auth's public settings first. If the project owner hasn't switched on anonymous
      // sign-ins yet, don't attempt one (it would fail with a 422 the browser logs in red).
      if (await this._anonymousSignInsOff()) throw anonDisabledError();
      const r = await withTimeout(client.auth.signInAnonymously(), this.timeoutMs, 'signInAnonymously');
      if (r.error) throw (r.error.code === 'anonymous_provider_disabled' ? anonDisabledError() : r.error);
      session = r.data && r.data.session;
    }
    if (!session || !session.user) throw new Error('no session after anonymous sign-in');
    this.client = client; this.userId = session.user.id;
    return true;
  }
  /** → true only when Auth says plainly that anonymous sign-ins are off (any doubt → try signing in). */
  async _anonymousSignInsOff() {
    try {
      const url = String(this.config.url).replace(/\/+$/, '') + '/auth/v1/settings';
      const res = await withTimeout(fetch(url, { headers: { apikey: this.config.publishableKey } }), this.timeoutMs, 'auth settings');
      if (!res.ok) return false;
      const s = await res.json();
      return !!(s && s.external && s.external.anonymous_users === false);
    } catch (e) { return false; }
  }
  /**
   * v2.3: scores go through the Edge Function "submit-score" (the browser has no INSERT right).
   * Errors carry .status and .permanent: a 4xx verdict (422 rejected, 400 bad request, 413 too
   * big) will never succeed, so the service must not queue it; 401/408/429/5xx/network may.
   */
  async submit(entry) {
    await this.ready();
    const body = {
      run_id: entry.id || null, board: entry.board, display_name: sanitizeName(entry.name) || 'PLAYER',
      score: Math.max(0, Math.round(entry.score) || 0), enemies: Math.max(0, entry.enemies | 0),
      rules: entry.replay ? String(entry.replay.rules || '') : '', replay: entry.replay || null
    };
    const { data, error } = await this.client.functions.invoke('submit-score', { body, timeout: this.timeoutMs * 2 });
    if (error) {
      const ctx = error.context;
      const status = ctx && typeof ctx.status === 'number' ? ctx.status : 0;
      let detail = '';
      try { if (ctx && typeof ctx.json === 'function') { const b = await ctx.json(); detail = (b && (b.reason || b.error)) || ''; } } catch (e) { /* not JSON */ }
      const err = new Error(('submit-score ' + (status || '') + ' ' + (detail || error.message || error)).replace(/\s+/g, ' ').trim());
      err.status = status;
      err.permanent = status >= 400 && status < 500 && ![401, 408, 429].includes(status);
      throw err;
    }
    return { ok: true, id: data && data.id != null ? data.id : null, rank: data && data.rank != null ? data.rank : null };
  }
  async top10(board) {
    await this.ready();
    const { data, error } = await this.client.from('scores')
      .select('id,display_name,score,enemies,created_at')
      .eq('board', board).order('score', { ascending: false }).limit(10)
      .abortSignal(timeoutSignal(this.timeoutMs));
    if (error) throw error;
    return (data || []).map((r, i) => ({ rank: i + 1, id: r.id, name: r.display_name, score: r.score, enemies: r.enemies || 0, date: String(r.created_at || '').slice(0, 10), hasReplay: true }));
  }
  async ghost(board, rank = 1) {
    await this.ready();
    const { data, error } = await this.client.from('scores')
      .select('display_name,score,replay')
      .eq('board', board).order('score', { ascending: false }).range(rank - 1, rank - 1)
      .abortSignal(timeoutSignal(this.timeoutMs));
    if (error) throw error;
    const r = data && data[0];
    return r && r.replay ? { replay: r.replay, name: r.display_name, score: r.score } : null;
  }
}

// ── the service ──────────────────────────────────────────────────────────────────────
export class LeaderboardService {
  constructor() {
    this.local = null; this.remote = null; this.kv = null; this.status = 'local'; this.listeners = new Set();
    this._turn = Promise.resolve(); this._kept = null; this._flushing = null;      // see _changePending and flushPending
  }

  /** kv = MediaLibrary (getKV/setKV). config = LeaderboardConfig.js's SUPABASE_CONFIG (or null). */
  init({ kv, config = null, importer, timeoutMs } = {}) {
    this.kv = kv; this.local = new LocalAdapter(kv); this.remote = null;
    if (config && isForbiddenKey(config.publishableKey)) {
      console.error('leaderboard: LeaderboardConfig.js holds a SECRET / service_role key — refusing to use it in browser code. Use the publishable key (sb_publishable_…). Staying in local mode.');
      config = null;
    }
    if (!config || !config.url || !config.publishableKey) {
      this._setStatus('local');
      console.log('leaderboard: local mode');
      return this;
    }
    this.remote = new SupabaseAdapter(config, { importer, timeoutMs });
    this._setStatus('connecting');
    // Never block boot on the network.
    this.remote.ready()
      .then(() => { this._setStatus('online'); console.log('leaderboard: online (Supabase)'); return this.flushPending(); })
      .catch(e => {
        if (e && e.code === 'anon_disabled') {
          // set up but not switched on: runs are kept and queued, and go up once it's switched on
          this._trouble(e);
          console.log('leaderboard: online board set up but not switched on yet — ' + e.message + ' — local mode, runs are queued');
          return;
        }
        this._trouble(e); console.warn('leaderboard: online board unreachable — local mode (' + (e && e.message || e) + ')');
      });
    return this;
  }
  get isRemoteConfigured() { return !!this.remote; }
  onStatus(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _setStatus(s) { this.status = s; this.listeners.forEach(fn => { try { fn(s); } catch (e) { /* ignore */ } }); }
  /** The online board did not answer, or its owner has not switched it on yet. */
  _trouble(e) { const s = e && e.code === 'anon_disabled' ? 'disabled' : 'offline'; if (this.status !== s) this._setStatus(s); }

  _normalize(entry) {
    return {
      name: String(entry.name || 'PLAYER').slice(0, 24), score: Math.max(0, Math.round(entry.score) || 0),
      enemies: Math.max(0, entry.enemies | 0), board: entry.board || 'endless',
      date: entry.date || new Date().toISOString().slice(0, 10),
      replay: entry.replay && validateReplay(entry.replay).ok ? entry.replay : null
    };
  }
  /** The local check that mirrors the server's (ScoreRules.checkRun). → { ok, code?, reason? } */
  _onlineVerdict(e) {
    if (!ONLINE_BOARDS.has(e.board)) return { ok: false, code: 'board', reason: 'chart boards stay on this device' };
    if (!e.replay) return { ok: false, code: 'shape', reason: 'no valid replay' };
    return checkRun({ board: e.board, rules: e.replay.rules, score: e.score, enemies: e.enemies, replay: e.replay });
  }
  async submitScore(entry) {
    if (!this.local) throw new Error('LeaderboardService.init() was not called');
    const e = { ...this._normalize(entry), id: newId() };                     // one id for all its tries
    const local = await this.local.submit(e);
    let remote = 'skipped', remoteRank = null, reason = '';
    if (this.remote) {
      const verdict = this._onlineVerdict(e);
      if (!verdict.ok) {
        remote = 'local-only'; reason = verdict.reason;
        console.warn('leaderboard: run kept on this device only (' + verdict.code + ': ' + verdict.reason + ')');
      } else {
        try {
          const r = await this.remote.submit(e);
          remote = 'sent'; remoteRank = r && r.rank != null ? r.rank : null;
          if (this.status !== 'online') { this._setStatus('online'); this.flushPending().catch(() => {}); }   // it is back: the runs that waited go too
        } catch (err) {
          if (err && err.permanent) {
            remote = 'rejected'; reason = err.message;
            console.warn('leaderboard: the online board did not accept this run (' + err.message + ')');
          } else {
            if (!err || err.status !== 429) this._trouble(err);                              // 429: it answers, this player was too quick
            remote = 'queued';
            if (!(await this._queue(e))) reason = 'the browser did not store the waiting run: it is sent later only if the page stays open';
            if (reason || this.status !== 'disabled') console.warn('leaderboard: score queued for later (' + (err && err.message || err) + ')' + (reason ? '; ' + reason : ''));
          }
        }
      }
    }
    return { ...local, remote, remoteRank, reason };
  }
  async top10(board = 'endless', { source = 'local' } = {}) {
    if (source === 'remote') {
      if (!this.remote) return [];
      try { const rows = await this.remote.top10(board); if (this.status !== 'online') this._setStatus('online'); return rows; }
      catch (e) { this._trouble(e); return []; }
    }
    return this.local ? this.local.top10(board) : [];
  }
  /** Forgets the runs saved on this device. The online board is not touched. */
  async clearLocal(board = 'endless') { if (this.local) await this.local.clear(board); }
  /** v2.5: the signed-in client, for live races (LiveRace.js). Throws with code 'local' (no online board is set up) or 'anon_disabled' (not switched on yet). */
  async onlineClient() {
    if (!this.remote) throw Object.assign(new Error('no online board is set up'), { code: 'local' });
    await this.remote.ready();
    return this.remote.client;
  }
  /** → GhostPlayer or null. rules must match the current run's rulesHash. */
  async ghost(board = 'endless', rank = 1, { source = 'local', rules = null } = {}) {
    let g = null;
    try { g = source === 'remote' ? (this.remote ? await this.remote.ghost(board, rank) : null) : await this.local.ghost(board, rank); }
    catch (e) { this._trouble(e); return null; }
    if (!g) return null;
    const check = validateReplay(g.replay);
    if (!check.ok) { console.warn('leaderboard: ghost rejected —', check.reason); return null; }
    if (g.replay.board !== board || (rules !== null && g.replay.rules !== rules)) return null;   // different rules: don't race it
    return new GhostPlayer(g.replay, { name: g.name, source });
  }
  /** The runs that wait. _kept is that list when the browser would not store it: it lasts until the page is closed. */
  async _pending() {
    if (this._kept) return this._kept;
    const q = this.kv ? await this.kv.getKV('scores:pending', []) : []; return Array.isArray(q) ? q : [];
  }
  async pendingCount() { return (await this._pending()).length; }
  /**
   * Changes the list of waiting runs: read, change, write back. One change after the other, because two at
   * the same time would each write their own copy and a run would be gone. → false: the browser did not store it.
   */
  _changePending(change) {
    const mine = this._turn.then(async () => {
      const list = change(await this._pending()).slice(-PENDING_MAX), stored = (await this.kv.setKV('scores:pending', list)) !== false;
      this._kept = stored ? null : list;
      return stored;
    });
    this._turn = mine.catch(() => {});
    return mine;
  }
  _queue(e) { return this._changePending(q => [...q, e]); }
  /** Sends the runs that wait, oldest first. A second call while one is sending joins it. → how many were sent */
  flushPending() {
    if (!this.remote) return Promise.resolve(0);
    if (!this._flushing) this._flushing = this._flush().finally(() => { this._flushing = null; });
    return this._flushing;
  }
  async _flush() {
    let sent = 0, dropped = 0, trouble = null;
    if (this.status === 'offline') this._setStatus('connecting');
    try { await this.remote.ready?.(); } catch (e) { this._trouble(e); return 0; }
    // Runs that v2.3 left have no id. Theirs follows from the run itself, so that two open tabs give it the same one.
    await this._changePending(q => q.map(e => (e.id ? e : { ...e, id: 'old-' + fnv1a(JSON.stringify(e)) })));
    for (const e of await this._pending()) {
      if (!this._onlineVerdict(e).ok) dropped++;
      else {
        try { await this.remote.submit(e); sent++; }
        catch (err) { if (err && err.permanent) dropped++; else { trouble = err || new Error('no answer'); break; } }      // the others would fare no better now
      }
      await this._changePending(q => q.filter(x => x.id !== e.id));                      // only this one: a run may have been added meanwhile
    }
    if (trouble && trouble.status !== 429) this._trouble(trouble);
    else if (this.status !== 'online') this._setStatus('online');
    if (sent) console.log(`leaderboard: sent ${sent} queued score(s)`);
    if (dropped) console.warn(`leaderboard: ${dropped} queued score(s) were not accepted online and stay on this device`);
    return sent;
  }
}

const Leaderboard = new LeaderboardService();
export default Leaderboard;
