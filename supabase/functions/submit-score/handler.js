/**
 * submit-score — Shuffle Rush's server-side score check (Supabase Edge Function, Deno).
 *
 * Since v2.3 the browser can only READ public.scores. This function is the only way in:
 *   1. the caller must be a signed-in player: the platform checks the session JWT first
 *      (verify_jwt = true), then we ask Supabase Auth who it is (a deleted user can't post);
 *   2. ScoreRules.checkRun re-adds the run from its replay — ScoreRules.js in this folder is a
 *      byte-identical copy of game/ScoreRules.js (tests/function_handler.test.mjs compares them);
 *   3. public.submit_score (docs/leaderboard.sql) does the rest in one step, a player's attempts
 *      one by one (v2.4.1): at most 5 a minute, refused ones included, and a run that comes twice
 *      is stored once. Replays are kept only for runs placing in the top 100 (ghosts race the
 *      top; the free database stays small).
 * The database is called with the project's secret key, read from the function's own environment
 * (SUPABASE_SECRET_KEYS) — it never reaches a browser.
 *
 * No Deno APIs in this file: index.ts passes the environment in, and the tests run it in Node
 * with a fake fetch.
 *
 * Answers (JSON, CORS-enabled): 201 { ok, id, rank, replayKept, duplicate: false } · 200 the same
 * with duplicate: true, for a run that was stored before · 204 (preflight) · 400 bad body ·
 * 401 no/invalid session · 405 · 413 too large · 422 { code, reason } rejected ·
 * 429 too many attempts · 500 not configured · 502 Auth/database unreachable (or
 * docs/leaderboard.sql of v2.4.1 has not been run yet: the log says so).
 * The game treats 400/413/422 as final (the run stays on the device) and retries the rest.
 */
import { checkRun, sanitizeName, ONLINE_BOARDS } from './ScoreRules.js';

export const LIMITS = Object.freeze({ maxBodyBytes: 600000, perMinute: 5, keepReplayTop: 100 });
/** The id a game gives its run, since v2.4.1. Without one (or with something else) the run counts as new each time it comes. */
export const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;

export const CORS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400'
});

/** SUPABASE_SECRET_KEYS is a JSON object of named keys ({"default":"sb_secret_…"}). */
export function pickKey(jsonDict, legacy) {
  if (jsonDict) {
    try {
      const d = JSON.parse(jsonDict);
      if (d && typeof d === 'object') {
        if (typeof d.default === 'string' && d.default) return d.default;
        const first = Object.values(d).find(v => typeof v === 'string' && v);
        if (first) return first;
      }
    } catch (e) { /* fall through to the legacy key */ }
  }
  return legacy || '';
}

/**
 * @typedef {Object} HandlerOptions
 * @property {Record<string, string | undefined> | ((name: string) => string | undefined)} [env]  where to read SUPABASE_URL / SUPABASE_SECRET_KEYS
 * @property {(input: string, init?: RequestInit) => Promise<Response>} [fetchImpl]
 * @property {{ error: (...a: unknown[]) => void, warn: (...a: unknown[]) => void }} [log]
 */
/** @param {HandlerOptions} [options] @returns {(req: Request) => Promise<Response>} */
export function makeHandler({ env, fetchImpl = globalThis.fetch, log = console } = {}) {
  const get = typeof env === 'function' ? env : (k) => (env ? env[k] : undefined);
  const base = String(get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const secret = pickKey(get('SUPABASE_SECRET_KEYS'), get('SUPABASE_SERVICE_ROLE_KEY'));

  const json = (status, body, extra = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
  // Server-side calls: the secret key goes on the apikey header only (new keys are not JWTs).
  const admin = (path, init = {}) =>
    fetchImpl(base + path, { ...init, headers: { apikey: secret, 'Content-Type': 'application/json', ...(init.headers || {}) } });

  /**
   * One attempt of a player, in the database (public.submit_score). → { status, id, rank, replay_kept },
   * status: 'stored' | 'duplicate' | 'slow_down' | 'refused'. Throws when there is no such answer;
   * err.badRow: the database refuses this row and would do so again.
   */
  const attempt = async (userId, args) => {
    const r = await admin('/rest/v1/rpc/submit_score', {
      method: 'POST',
      body: JSON.stringify({ p_user_id: userId, p_per_minute: LIMITS.perMinute, p_keep_replay_top: LIMITS.keepReplayTop, ...args })
    });
    const text = await r.text();
    let out = null;
    try { out = JSON.parse(text); } catch (e) { /* not JSON: no answer */ }
    if (r.ok && out && typeof out.status === 'string') return out;
    const err = new Error(`submit_score answered ${r.status} ${text.slice(0, 300)}${r.status === 404 ? ' — run docs/leaderboard.sql first' : ''}`);
    err.badRow = /^2[23]/.test((out && out.code) || '');       // SQLSTATE class 22 (bad data) or 23 (a rule of the table)
    throw err;
  };

  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
    if (!base || !secret) {
      log.error('submit-score: SUPABASE_URL or a secret key is missing from the environment');
      return json(500, { error: 'server not configured' });
    }

    // 1. who is calling?
    const authz = req.headers.get('authorization') || '';
    const m = /^Bearer\s+(\S+)$/i.exec(authz);
    const token = m ? m[1] : '';
    if (!token || token.startsWith('sb_')) return json(401, { error: 'sign in first', reason: 'a player session is required' });
    let user = null;
    try {
      const r = await admin('/auth/v1/user', { headers: { Authorization: 'Bearer ' + token } });
      if (r.status === 401 || r.status === 403) return json(401, { error: 'sign in first', reason: 'session not valid' });
      if (!r.ok) throw new Error('auth answered ' + r.status);
      user = await r.json();
    } catch (e) {
      log.error('submit-score: auth lookup failed', String(e && e.message || e));
      return json(502, { error: 'auth unavailable' });
    }
    if (!user || typeof user.id !== 'string') return json(401, { error: 'sign in first', reason: 'session not valid' });

    const slowDown = () => json(429, { error: 'slow down', reason: `at most ${LIMITS.perMinute} runs a minute` }, { 'Retry-After': '60' });
    // Every refusal from here on is an attempt too: nobody can try out forged runs without end. That is
    // why the one too many gets 429 and not the reason, which would tell a forger what to change next.
    const refuse = async (status, answer) => {
      try {
        if ((await attempt(user.id, { p_refused: true })).status === 'slow_down') return slowDown();
      } catch (e) { log.error('submit-score: a refused attempt was not counted:', String(e && e.message || e)); }
      return json(status, answer);
    };

    // 2. the body
    const text = await req.text();
    if (text.length > LIMITS.maxBodyBytes) return refuse(413, { error: 'too large', reason: 'the replay is too large' });
    let body;
    try { body = JSON.parse(text); } catch (e) { return refuse(400, { error: 'bad request', reason: 'the body is not JSON' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return refuse(400, { error: 'bad request', reason: 'the body must be a JSON object' });
    const board = typeof body.board === 'string' ? body.board : 'endless';
    if (!ONLINE_BOARDS.has(board)) return refuse(422, { error: 'rejected', code: 'board', reason: 'this board is not online' });

    // 3. the score check — the same rules file the game runs
    const run = { board, rules: body.rules, score: body.score, enemies: body.enemies, replay: body.replay };
    const verdict = checkRun(run);
    if (!verdict.ok) {
      log.warn('submit-score: rejected', JSON.stringify({ user: user.id, code: verdict.code, reason: verdict.reason }));
      return refuse(422, { error: 'rejected', code: verdict.code, reason: verdict.reason });
    }

    // Anybody can read a stored replay. So nothing goes in but what the check has looked at: a sender could add any text.
    const { v, durationMs, finalScore, events, fx } = run.replay;
    const replay = { v, board, rules: run.rules, durationMs, finalScore, events, fx };

    // 4. the limit, the rank and the insert: one call, so that nothing can come in between
    try {
      const out = await attempt(user.id, {
        p_run_id: typeof body.run_id === 'string' && RUN_ID.test(body.run_id) ? body.run_id : null,
        p_board: board, p_display_name: sanitizeName(body.display_name) || 'PLAYER',
        p_score: run.score, p_enemies: run.enemies, p_rules: run.rules, p_replay: replay
      });
      if (out.status === 'slow_down') return slowDown();
      const duplicate = out.status === 'duplicate';
      return json(duplicate ? 200 : 201, { ok: true, id: out.id, rank: out.rank, replayKept: out.replay_kept, duplicate, stats: verdict.stats });
    } catch (e) {
      log.error('submit-score: not stored:', String(e && e.message || e));
      if (e && e.badRow) return refuse(422, { error: 'rejected', code: 'database', reason: 'the database refused the row' });
      return json(502, { error: 'database unavailable' });
    }
  };
}
