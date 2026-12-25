/**
 * Drives LeaderboardService's online mode through the REAL supabase-js client (the exact version
 * the game pins) against a fake Supabase gateway that runs the REAL submit-score handler
 * (supabase/functions/submit-score/handler.js) with a fake Auth + PostgREST behind it.
 * Checks both sides of the v2.3 contract: the browser signs in anonymously once, reads scores
 * directly, and writes ONLY through the function with its session token; the function looks the
 * player up, re-checks the replay and stores it with the secret key (submit_score: the limit, and
 * no run twice) — a key that never appears in a browser request. Offline fallback, the retry queue
 * and a lost answer are checked too.
 * This proves our code and the HTTP contract, not Supabase's servers.
 *   node supabase_adapter.test.mjs   (needs @supabase/supabase-js in runtime-test/node_modules
 *                                     — npm install there installs it)
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'runtime-test', 'package.json'));
const sbPath = require.resolve('@supabase/supabase-js');
const sbVersion = require('@supabase/supabase-js/package.json').version;
const LB = await import('../LeaderboardService.js');
const { makeHandler, RUN_ID } = await import('../supabase/functions/submit-score/handler.js');
const SIM = await import('./sim_run.mjs');
const { fakeScoreDb } = await import('./submit_score_fake.mjs');

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

const URL0 = 'https://testproj.supabase.co', KEY = 'sb_publishable_TESTKEY123', SECRET = 'sb_secret_SERVERONLY456';
const UID = '11111111-1111-1111-1111-111111111111';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ACCESS = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: UID, role: 'authenticated', is_anonymous: true, exp: Math.floor(Date.now() / 1000) + 3600, aud: 'authenticated' })}.sig`;
const calls = [];
let offline = false, loseAnswer = false, clock = Date.now();
const db = fakeScoreDb({ now: () => clock }), rows = db.rows;
const jsonRes = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const handler = makeHandler({
  env: { SUPABASE_URL: URL0, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: KEY }) },
  fetchImpl: (u, i) => fakeFetch(u, i, 'function'), log: { error() {}, warn() {} }
});

async function fakeFetch(input, init = {}, from = 'browser') {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = (init.method || 'GET').toUpperCase();
  const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
  const rawBody = typeof init.body === 'string' ? init.body : null;
  calls.push({ from, method, path: url.pathname, search: url.search, headers, body: rawBody ? JSON.parse(rawBody) : null });
  if (offline) throw new TypeError('fetch failed');
  // v2.3: a project whose owner hasn't switched on anonymous sign-ins
  if (url.hostname === 'anonoff.supabase.co') {
    if (url.pathname === '/auth/v1/settings') return jsonRes(200, { external: { anonymous_users: false, email: true } });
    if (url.pathname === '/auth/v1/signup') return jsonRes(422, { code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' });
    return jsonRes(404, {});
  }
  // Auth
  if (url.pathname === '/auth/v1/settings') return jsonRes(200, { external: { anonymous_users: true, email: true } });
  if (url.pathname === '/auth/v1/signup' && method === 'POST') {
    return jsonRes(200, { access_token: ACCESS, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh-1',
      user: { id: UID, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
  }
  if (url.pathname === '/auth/v1/user' && method === 'GET') {
    return headers.authorization === 'Bearer ' + ACCESS ? jsonRes(200, { id: UID, role: 'authenticated', is_anonymous: true }) : jsonRes(401, { msg: 'invalid JWT' });
  }
  // Edge Function gateway: verify_jwt = true → a valid user JWT is required before the code runs
  if (url.pathname === '/functions/v1/submit-score') {
    if (method !== 'OPTIONS' && headers.authorization !== 'Bearer ' + ACCESS) return jsonRes(401, { msg: 'Invalid JWT' });
    const answer = await handler(new Request(url, { method, headers: init.headers, body: rawBody }));
    if (loseAnswer) { loseAnswer = false; throw new TypeError('fetch failed'); }      // the function has done its work, but nobody hears of it
    return answer;
  }
  // PostgREST
  if (url.pathname === '/rest/v1/rpc/submit_score' && method === 'POST') {
    if (from !== 'function' || headers.apikey !== SECRET) return jsonRes(403, { code: '42501', message: 'permission denied for function submit_score' });
    const [status, answer] = db.rpc(JSON.parse(rawBody));
    return jsonRes(status, answer);
  }
  if (url.pathname === '/rest/v1/scores' && method === 'GET') {
    const q = url.searchParams;
    let out = rows.filter(r => !q.get('board') || 'eq.' + r.board === q.get('board')).sort((a, b) => b.score - a.score);
    const off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || out.length);
    out = out.slice(off, off + lim);
    const cols = (q.get('select') || '*').split(',');
    if (cols.includes('user_id')) return jsonRes(401, { message: 'permission denied for table scores' });
    return jsonRes(200, out.map(r => cols[0] === '*' ? r : Object.fromEntries(cols.map(c => [c, r[c]]))));
  }
  return jsonRes(404, { message: 'not found' });
}
globalThis.fetch = (u, i) => fakeFetch(u, i, 'browser');

const memory = new Map();
const kv = { async getKV(k, f = null) { return memory.has(k) ? JSON.parse(JSON.stringify(memory.get(k))) : f; }, async setKV(k, v) { memory.set(k, JSON.parse(JSON.stringify(v))); return true; } };
const importer = () => import(pathToFileURL(sbPath).href);
const quiet = async (fn) => { const o = [console.log, console.warn]; console.log = console.warn = () => {}; try { return await fn(); } finally { [console.log, console.warn] = o; } };
const svc = new LB.LeaderboardService();
const statuses = []; svc.onStatus(s => statuses.push(s));
await quiet(async () => { svc.init({ kv, config: { url: URL0, publishableKey: KEY }, importer, timeoutMs: 3000 }); await svc.remote.ready(); await new Promise(r => setTimeout(r, 50)); });
console.log(`supabase-js ${sbVersion} (real client) → fake gateway → real submit-score handler`);
const signups = calls.filter(c => c.path === '/auth/v1/signup');
ok('connects: one anonymous sign-up, status → online', signups.length === 1 && svc.status === 'online' && statuses.includes('connecting') && statuses.includes('online'), JSON.stringify(statuses));
ok('sign-up carries the publishable key in the apikey header', signups[0].headers.apikey === KEY, JSON.stringify(signups[0].headers));
console.log('    (sign-up Authorization header: ' + (signups[0].headers.authorization ? signups[0].headers.authorization.slice(0, 28) + '…' : 'none') + ')');

const run = (seed, seconds = 60) => SIM.simulateRun(LB, { seed, seconds }).run;
const entry = (name, r) => ({ name, score: r.score, enemies: r.enemies, replay: r.replay });
const maxRun = run(11, 90);
const res = await quiet(() => svc.submitScore(entry(' <b>Max</b> ', maxRun)));
const fn = calls.filter(c => c.path === '/functions/v1/submit-score' && c.method === 'POST').pop();
const ins = calls.filter(c => c.path === '/rest/v1/rpc/submit_score').pop();
ok('submit → local rank 1, sent through the function, world rank 1', res.rank === 1 && res.remote === 'sent' && res.remoteRank === 1, JSON.stringify(res));
ok('the browser calls submit-score with apikey = publishable key and its session token', fn && fn.from === 'browser' && fn.headers.apikey === KEY && fn.headers.authorization === 'Bearer ' + ACCESS);
ok('…and sends no user_id: the function decides who the player is', fn && !('user_id' in fn.body) && fn.body.display_name === 'bMaxb' && fn.body.score === maxRun.score && fn.body.replay.events.length === maxRun.replay.events.length);
ok('the function looked the player up with Auth (session token, secret key on apikey)', calls.some(c => c.from === 'function' && c.path === '/auth/v1/user' && c.headers.authorization === 'Bearer ' + ACCESS && c.headers.apikey === SECRET));
ok('the function stored it with the secret key on apikey only (no Bearer key) and the right user_id', ins && ins.from === 'function' && ins.headers.apikey === SECRET && !ins.headers.authorization && rows.length === 1 && rows[0].user_id === UID && rows[0].score === maxRun.score && rows[0].replay);
ok('v2.4.1: the run has its id already at the first try, the same on this device and on the board', RUN_ID.test(fn.body.run_id) && rows[0].run_id === fn.body.run_id && memory.get('scores:endless')[0].id === fn.body.run_id, String(fn.body.run_id));
ok('the secret key never appears in any browser request', calls.filter(c => c.from === 'browser').every(c => !JSON.stringify(c.headers).includes('sb_secret_') && !JSON.stringify(c.body || '').includes('sb_secret_')));

const others = [['Ann', run(21)], ['Bo', run(22)], ['Cy', run(23)]];
for (const [n, r] of others) await quiet(() => svc.submitScore(entry(n, r)));
const all = [['bMaxb', maxRun.score], ...others.map(([n, r]) => [n, r.score])].sort((a, b) => b[1] - a[1]);
const top = await svc.top10('endless', { source: 'remote' });
const sel = calls.filter(c => c.from === 'browser' && c.path === '/rest/v1/scores' && c.method === 'GET')[0];
ok('top-10 query: select columns (no user_id), board=eq.endless, order=score.desc, limit=10', sel && /select=id%2Cdisplay_name%2Cscore%2Cenemies%2Ccreated_at|select=id,display_name,score,enemies,created_at/.test(sel.search) && sel.search.includes('board=eq.endless') && sel.search.includes('order=score.desc') && sel.search.includes('limit=10'), sel && sel.search);
ok('world top 10 comes back best first', top.length === 4 && top.map(t => t.name).join() === all.map(a => a[0]).join(), JSON.stringify(top.map(t => [t.name, t.score])));
const gh = await svc.ghost('endless', 1, { source: 'remote', rules: maxRun.rules });
ok('world ghost #1 → GhostPlayer of the best run', gh && gh.name === all[0][0] && gh.finalScore === all[0][1]);

// server-side rejection, bypassing the browser's own pre-check (as a tampered client would)
let err = null;
try { await svc.remote.submit({ ...entry('Cheat', maxRun), score: maxRun.score + 50000, board: 'endless' }); } catch (e) { err = e; }
ok('a tampered score sent straight to the function → 422, final (not queued), reason given', err && err.status === 422 && err.permanent === true && /score/.test(err.message), err && err.message);
ok('…and nothing was inserted', rows.length === 4);

// rate limit: 5 attempts a minute per player, and the tampered one was the fifth
const r6 = await quiet(() => svc.submitScore(entry('Max', run(31))));
ok('after 4 runs and a refused one the next in the same minute gets 429 and is queued, not lost', r6.remote === 'queued' && (await svc.pendingCount()) === 1 && rows.length === 4, JSON.stringify(r6));
await quiet(() => svc.flushPending());
ok('still inside the minute → stays queued', (await svc.pendingCount()) === 1);
clock += 61000;
const flushed = await quiet(() => svc.flushPending());
ok('a minute later the queued run goes through', flushed === 1 && (await svc.pendingCount()) === 0 && rows.length === 5);
clock += 61000;
const six = []; for (let i = 0; i < 6; i++) six.push((await quiet(() => svc.submitScore(entry('Six', run(32 + i, 30))))).remote);
ok('6 good runs in a minute: 5 are accepted, the 6th waits', six.join() === 'sent,sent,sent,sent,sent,queued' && rows.length === 10, six.join());
clock += 61000; await quiet(() => svc.flushPending());
ok('only one sign-up for the whole session (session reused)', calls.filter(c => c.path === '/auth/v1/signup').length === 1);

offline = true;
const resOff = await quiet(() => svc.submitScore(entry('Late', run(41))));
ok('network down → score kept locally and queued; status offline', resOff.remote === 'queued' && svc.status === 'offline' && (await svc.pendingCount()) === 1, JSON.stringify(resOff));
const top2 = await svc.top10('endless', { source: 'remote' });
ok('world board offline → empty list, no throw', Array.isArray(top2) && top2.length === 0);
offline = false; clock += 61000;
const sent = await quiet(() => svc.flushPending());
ok('back online → queued score is sent', sent === 1 && (await svc.pendingCount()) === 0 && rows.some(r => r.display_name === 'Late'));

// v2.4.1: a run is stored, but its answer gets lost. To the game that looks like a run that never arrived.
const called = (name) => rows.filter(r => r.display_name === name), sentIds = (name) => calls.filter(c => c.from === 'browser' && c.path === '/functions/v1/submit-score' && c.body.display_name === name).map(c => c.body.run_id);
loseAnswer = true;
const lost = await quiet(() => svc.submitScore(entry('Lost', run(71))));
ok('the answer to a stored run gets lost → the game keeps the run and tries again later', lost.remote === 'queued' && called('Lost').length === 1 && (await svc.pendingCount()) === 1, JSON.stringify(lost));
const second = await quiet(() => svc.flushPending());
ok('…and then sends it with the same id: it counts as sent, and the board still has it once', second === 1 && (await svc.pendingCount()) === 0 && called('Lost').length === 1 && sentIds('Lost').length === 2 && new Set(sentIds('Lost')).size === 1, JSON.stringify({ second, rows: called('Lost').length, ids: sentIds('Lost') }));
// two tabs share the list of waiting runs; both send it when the connection is back
const tab = new LB.LeaderboardService();
await quiet(async () => { tab.init({ kv, config: { url: URL0, publishableKey: KEY }, importer, timeoutMs: 3000 }); await tab.remote.ready(); await new Promise(r => setTimeout(r, 50)); });
offline = true; await quiet(() => svc.submitScore(entry('Tabs', run(81)))); offline = false; clock += 61000;
await quiet(() => Promise.all([svc.flushPending(), tab.flushPending()]));
ok('two open tabs send the same waiting run at the same moment → the board has it once', sentIds('Tabs').length === 3 && called('Tabs').length === 1 && (await svc.pendingCount()) === 0, JSON.stringify({ sent: sentIds('Tabs'), rows: called('Tabs').length }));
// what v2.3 left waiting has no id yet, and here both tabs have read the list before either of them writes one into it
await kv.setKV('scores:pending', [svc._normalize(entry('Left', run(82)))]); clock += 61000;
tab.kv = { ...kv, setKV: async (k, v) => { await new Promise(r => setTimeout(r, 50)); return kv.setKV(k, v); } };
await quiet(() => Promise.all([svc.flushPending(), tab.flushPending()]));
ok('…also a run that v2.3 left there without an id', sentIds('Left').length === 2 && called('Left').length === 1 && RUN_ID.test(called('Left')[0].run_id) && (await svc.pendingCount()) === 0, JSON.stringify({ sent: sentIds('Left'), rows: called('Left').length }));

const off = new LB.LeaderboardService();
const callsBefore = calls.length;
await quiet(async () => { off.init({ kv, config: { url: 'https://anonoff.supabase.co', publishableKey: KEY }, importer, timeoutMs: 2000 }); await new Promise(r => setTimeout(r, 150)); });
const offCalls = calls.slice(callsBefore).filter(c => c.path.startsWith('/auth/'));
const offRun = await quiet(() => off.submitScore(entry('Early', run(61, 30))));
ok('set up but anonymous sign-ins off: settings checked, NO sign-in attempted, status "disabled"', off.status === 'disabled' && offCalls.some(c => c.path === '/auth/v1/settings') && !offCalls.some(c => c.path === '/auth/v1/signup'), JSON.stringify(offCalls.map(c => c.path)));
ok('…runs are kept locally and queued for when it is switched on (status stays "disabled")', offRun.remote === 'queued' && off.status === 'disabled');

const bad = new LB.LeaderboardService();
await quiet(async () => { bad.init({ kv, config: { url: 'https://down.supabase.co', publishableKey: KEY }, importer: () => Promise.reject(new Error('CDN unreachable')), timeoutMs: 500 }); await new Promise(r => setTimeout(r, 100)); });
const solo = await quiet(() => bad.submitScore(entry('Solo', run(51, 30))));
ok('client library unreachable → offline status, game keeps working locally', bad.status === 'offline' && solo.remote === 'queued');

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
