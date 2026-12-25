/**
 * submit-score handler, every answer it can give — in Node, with a fake Auth + PostgREST.
 * Also checks that the function's ScoreRules.js is byte-identical to the game's ScoreRules.js.
 *   node tests/function_handler.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const { makeHandler, pickKey, LIMITS, CORS } = await import('../supabase/functions/submit-score/handler.js');
const LB = await import('../LeaderboardService.js');
const SIM = await import('./sim_run.mjs');
const { fakeScoreDb } = await import('./submit_score_fake.mjs');

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

const URL0 = 'https://p.supabase.co', SECRET = 'sb_secret_S', TOKEN = 'eyJhbGciOi.J9.user', UID = '33333333-3333-3333-3333-333333333333';
const TOKEN2 = 'eyJhbGciOi.J9.other', UID2 = '44444444-4444-4444-4444-444444444444';
/** dbAnswer(args): [status, body] in place of what the database would say; clock.ms moves its time on. */
function backend({ authStatus = 200, authThrows = false, dbAnswer = () => null, rows = [] } = {}) {
  const seen = [], clock = { ms: 0 }, db = fakeScoreDb({ rows, now: () => Date.now() + clock.ms });
  const fetchImpl = async (u, init = {}) => {
    const url = new URL(u); const method = (init.method || 'GET').toUpperCase();
    const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
    const sent = init.body ? JSON.parse(init.body) : null;
    seen.push({ method, path: url.pathname, search: url.search, headers, body: sent });
    await new Promise(r => setTimeout(r, 1));                                 // every call takes a moment: others can come in between
    if (url.pathname === '/auth/v1/user') {
      if (authThrows) throw new TypeError('fetch failed');
      return new Response(JSON.stringify(authStatus === 200 ? { id: headers.authorization === 'Bearer ' + TOKEN2 ? UID2 : UID } : { msg: 'bad jwt' }), { status: authStatus });
    }
    if (url.pathname === '/rest/v1/rpc/submit_score' && method === 'POST') {
      const [status, answer] = dbAnswer(sent) || db.rpc(sent);
      return new Response(JSON.stringify(answer), { status });
    }
    return new Response('{}', { status: 404 });
  };
  return { fetchImpl, seen, rows: db.rows, refusals: db.refusals, clock };
}
const env = { SUPABASE_URL: URL0, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }) };
const silent = { error() {}, warn() {} };
const honest = SIM.simulateRun(LB, { seed: 5150, seconds: 120 }).run;
const body = (over = {}) => JSON.stringify({ board: 'endless', display_name: 'Max', score: honest.score, enemies: honest.enemies, rules: honest.rules, replay: honest.replay, ...over });
const session = (token) => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' });
const req = (over = {}) => new Request(URL0 + '/functions/v1/submit-score', { method: over.method || 'POST', headers: over.headers || session(TOKEN), body: over.method === 'OPTIONS' || over.method === 'GET' ? undefined : (over.body ?? body()) });
const call = async (r, be = backend(), e = env, log = silent) => { const h = makeHandler({ env: e, fetchImpl: be.fetchImpl, log }); const res = await h(r); let j = null; try { j = await res.clone().json(); } catch (x) {} return { res, j, be }; };
/** One run after the other, or all at the same instant. → the HTTP statuses, in order */
const send = async (be, runs) => { const out = []; for (const o of runs) out.push((await call(req(o), be)).res.status); return out; };
const sendAtOnce = async (be, runs) => (await Promise.all(runs.map(o => call(req(o), be)))).map(r => r.res.status);
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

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
const stored = (n, over) => times(n, i => ({ id: i + 1, user_id: UID, run_id: null, board: 'endless', score: 1, replay: null, created_at: new Date().toISOString(), ...over }));
r = await call(req(), backend({ rows: stored(5) }));
ok('5 runs already this minute → 429 with Retry-After', r.res.status === 429 && r.res.headers.get('retry-after') === '60' && r.be.rows.length === 5);
r = await call(req({ body: body({ score: honest.score + 400 }) }));
ok('a forged score → 422 with the reason, nothing inserted', r.res.status === 422 && r.j.code === 'score' && r.be.rows.length === 0);
r = await call(req({ body: body({ display_name: '<script>' }) }));
ok('an honest run → 201 with id and world rank', r.res.status === 201 && r.j.ok === true && r.j.id === 1 && r.j.rank === 1 && r.j.replayKept === true && r.j.duplicate === false && r.res.headers.get('access-control-allow-origin') === '*', JSON.stringify(r.j));
const db = r.be.seen.filter(c => c.path.startsWith('/rest/'));
ok('…stored as the looked-up player, name re-sanitized on the server, secret key on apikey only', r.be.rows.length === 1 && r.be.rows[0].user_id === UID && r.be.rows[0].display_name === 'script' && r.be.rows[0].score === honest.score && db.every(c => c.headers.apikey === SECRET && !c.headers.authorization));
ok('…limit, rank and insert are one call to the database, which gets the limits from LIMITS', db.length === 1 && db[0].body.p_per_minute === LIMITS.perMinute && db[0].body.p_keep_replay_top === LIMITS.keepReplayTop);
r = await call(req(), backend({ rows: stored(150, { user_id: UID2, score: honest.score + 1 }) }));
ok('a run placing #151 is stored without its replay (top-100 keep)', r.res.status === 201 && r.j.rank === 151 && r.j.replayKept === false && r.be.rows[150].replay === null);
r = await call(req(), backend({ dbAnswer: (a) => (a.p_refused ? null : [400, { code: '23514', message: 'violates check constraint' }]) }));
ok('the database refuses the row (a rule of the table) → 422 (final, not retried), and it counts as refused', r.res.status === 422 && r.j.code === 'database' && r.be.refusals.length === 1);
r = await call(req(), backend({ dbAnswer: () => [503, { code: '53300' }] }));
ok('the database is down (5xx) → 502 (retried later)', r.res.status === 502);
const logged = []; const log = { warn() {}, error: (...a) => logged.push(a.join(' ')) };
r = await call(req(), backend({ dbAnswer: () => [404, { code: 'PGRST202' }] }), env, log);
ok('docs/leaderboard.sql has not been run yet → 502, so the game keeps the run; the log says what to do', r.res.status === 502 && /run docs\/leaderboard\.sql first/.test(logged.join()), logged.join());
r = await call(req(), backend({ dbAnswer: () => [403, { code: '42501' }] }));
ok('the secret key may not call the function (a setup mistake) → 502, not a verdict on the run', r.res.status === 502);
ok('CORS lists the headers supabase-js sends', ['authorization', 'x-client-info', 'apikey', 'content-type'].every(h => CORS['Access-Control-Allow-Headers'].includes(h)));

console.log('── v2.4.1: the limit holds, and no run is stored twice ──');
const ids = (n) => times(n, i => ({ body: body({ run_id: 'run-000' + i }) }));
const count = (statuses, s) => statuses.filter(x => x === s).length;
let be = backend(), got = await sendAtOnce(be, ids(8));
ok('8 runs at the same instant → 5 are stored, 3 get 429', count(got, 201) === 5 && count(got, 429) === 3 && be.rows.length === 5, got.join());
got = await send(be, [{ body: body({ run_id: 'run-next' }), headers: session(TOKEN2) }]);
ok('…another player is not held up by it', got[0] === 201 && be.rows.length === 6, got.join());
be.clock.ms = 45000; got = await send(be, ids(8).slice(-1)); be.clock.ms = 61000; got.push(...await send(be, [{ body: body({ run_id: 'run-late' }) }]));
ok('…a minute later there is room again; the ones that got 429 did not push it back', got.join() === '429,201', got.join());

be = backend(); const same = { body: body({ run_id: 'mfx3k2a1-7d' }) };
const one = await call(req(same), be), two = await call(req(same), be);
ok('the same run again (its answer got lost) → 200 with the same id and rank, one row', one.res.status === 201 && two.res.status === 200 && two.j.ok && two.j.duplicate === true && two.j.id === one.j.id && two.j.rank === one.j.rank && two.j.replayKept === true && be.rows.length === 1, JSON.stringify([one.j, two.j]));
be = backend(); got = await sendAtOnce(be, [same, same, same]);
ok('…also when all of them arrive at the same instant', count(got, 201) === 1 && count(got, 200) === 2 && be.rows.length === 1, got.join());
await send(be, ids(4)); got = await send(be, [same, { body: body({ run_id: 'run-more' }) }]);
ok('…also at the limit: a run that is stored already is never one too many', got.join() === '200,429' && be.rows.length === 5, got.join());
got = await send(be, [{ ...same, headers: session(TOKEN2) }]);
ok('the id counts per player: nobody can take another player\'s place with it', got[0] === 201 && be.rows.filter(x => x.run_id === 'mfx3k2a1-7d').length === 2, got.join());
be = backend(); got = await send(be, [{}, {}]);
ok('games before v2.4.1 send no id: they get in as before', got.join() === '201,201' && be.rows.length === 2 && be.rows.every(x => x.run_id === null), got.join());
be = backend(); got = await send(be, ['short', 'x'.repeat(65), 'has space', 12345678, ['abcdefgh']].map(run_id => ({ body: body({ run_id }) })));
ok('something that is no id is not taken for one, and the run gets in all the same', got.every(s => s === 201) && be.rows.length === 5 && be.rows.every(x => x.run_id === null), got.join() + JSON.stringify(be.rows.map(x => x.run_id)));

be = backend(); got = await send(be, [{ body: body({ replay: { ...honest.replay, note: 'any text ', more: { deep: ['any text'] } } }) }]);
ok('something added to a replay is not stored with it (anybody can read a replay); the run itself is, whole', got[0] === 201 && isDeepStrictEqual(be.rows[0].replay, honest.replay), got.join() + ' ' + Object.keys(be.rows[0]?.replay || {}));

const forged = { body: body({ score: honest.score + 400 }) };
be = backend(); got = await send(be, [{ body: 'x'.repeat(LIMITS.maxBodyBytes + 1) }, { body: '{nope' }, { body: '[1,2]' }, { body: body({ board: 'chart:demo' }) }, forged, forged, {}]);
ok('refused attempts count too: after 413, 400, 400, 422 and 422 even an honest run gets 429', got.join() === '413,400,400,422,422,429,429' && be.rows.length === 0 && be.refusals.length === 5, got.join());
be.clock.ms = 61000; got = await send(be, [{}]);
ok('…for a minute', got[0] === 201 && be.rows.length === 1, got.join());
be = backend(); got = await sendAtOnce(be, times(8, () => forged));
ok('8 forged runs at the same instant → 5 answers with the reason, 3 times 429', count(got, 422) === 5 && count(got, 429) === 3 && be.refusals.length === 5, got.join());
be = backend({ authStatus: 401 }); await send(be, [{}, {}]);
ok('without a valid session nothing is counted: nobody can use up another player\'s limit', be.refusals.length === 0 && !be.seen.some(c => c.path.startsWith('/rest/')));
r = await call(req(forged), backend({ dbAnswer: () => [503, { code: '53300' }] }));
ok('a refused attempt that could not be counted keeps its verdict', r.res.status === 422 && r.j.code === 'score');

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
