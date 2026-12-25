/**
 * LIVE check against a real Supabase project (run it after deploying, before announcing the board).
 *   SB_URL=https://<ref>.supabase.co SB_KEY=sb_publishable_… node tests/live_check.mjs
 *   in PowerShell: $env:SB_URL='https://<ref>.supabase.co'; $env:SB_KEY='sb_publishable_…'; node tests/live_check.mjs
 *   (both values are in LeaderboardConfig.js; run "npm install" in runtime-test/ once before)
 * Uses the real supabase-js (the version the game pins) exactly the way the game does:
 *   1. anonymous sign-in with the publishable key        (needs "Allow anonymous sign-ins" ON)
 *   2. an honest simulated run → submit-score → 201 + a world rank
 *   3. the same run once more, as after a lost answer → 200 with the same id (v2.4.1)
 *   4. the same run with the score edited → 422 (rejected, final)
 *   5. eight other runs at the same moment → 3 get in, 5 get 429: steps 2 and 4 were two of the
 *      five attempts a minute (v2.4.1). No other suite can check this: here the runs really race.
 *   6. a direct INSERT and a direct call of submit_score from the browser role → refused
 *   7. the top 10, the run from step 2 and the #1 ghost replay are readable; user_id and run_id are not
 * It writes four real rows named "LiveCheck"; delete them afterwards if you like:
 *   delete from public.scores where display_name like 'LiveCheck%';
 */
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'runtime-test', 'package.json'));
const { createClient } = await import(pathToFileURL(require.resolve('@supabase/supabase-js')).href);
const sbVersion = require('@supabase/supabase-js/package.json').version;
const LB = await import('../LeaderboardService.js');
const SIM = await import('./sim_run.mjs');

const URL0 = process.env.SB_URL, KEY = process.env.SB_KEY;
if (!URL0 || !KEY) { console.log('set SB_URL and SB_KEY (the PUBLISHABLE key)'); process.exit(2); }
if (LB.isForbiddenKey(KEY)) { console.log('refusing: that is a secret/service_role key — use the publishable key'); process.exit(2); }
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n + (d ? ' — ' + d : '')); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };
console.log(`live check · ${URL0} · supabase-js ${sbVersion}`);

const sb = createClient(URL0, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: signIn, error: signErr } = await sb.auth.signInAnonymously();
ok('anonymous sign-in with the publishable key', !signErr && signIn && signIn.session, signErr ? `${signErr.status || ''} ${signErr.code || ''} ${signErr.message}` : 'user ' + signIn.user.id.slice(0, 8) + '…');
if (signErr) { console.log(`\nRESULT: ${pass} passed, ${fail} failed (stopped: no session)`); process.exit(1); }

const seed = Number(process.env.SEED || 777), aRun = (n) => SIM.simulateRun(LB, { seed: n, seconds: 90 }).run;
/** One run sent to the function → { status, data }. */
const submit = async (body) => {
  const { data, error, response } = await sb.functions.invoke('submit-score', { body });
  if (!error) return { status: response ? response.status : 200, data };
  const res = error.context;                                             // the answer, unless none came
  let said = null; try { said = await res.json(); } catch (e) { said = { error: error.message }; }
  return { status: res && res.status, data: said };
};
const bodyOf = (run) => ({ run_id: randomUUID(), board: 'endless', display_name: 'LiveCheck', score: run.score, enemies: run.enemies, rules: run.rules, replay: run.replay });
const say = (r) => `${r.status} ${JSON.stringify(r.data)}`.slice(0, 200);

const run = aRun(seed), body = bodyOf(run);
const good = await submit(body);
ok('an honest run → submit-score 201 with a world rank', good.status === 201 && good.data.ok && good.data.rank >= 1, say(good));
const again = await submit(body);
ok('the same run once more → 200 with the same id: it is on the board once', again.status === 200 && again.data.duplicate === true && again.data.id === good.data.id, say(again));
const bad = await submit({ ...bodyOf(run), display_name: 'LiveCheckX', score: run.score + 5000 });
ok('the same run with an edited score → 422 rejected', bad.status === 422 && bad.data.code === 'score', say(bad));
const eight = (await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(n => submit(bodyOf(aRun(seed + n)))))).map(r => r.status).sort();
ok('eight more runs at the same moment → 3 get in, 5 get 429 (five attempts a minute, the refused one included)', eight.join() === '201,201,201,429,429,429,429,429', eight.join());

const direct = await sb.from('scores').insert({ board: 'endless', display_name: 'LiveCheckD', score: 1, enemies: 0, rules: run.rules });
ok('a direct insert from the browser role is refused (only the function writes)', !!direct.error, direct.error ? `${direct.error.code} ${direct.error.message}` : 'INSERTED?!');
const call = await sb.rpc('submit_score', { p_user_id: signIn.user.id, p_per_minute: 5, p_refused: true });
ok('a direct call of submit_score from the browser role is refused too', !!call.error, call.error ? `${call.error.code} ${call.error.message}` : 'CALLED?!');

const top = await sb.from('scores').select('id,display_name,score,enemies,created_at').eq('board', 'endless').order('score', { ascending: false }).limit(10);
ok('the top 10 is readable, best first', !top.error && Array.isArray(top.data) && top.data.length >= 1 && top.data.length <= 10 && top.data.every((r, i) => i === 0 || top.data[i - 1].score >= r.score), top.error ? top.error.message : `${top.data.length} row(s)`);
// not looked for in the top 10: on a busy board this run does not get there
const mine = await sb.from('scores').select('id,display_name,score').eq('id', good.data && good.data.id != null ? good.data.id : -1);
ok('the run is on the board', !mine.error && mine.data.length === 1 && mine.data[0].display_name === 'LiveCheck' && mine.data[0].score === run.score, mine.error ? mine.error.message : JSON.stringify(mine.data));
const ghost = await sb.from('scores').select('display_name,score,replay').eq('board', 'endless').order('score', { ascending: false }).range(0, 0);
ok('the #1 replay downloads and is a valid replay', !ghost.error && ghost.data[0] && LB.validateReplay(ghost.data[0].replay).ok, ghost.error ? ghost.error.message : '');
for (const col of ['user_id', 'run_id']) {
  const hidden = await sb.from('scores').select(col).limit(1);
  ok(`${col} is not readable from the browser`, !!hidden.error, hidden.error ? `${hidden.error.code} ${hidden.error.message}` : 'READABLE?!');
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;      // not process.exit(): on Windows Node sometimes crashes when it is ended right after a request
