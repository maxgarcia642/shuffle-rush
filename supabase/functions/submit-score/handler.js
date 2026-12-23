/**
 * submit-score — Shuffle Rush's server-side score check (Supabase Edge Function, Deno).
 *
 * Since v2.3 the browser can only READ public.scores. This function is the only way in:
 *   1. the caller must be a signed-in player: the platform checks the session JWT first
 *      (verify_jwt = true), then we ask Supabase Auth who it is (a deleted user can't post);
 *   2. at most 5 runs per player per minute;
 *   3. ScoreRules.checkRun re-adds the run from its replay — ScoreRules.js in this folder is a
 *      byte-identical copy of game/ScoreRules.js (tests/function_handler.test.mjs compares them);
 *   4. the row is inserted with the project's secret key, read from the function's own
 *      environment (SUPABASE_SECRET_KEYS) — it never reaches a browser. Replays are kept only
 *      for runs placing in the top 100 (ghosts race the top; the free database stays small).
 *
 * No Deno APIs in this file: index.ts passes the environment in, and the tests run it in Node
 * with a fake fetch.
 *
 * Answers (JSON, CORS-enabled): 201 { ok, id, rank, replayKept } · 204 (preflight) ·
 * 400 bad body · 401 no/invalid session · 405 · 413 too large · 422 { code, reason } rejected ·
 * 429 too many runs · 500 not configured · 502 Auth/database unreachable.
 * The game treats 400/413/422 as final (the run stays on the device) and retries the rest.
 */
import { checkRun, sanitizeName, ONLINE_BOARDS } from './ScoreRules.js';

export const LIMITS = Object.freeze({ maxBodyBytes: 600000, perMinute: 5, keepReplayTop: 100 });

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
 * @property {() => number} [now]
 * @property {{ error: (...a: unknown[]) => void, warn: (...a: unknown[]) => void }} [log]
 */
/** @param {HandlerOptions} [options] @returns {(req: Request) => Promise<Response>} */
export function makeHandler({ env, fetchImpl = globalThis.fetch, now = () => Date.now(), log = console } = {}) {
  const get = typeof env === 'function' ? env : (k) => (env ? env[k] : undefined);
  const base = String(get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const secret = pickKey(get('SUPABASE_SECRET_KEYS'), get('SUPABASE_SERVICE_ROLE_KEY'));

  const json = (status, body, extra = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
  // Server-side calls: the secret key goes on the apikey header only (new keys are not JWTs).
  const admin = (path, init = {}) =>
    fetchImpl(base + path, { ...init, headers: { apikey: secret, 'Content-Type': 'application/json', ...(init.headers || {}) } });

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

    // 2. the body
    const text = await req.text();
    if (text.length > LIMITS.maxBodyBytes) return json(413, { error: 'too large', reason: 'the replay is too large' });
    let body;
    try { body = JSON.parse(text); } catch (e) { return json(400, { error: 'bad request', reason: 'the body is not JSON' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'bad request', reason: 'the body must be a JSON object' });
    const board = typeof body.board === 'string' ? body.board : 'endless';
    if (!ONLINE_BOARDS.has(board)) return json(422, { error: 'rejected', code: 'board', reason: 'this board is not online' });

    // 3. at most N runs a minute per player
    const since = new Date(now() - 60000).toISOString();
    try {
      const r = await admin(`/rest/v1/scores?select=id&user_id=eq.${encodeURIComponent(user.id)}&created_at=gte.${encodeURIComponent(since)}&limit=${LIMITS.perMinute}`);
      if (!r.ok) throw new Error('rate query answered ' + r.status);
      const rows = await r.json();
      if (Array.isArray(rows) && rows.length >= LIMITS.perMinute) {
        return json(429, { error: 'slow down', reason: `at most ${LIMITS.perMinute} runs a minute` }, { 'Retry-After': '60' });
      }
    } catch (e) {
      log.error('submit-score: rate check failed', String(e && e.message || e));
      return json(502, { error: 'database unavailable' });
    }

    // 4. the score check — the same rules file the game runs
    const run = { board, rules: body.rules, score: body.score, enemies: body.enemies, replay: body.replay };
    const verdict = checkRun(run);
    if (!verdict.ok) {
      log.warn('submit-score: rejected', JSON.stringify({ user: user.id, code: verdict.code, reason: verdict.reason }));
      return json(422, { error: 'rejected', code: verdict.code, reason: verdict.reason });
    }

    // 5. where would it place? (keeps the replay only for the top 100)
    let rank = null;
    try {
      const r = await admin(`/rest/v1/scores?select=id&board=eq.${encodeURIComponent(board)}&score=gt.${run.score}&limit=1`, { headers: { Prefer: 'count=exact' } });
      if (r.ok) {
        const total = parseInt(String(r.headers.get('content-range') || '').split('/')[1], 10);
        if (Number.isFinite(total)) rank = total + 1;
      }
    } catch (e) { /* the rank is a nicety; the insert still counts */ }
    const replayKept = rank === null || rank <= LIMITS.keepReplayTop;

    // 6. insert with the secret key
    const row = {
      user_id: user.id, board, display_name: sanitizeName(body.display_name) || 'PLAYER',
      score: run.score, enemies: run.enemies, rules: run.rules, replay: replayKept ? run.replay : null
    };
    try {
      const r = await admin('/rest/v1/scores', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      if (!r.ok) {
        const detail = (await r.text().catch(() => '')).slice(0, 300);
        log.error('submit-score: insert failed', r.status, detail);
        if (r.status >= 400 && r.status < 500) return json(422, { error: 'rejected', code: 'database', reason: 'the database refused the row' });
        return json(502, { error: 'database unavailable' });
      }
      const out = await r.json().catch(() => null);
      const id = Array.isArray(out) && out[0] ? out[0].id : null;
      return json(201, { ok: true, id, rank, replayKept, stats: verdict.stats });
    } catch (e) {
      log.error('submit-score: insert failed', String(e && e.message || e));
      return json(502, { error: 'database unavailable' });
    }
  };
}
