/**
 * Runs the REAL Edge Function entry (supabase/functions/submit-score/index.ts) under Deno,
 * against a fake Supabase backend (Auth + PostgREST) served by this Node script, and talks to
 * it over HTTP the way a browser would. Proves the Deno side: the file type-checks, Deno.serve
 * starts, the environment is read with Deno.env, and the answers match the Node handler tests.
 *   DENO_BIN=/path/to/deno node tests/deno_function.test.mjs     (or deno on PATH; npm i deno)
 * Skips (exit 0, "SKIPPED") when no Deno binary is found.
 */
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const ENTRY = path.join(ROOT, 'supabase/functions/submit-score/index.ts');
const LB = await import('../LeaderboardService.js');
const SIM = await import('./sim_run.mjs');
const { fakeScoreDb } = await import('./submit_score_fake.mjs');

const deno = process.env.DENO_BIN || 'deno';
const v = spawnSync(deno, ['--version'], { encoding: 'utf8' });
if (v.error || v.status !== 0) { console.log('SKIPPED: no Deno binary (set DENO_BIN or put deno on PATH)'); process.exit(0); }
console.log((v.stdout || '').split('\n')[0]);

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

const chk = spawnSync(deno, ['check', ENTRY], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', DENO_NO_UPDATE_CHECK: '1' } });
ok('deno check index.ts (type-checks with handler.js + ScoreRules.js)', chk.status === 0, (chk.stderr || '').slice(0, 300));

const UID = '44444444-4444-4444-4444-444444444444', TOKEN = 'header.payload.sig', SECRET = 'sb_secret_DENOTEST';
const db = fakeScoreDb(), rows = db.rows; const seen = [];
const backend = http.createServer((req, res) => {
  let data = ''; req.on('data', c => data += c); req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    seen.push({ method: req.method, path: url.pathname, apikey: req.headers.apikey, auth: req.headers.authorization || '' });
    const send = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.apikey !== SECRET) return send(401, { message: 'wrong apikey' });
    if (url.pathname === '/auth/v1/user') return req.headers.authorization === 'Bearer ' + TOKEN ? send(200, { id: UID }) : send(401, { msg: 'invalid JWT' });
    if (url.pathname === '/rest/v1/rpc/submit_score' && req.method === 'POST') return send(...db.rpc(JSON.parse(data)));
    send(404, {});
  });
});
await new Promise(r => backend.listen(0, '127.0.0.1', r));
const backendUrl = `http://127.0.0.1:${backend.address().port}`;

const child = spawn(deno, ['run', '--allow-net', '--allow-env', ENTRY], {
  env: { ...process.env, NO_COLOR: '1', DENO_NO_UPDATE_CHECK: '1', SUPABASE_URL: backendUrl, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }) },
  stdio: ['ignore', 'pipe', 'pipe']
});
let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
const FN = 'http://127.0.0.1:8000';
let up = false;
for (let i = 0; i < 100 && !up; i++) { try { await fetch(FN, { method: 'OPTIONS' }); up = true; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
ok('deno run index.ts → Deno.serve listening on :8000', up, out.slice(0, 300));
try {
  const honest = SIM.simulateRun(LB, { seed: 2024, seconds: 90 }).run;
  const post = (body, auth = 'Bearer ' + TOKEN) => fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });
  const pre = await fetch(FN, { method: 'OPTIONS', headers: { Origin: 'https://rosebud.ai', 'Access-Control-Request-Method': 'POST' } });
  ok('preflight → 204 + Access-Control-Allow-Origin: *', pre.status === 204 && pre.headers.get('access-control-allow-origin') === '*');
  const honestBody = { run_id: 'deno-run-1', board: 'endless', display_name: 'Deno', score: honest.score, enemies: honest.enemies, rules: honest.rules, replay: honest.replay };
  const good = await post(honestBody);
  const gj = await good.json();
  ok('an honest run → 201, stored with the secret key and the looked-up user id', good.status === 201 && gj.ok && rows.length === 1 && rows[0].user_id === UID && rows[0].score === honest.score, JSON.stringify(gj).slice(0, 200));
  const again = await post(honestBody), aj = await again.json();
  ok('the same run again → 200 with the same id, still one row', again.status === 200 && aj.duplicate === true && aj.id === gj.id && rows.length === 1, JSON.stringify(aj).slice(0, 200));
  const bad = await post({ board: 'endless', display_name: 'Deno', score: honest.score * 2, enemies: honest.enemies, rules: honest.rules, replay: honest.replay });
  const bj = await bad.json();
  ok('a forged score → 422 with a reason, nothing stored', bad.status === 422 && bj.code === 'score' && rows.length === 1, JSON.stringify(bj));
  const anon = await post({ board: 'endless' }, '');
  ok('no session → 401', anon.status === 401);
  ok('every backend call used the secret key on apikey; Auth got the player token', seen.every(s => s.apikey === SECRET) && seen.some(s => s.path === '/auth/v1/user' && s.auth === 'Bearer ' + TOKEN));
} finally {
  child.kill('SIGTERM'); backend.close();
}
console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;      // not process.exit(): on Windows Node sometimes crashes when it is ended right after a request
