/**
 * LIVE check against a real Supabase project (run it after deploying, before announcing the board).
 *   SB_URL=https://<ref>.supabase.co SB_KEY=sb_publishable_… node tests/live_check.mjs
 * Uses the real supabase-js (the version the game pins) exactly the way the game does:
 *   1. anonymous sign-in with the publishable key        (needs "Allow anonymous sign-ins" ON)
 *   2. an honest simulated run → submit-score → 201 + a world rank
 *   3. the same run with the score edited → 422 (rejected, final)
 *   4. a direct INSERT from the browser role → refused (only the function writes)
 *   5. the top 10, the run from step 2 and the #1 ghost replay are readable; user_id is not
 * It writes one or two real rows named "LiveCheck"; delete them afterwards if you like:
 *   delete from public.scores where display_name like 'LiveCheck%';
 */
import path from 'node:path';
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

const { run } = SIM.simulateRun(LB, { seed: Number(process.env.SEED || 777), seconds: 90 });
const body = { board: 'endless', display_name: 'LiveCheck', score: run.score, enemies: run.enemies, rules: run.rules, replay: run.replay };
const good = await sb.functions.invoke('submit-score', { body });
const goodStatus = good.response ? good.response.status : (good.error && good.error.context && good.error.context.status);
ok('an honest run → submit-score 201 with a world rank', !good.error && goodStatus === 201 && good.data && good.data.ok && good.data.rank >= 1, JSON.stringify(good.data || (good.error && good.error.message)).slice(0, 200));

const bad = await sb.functions.invoke('submit-score', { body: { ...body, display_name: 'LiveCheckX', score: run.score + 5000 } });
let badBody = null; try { badBody = bad.error && bad.error.context ? await bad.error.context.json() : null; } catch (e) { /* not JSON */ }
ok('the same run with an edited score → 422 rejected', bad.error && bad.error.context && bad.error.context.status === 422 && badBody && badBody.code === 'score', JSON.stringify(badBody));

const direct = await sb.from('scores').insert({ board: 'endless', display_name: 'LiveCheckD', score: 1, enemies: 0, rules: run.rules });
ok('a direct insert from the browser role is refused (only the function writes)', !!direct.error, direct.error ? `${direct.error.code} ${direct.error.message}` : 'INSERTED?!');

const top = await sb.from('scores').select('id,display_name,score,enemies,created_at').eq('board', 'endless').order('score', { ascending: false }).limit(10);
ok('the top 10 is readable, best first', !top.error && Array.isArray(top.data) && top.data.length >= 1 && top.data.length <= 10 && top.data.every((r, i) => i === 0 || top.data[i - 1].score >= r.score), top.error ? top.error.message : `${top.data.length} row(s)`);
// not looked for in the top 10: on a busy board this run does not get there
const mine = await sb.from('scores').select('id,display_name,score').eq('id', good.data && good.data.id != null ? good.data.id : -1);
ok('the run is on the board', !mine.error && mine.data.length === 1 && mine.data[0].display_name === 'LiveCheck' && mine.data[0].score === run.score, mine.error ? mine.error.message : JSON.stringify(mine.data));
const ghost = await sb.from('scores').select('display_name,score,replay').eq('board', 'endless').order('score', { ascending: false }).range(0, 0);
ok('the #1 replay downloads and is a valid replay', !ghost.error && ghost.data[0] && LB.validateReplay(ghost.data[0].replay).ok, ghost.error ? ghost.error.message : '');
const uid = await sb.from('scores').select('user_id').limit(1);
ok('user_id is not readable from the browser', !!uid.error, uid.error ? `${uid.error.code} ${uid.error.message}` : 'READABLE?!');

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
