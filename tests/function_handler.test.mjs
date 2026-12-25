/**
 * submit-score handler, every answer it can give — in Node, with a fake Auth + PostgREST.
 * Also checks that the function's ScoreRules.js is byte-identical to the game's ScoreRules.js.
 *   node tests/function_handler.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const { makeHandler, pickKey, LIMITS, CORS } = await import('../supabase/functions/submit-score/handler.js');
const LB = await import('../LeaderboardService.js');
const SIM = await import('./sim_run.mjs');

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

const URL0 = 'https://p.supabase.co', SECRET = 'sb_secret_S', TOKEN = 'eyJhbGciOi.J9.user', UID = '33333333-3333-3333-3333-333333333333';
function backend({ authStatus = 200, authThrows = false, insertStatus = 201, rows = [], countAbove = null } = {}) {
  const seen = [];
  const fetchImpl = async (u, init = {}) => {
    const url = new URL(u); const method = (init.method || 'GET').toUpperCase();
    const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
    seen.push({ method, path: url.pathname, search: url.search, headers, body: init.body ? JSON.parse(init.body) : null });
    if (url.pathname === '/auth/v1/user') {
      if (authThrows) throw new TypeError('fetch failed');
      return new Response(JSON.stringify(authStatus === 200 ? { id: UID } : { msg: 'bad jwt' }), { status: authStatus });
    }
    if (url.pathname === '/rest/v1/scores' && method === 'GET') {
      if (url.searchParams.get('user_id')) return new Response(JSON.stringify(rows.filter(r => r.user_id === UID)), { status: 200 });
      const n = countAbove !== null ? countAbove : rows.filter(r => r.score > Number(url.searchParams.get('score').slice(3))).length;
      return new Response('[]', { status: 200, headers: { 'content-range': `*/${n}` } });
    }
    if (url.pathname === '/rest/v1/scores' && method === 'POST') {
      if (insertStatus !== 201) return new Response('{"code":"23514"}', { status: insertStatus });
      const row = { id: 99, ...JSON.parse(init.body) }; rows.push(row);
      return new Response(JSON.stringify([row]), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };
  return { fetchImpl, seen, rows };
}
const env = { SUPABASE_URL: URL0, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }) };
const silent = { error() {}, warn() {} };
const honest = SIM.simulateRun(LB, { seed: 5150, seconds: 120 }).run;
const body = (over = {}) => JSON.stringify({ board: 'endless', display_name: 'Max', score: honest.score, enemies: honest.enemies, rules: honest.rules, replay: honest.replay, ...over });
const req = (over = {}) => new Request(URL0 + '/functions/v1/submit-score', { method: over.method || 'POST', headers: over.headers || { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: over.method === 'OPTIONS' || over.method === 'GET' ? undefined : (over.body ?? body()) });
const call = async (r, be = backend(), e = env) => { const h = makeHandler({ env: e, fetchImpl: be.fetchImpl, log: silent }); const res = await h(r); let j = null; try { j = await res.clone().json(); } catch (x) {} return { res, j, be }; };

const copy = fs.readFileSync(path.join(ROOT, 'supabase/functions/submit-score/ScoreRules.js'));
const orig = fs.readFileSync(path.join(ROOT, 'ScoreRules.js'));
ok('the function\'s ScoreRules.js is byte-identical to the game\'s ScoreRules.js', copy.equals(orig));
ok('pickKey reads the JSON key dictionary, falls back to the legacy key', pickKey('{"default":"sb_secret_A"}') === 'sb_secret_A' && pickKey('{"ci":"sb_secret_B"}') === 'sb_secret_B' && pickKey('not json', 'legacy') === 'legacy' && pickKey(undefined, undefined) === '');

let r = await call(req({ method: 'OPTIONS' }));
ok('OPTIONS (browser preflight) → 204 with CORS headers', r.res.status === 204 && r.res.headers.get('access-control-allow-origin') === '*' && /apikey/.test(r.res.headers.get('access-control-allow-headers')));
r = await call(req({ method: 'GET' }));
ok('GET → 405', r.res.status === 405);
r = await call(req(), backend(), { SUPABASE_URL: URL0 });
ok('no secret key in the environment → 500 "server not configured"', r.res.status === 500);
r = await call(req({ headers: { 'Content-Type': 'application/json' } }));
ok('no session token → 401', r.res.status === 401 && r.be.seen.length === 0);
r = await call(req({ headers: { Authorization: 'Bearer sb_publishable_X' } }));
ok('a publishable key instead of a session → 401 (and Auth is not even asked)', r.res.status === 401 && r.be.seen.length === 0);
r = await call(req(), backend({ authStatus: 401 }));
ok('Auth says the session is invalid → 401', r.res.status === 401);
r = await call(req(), backend({ authThrows: true }));
ok('Auth unreachable → 502 (the game will retry later)', r.res.status === 502);
r = await call(req({ body: 'x'.repeat(LIMITS.maxBodyBytes + 1) }));
ok('a body over 600 KB → 413', r.res.status === 413);
r = await call(req({ body: '{nope' }));
ok('a body that is not JSON → 400', r.res.status === 400);
r = await call(req({ body: '[1,2]' }));
ok('a JSON array → 400', r.res.status === 400);
r = await call(req({ body: body({ board: 'chart:demo' }) }));
ok('a chart board → 422 (chart boards stay local for now)', r.res.status === 422 && r.j.code === 'board');
const busy = backend({ rows: Array.from({ length: 5 }, (_, i) => ({ id: i, user_id: UID, score: 1 })) });
r = await call(req(), busy);
ok('5 runs already this minute → 429 with Retry-After', r.res.status === 429 && r.res.headers.get('retry-after') === '60');
r = await call(req({ body: body({ score: honest.score + 400 }) }));
ok('a forged score → 422 with the reason, nothing inserted', r.res.status === 422 && r.j.code === 'score' && !r.be.seen.some(c => c.method === 'POST'));
r = await call(req({ body: body({ display_name: '<script>' }) }));
ok('an honest run → 201 with id and world rank', r.res.status === 201 && r.j.ok === true && r.j.id === 99 && r.j.rank === 1 && r.j.replayKept === true && r.res.headers.get('access-control-allow-origin') === '*', JSON.stringify(r.j));
const ins = r.be.seen.find(c => c.method === 'POST');
ok('…inserted as the looked-up player, name re-sanitized on the server, secret key on apikey only', ins.body.user_id === UID && ins.body.display_name === 'script' && ins.headers.apikey === SECRET && !ins.headers.authorization && ins.headers.prefer === 'return=representation');
ok('…after the rate check and the rank count (Prefer: count=exact)', r.be.seen.some(c => c.search.includes('user_id=eq.' + UID) && c.search.includes('created_at=gte.')) && r.be.seen.some(c => c.search.includes('score=gt.' + honest.score) && c.headers.prefer === 'count=exact'));
r = await call(req(), backend({ countAbove: 150 }));
ok('a run placing #151 is stored without its replay (top-100 keep)', r.res.status === 201 && r.j.rank === 151 && r.j.replayKept === false && r.be.seen.find(c => c.method === 'POST').body.replay === null);
r = await call(req(), backend({ insertStatus: 400 }));
ok('the database refuses the row (4xx) → 422 (final, not retried)', r.res.status === 422 && r.j.code === 'database');
r = await call(req(), backend({ insertStatus: 503 }));
ok('the database is down (5xx) → 502 (retried later)', r.res.status === 502);
ok('CORS lists the headers supabase-js sends', ['authorization', 'x-client-info', 'apikey', 'content-type'].every(h => CORS['Access-Control-Allow-Headers'].includes(h)));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
