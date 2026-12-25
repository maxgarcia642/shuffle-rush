/**
 * Runs docs/leaderboard.sql (v2.4.1) in a REAL PostgreSQL (PGlite: Postgres compiled to WebAssembly)
 * inside a minimal imitation of Supabase's auth setup, then checks the security rules by acting
 * as the browser's roles and as the Edge Function's secret key (service_role).
 * Imitated (not Supabase itself): the anon/authenticated/service_role roles, auth.users, auth.uid()
 * and auth.jwt() reading request.jwt.* settings the way PostgREST sets them, and Supabase's default
 * "grant all on public tables and functions" privileges.
 * PGlite has ONE connection, so two attempts never really run at the same moment in here. Checked is
 * what submit_score answers and that it holds the player's lock until its transaction is over. The
 * race itself needs a server: tests/live_check.mjs runs one on the real project.
 *   npm i --prefix tests --no-save @electric-sql/pglite && node tests/leaderboard_sql.test.mjs
 * (Without --prefix npm works in the folder above, and takes away its node_modules/phaser, which the other suites need.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { makeHandler } from '../supabase/functions/submit-score/handler.js';
import * as LB from '../LeaderboardService.js';
import { simulateRun } from './sim_run.mjs';
import { fakeScoreDb, PARAMS } from './submit_score_fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, '..', 'docs', 'leaderboard.sql'), 'utf8');
const sqlV22 = fs.readFileSync(path.join(here, 'fixtures', 'leaderboard_v2.2.sql'), 'utf8');
const sqlV23 = fs.readFileSync(path.join(here, 'fixtures', 'leaderboard_v2.3.sql'), 'utf8');   // v2.4 has the same one
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';

async function supabaseLike() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;   -- Supabase-style defaults
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}');
  `);
  return db;
}
function roleRunner(db) {
  const as = async (role, sub, fn) => {
    await db.exec(`reset role; select set_config('request.jwt.claims', '${sub ? JSON.stringify({ sub, role, is_anonymous: true }) : ''}', false); set role ${role};`);
    try { return await fn(); } finally { await db.exec('reset role;'); }
  };
  const tryq = async (q, params) => { try { const r = await db.query(q, params); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, err: String(e.message || e) }; } };
  return { as, tryq };
}
/**
 * submit_score called the way Supabase's API does it: one transaction, in the role of the key, the parameters by name.
 * waitMs: so much time between the beginning of the transaction and the player's turn.
 */
const submit = (db, args, waitMs = 0) => db.transaction(async (tx) => {
  await tx.exec('set local role service_role');
  if (waitMs) await new Promise(r => setTimeout(r, waitMs));
  const names = Object.keys(args);
  return (await tx.query(`select public.submit_score(${names.map((n, i) => `${n} := $${i + 1}`).join(', ')}) as answer`, Object.values(args))).rows[0].answer;
});
const aRun = (who, id, score, over = {}) => ({ p_user_id: who, p_per_minute: 5, p_run_id: id, p_board: 'endless', p_display_name: 'Max', p_score: score, p_enemies: 3, p_rules: 'abcdef12', p_replay: { v: 1 }, p_keep_replay_top: 3, ...over });
const aRefusal = (who) => ({ p_user_id: who, p_per_minute: 5, p_refused: true });
/** Time goes by: everything that is there gets older. */
const later = (db, seconds) => db.exec(`update public.scores set created_at = created_at - interval '${seconds} seconds'; update public.score_refusals set refused_at = refused_at - interval '${seconds} seconds';`);
const replayOf = (n) => {
  const ev = []; let ms = 400, s = 0;
  for (let i = 0; i < n; i++) { ms += 200 + (i % 7) * 37; const c = 'PGHM'[i % 4]; s += { P: 200, G: 150, H: 100, M: 0 }[c]; ev.push([ms, i % 3, c, s]); }
  return JSON.stringify({ v: 1, board: 'endless', rules: 'abcdef12', durationMs: ms + 500, finalScore: s, events: ev, fx: [] });
};

// ── fresh install ─────────────────────────────────────────────────────────────────────
{
  const db = await supabaseLike(); const { as, tryq } = roleRunner(db);
  await db.exec(sql);
  console.log(`docs/leaderboard.sql (v2.4.1) executed in PostgreSQL ${(await db.query('show server_version')).rows[0].server_version} (PGlite)`);
  await db.exec(sql);
  ok('the script can run twice (idempotent)', true);

  const ins = (who, name, score, extra = '') => tryq(`insert into public.scores (user_id, board, display_name, score, enemies, rules, replay) values ('${who}', 'endless', '${name}', ${score}, 3, 'abcdef12', '{"v":1,"events":[]}') ${extra}`);
  const s1 = await as('service_role', null, () => ins(B, 'Rival', 900));
  ok('the Edge Function (secret key = service_role) can insert', s1.ok, s1.err);
  const s2 = await as('service_role', null, () => ins(A, 'Max', 1200));
  ok('…for any player, RLS bypassed by design (it checked the session itself)', s2.ok, s2.err);

  const r1 = await as('anon', null, () => tryq(`select id, display_name, score, enemies, created_at from public.scores where board = 'endless' order by score desc limit 10`));
  ok('anon (publishable key, signed out) can read the top 10, best first', r1.ok && r1.rows.length === 2 && r1.rows[0].display_name === 'Max', r1.err);
  const r1b = await as('authenticated', A, () => tryq(`select display_name, score, replay from public.scores where board = 'endless' order by score desc limit 1 offset 0`));
  ok('a player can download the #1 replay for a ghost race', r1b.ok && r1b.rows.length === 1 && r1b.rows[0].replay && r1b.rows[0].replay.v === 1, r1b.err);
  const r2 = await as('anon', null, () => tryq(`select user_id from public.scores`));
  ok('nobody in a browser can read user_id (column grant)', !r2.ok && /permission denied/i.test(r2.err), r2.err);
  const r2b = await as('authenticated', A, () => tryq(`select * from public.scores`));
  ok('…so select * is refused too (the game names its columns)', !r2b.ok && /permission denied/i.test(r2b.err), r2b.err);
  const r3 = await as('anon', null, () => ins(A, 'Anon', 5));
  ok('anon cannot insert', !r3.ok && /permission denied/i.test(r3.err), r3.err);
  const r4 = await as('authenticated', A, () => ins(A, 'Max', 5000000));
  ok('a signed-in player cannot insert directly anymore — only through the function', !r4.ok && /permission denied/i.test(r4.err), r4.err);
  const r5 = await as('authenticated', A, () => tryq(`update public.scores set score = 99999999`));
  ok('no updates from the browser', !r5.ok && /permission denied/i.test(r5.err), r5.err);
  const r6 = await as('authenticated', A, () => tryq(`delete from public.scores`));
  ok('no deletes from the browser', !r6.ok && /permission denied/i.test(r6.err), r6.err);
  const r7 = await as('service_role', null, () => ins(A, 'X', 10));
  ok('display name must be 2–16 characters (even for the function)', !r7.ok && /check constraint/i.test(r7.err), r7.err);
  const r8 = await as('service_role', null, () => ins(A, 'Max', -5));
  ok('negative scores are rejected', !r8.ok && /check constraint/i.test(r8.err), r8.err);
  const full = replayOf(9000);
  const r9 = await as('service_role', null, () => tryq(`insert into public.scores (user_id, board, display_name, score, replay) values ('${A}', 'endless', 'Long', 10, $1::jsonb)`, [full]));
  ok(`a full 9,000-judgment replay fits (${Math.round(full.length / 1024)} KB of JSON) — v2.2's check refused anything over ~4,500`, r9.ok, r9.err);
  const huge = replayOf(30000);
  const r10 = await as('service_role', null, () => tryq(`insert into public.scores (user_id, board, display_name, score, replay) values ('${A}', 'endless', 'Huge', 10, $1::jsonb)`, [huge]));
  ok(`an oversized replay (${Math.round(huge.length / 1024)} KB) is refused by the 512 KB text check`, !r10.ok && /scores_replay_size/i.test(r10.err), r10.err);
  const idx = await tryq(`select indexname from pg_indexes where tablename = 'scores' order by 1`);
  ok('indexes for the top 10 and for the per-player rate check exist', idx.ok && ['scores_board_score_idx', 'scores_user_recent_idx'].every(n => idx.rows.some(r => r.indexname === n)), JSON.stringify(idx.rows));

  console.log('── v2.4.1: what the browser gets of it: nothing ──');
  const denied = (r) => !r.ok && /permission denied/i.test(r.err);
  const seen = []; for (const [role, sub] of [['anon', null], ['authenticated', A]]) for (const q of [
    `select public.submit_score(p_user_id := '${A}', p_per_minute := 5, p_refused := true)`, `select run_id from public.scores`,
    `select * from public.score_refusals`, `insert into public.score_refusals (user_id) values ('${B}')`, `delete from public.score_refusals`
  ]) seen.push([role, q, await as(role, sub, () => tryq(q))]);
  ok('neither a visitor nor a signed-in player can call submit_score, read run_id, or read, write or delete refused attempts', seen.length === 10 && seen.every(s => denied(s[2])), JSON.stringify(seen.filter(s => !denied(s[2]))));
  const bare = await tryq(`select relname from pg_class c where relnamespace = 'public'::regnamespace and relkind = 'r' and (not relrowsecurity or not exists (select from pg_policy where polrelid = c.oid))`);
  const open = await tryq(`select proname from pg_proc where pronamespace = 'public'::regnamespace and (prosecdef or not coalesce(proconfig @> array['search_path=""'], false))`);
  ok('what Supabase\'s security advisor looks for: row-level security with a policy on every table, a fixed search_path, no security definer', bare.ok && !bare.rows.length && open.ok && !open.rows.length, JSON.stringify([bare, open]));
}

// ── v2.4.1: submit_score ──────────────────────────────────────────────────────────────
console.log('── v2.4.1: submit_score answers as it should, and as its stand-in in the other suites does ──');
{
  const db = await supabaseLike(); await db.exec(sql);
  let clock = Date.now(); const fake = fakeScoreDb({ now: () => clock });
  // [what happens, what it should answer]; a number: so many seconds go by
  const script = [
    [aRun(A, 'run-0001', 500), 'stored', 1], [aRun(A, 'run-0001', 500), 'duplicate', 1],                 // the answer got lost, the game sends it again
    [aRun(B, 'run-0001', 700), 'stored', 1], [aRun(A, 'run-0001', 500), 'duplicate', 2],                 // the id counts per player; the rank is today's
    [aRun(A, null, 500), 'stored', 2], [aRun(A, null, 500), 'stored', 2],                                // games before v2.4.1: no id, never a duplicate
    [aRefusal(A), 'refused'], [aRun(A, 'run-0002', 400), 'stored', 5],                                   // the 4th and 5th attempt of this minute
    [aRun(A, 'run-0003', 900), 'slow_down'], [aRefusal(A), 'slow_down'],
    [aRun(A, 'run-0002', 400), 'duplicate', 5],                                                          // stored already, so not one too many
    [aRun(B, 'run-0002', 600), 'stored', 2], 45, [aRun(A, 'run-0003', 900), 'slow_down'], 16, [aRun(A, 'run-0003', 900), 'stored', 1],
    [aRun(A, 'run-0004', 1000, { p_board: 'other' }), 'stored', 1], [aRun(A, 'run-0005', 5, { p_replay: null }), 'stored', 8], [aRun(A, 'run-0005', 5), 'duplicate', 8],
    [aRefusal(B), 'refused']                                                                             // stays; the one of A is more than a minute old and gone
  ];
  const wrong = [], different = [];
  for (const step of script) {
    if (typeof step === 'number') { clock += step * 1000; await later(db, step); continue; }
    const [args, status, rank] = step, real = await submit(db, args), its = fake.submit_score(args), what = JSON.stringify([args.p_run_id, args.p_score, real, its]);
    if (real.status !== status || real.rank !== rank) wrong.push(what);
    if (!isDeepStrictEqual(real, its)) different.push(what);
  }
  ok('stored, duplicate, slow_down, refused: the limit counts both, a duplicate is never one too many, a minute later there is room', wrong.length === 0, wrong.join(' · '));
  ok('the stand-in gives the same answers, down to id, rank and replay_kept', different.length === 0, different.join(' · '));
  const cols = 'user_id, run_id, board, display_name, score, enemies, rules, replay', table = (await db.query(`select id::int, ${cols} from public.scores order by id`)).rows;
  const without = table.filter(r => !r.replay).map(r => r.score).join();                                 // 400 came in as #5, the 5 had none
  const refused = (await db.query(`select user_id from public.score_refusals order by id`)).rows.map(r => r.user_id);
  ok('…and has the same rows in both tables; a run keeps its replay only if it comes in among the best 3 (3 in here)', isDeepStrictEqual(table, fake.rows.map(({ created_at, ...r }) => r)) && isDeepStrictEqual(refused, fake.refusals.map(r => r.user_id)) && refused.join() === B && without === '400,5', without + JSON.stringify([table, refused, fake.refusals]));
  const names = (await db.query(`select proargnames as n from pg_proc where proname = 'submit_score'`)).rows;
  ok('…and knows the same parameters', names.length === 1 && isDeepStrictEqual([...names[0].n], PARAMS), JSON.stringify([names, PARAMS]));
  const twice = await db.query(`insert into public.scores (user_id, run_id, display_name, score) values ('${A}', 'run-0001', 'Max', 1)`).then(() => 'stored', e => e.code);
  ok('the table itself takes no run twice, whoever writes to it', twice === '23505', twice);

  const locks = async () => (await db.query(`select classid, objid from pg_locks where locktype = 'advisory' and granted`)).rows.length, held = [];
  await db.exec('begin'); for (const who of [A, A, B]) { await db.query(`select public.submit_score('${who}', 99, true)`); held.push(await locks()); }
  await db.exec('commit'); held.push(await locks());
  ok('a player\'s attempt holds a lock of their own until its transaction is over', held.join() === '1,1,2,0', held.join());
  const start = Date.now(); for (const what of [aRefusal(A), aRun(A, 'run-0006', 1)]) await submit(db, { ...what, p_per_minute: 99 }, 300);
  const at = (await db.query(`select (select extract(epoch from max(refused_at)) * 1000 from public.score_refusals)::float as refused, (select extract(epoch from max(created_at)) * 1000 from public.scores)::float as stored`)).rows[0];
  ok('an attempt that had to wait counts from its turn, not from when it began to wait', at.refused - start > 290 && at.stored - at.refused > 290, JSON.stringify([at.refused - start, at.stored - at.refused]));
  await db.exec(`delete from auth.users where id = '${A}'`);
  const left = (await db.query(`select (select count(*)::int from public.scores where user_id = '${A}') as runs, (select count(*)::int from public.score_refusals where user_id = '${A}') as refusals, (select count(*)::int from public.scores) as others`)).rows[0];
  ok('a deleted player\'s runs and refused attempts go with the account', left.runs === 0 && left.refusals === 0 && left.others === 2, JSON.stringify(left));
}

console.log('── v2.4.1: the real Edge Function code on the real SQL ──');
{
  const db = await supabaseLike(); await db.exec(sql);
  const fetchImpl = async (u, init) => {
    if (new URL(u).pathname === '/auth/v1/user') return new Response(JSON.stringify({ id: A }));
    if (new URL(u).pathname !== '/rest/v1/rpc/submit_score') return new Response('{}', { status: 404 });
    try { return new Response(JSON.stringify(await submit(db, JSON.parse(init.body)))); }
    catch (e) { return new Response(JSON.stringify({ code: e.code, message: e.message }), { status: 400 }); }
  };
  const handle = makeHandler({ env: { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_S"}' }, fetchImpl, log: { error() {}, warn() {} } });
  const post = async (seed, over = {}) => {
    const { run } = simulateRun(LB, { seed, seconds: 60 });
    const res = await handle(new Request('https://p.supabase.co/functions/v1/submit-score', { method: 'POST', headers: { Authorization: 'Bearer a.b.c' }, body: JSON.stringify({ run_id: 'run-000' + seed, board: 'endless', display_name: 'Max', score: run.score, enemies: run.enemies, rules: run.rules, replay: run.replay, ...over }) }));
    return { status: res.status, ...(await res.json()) };
  };
  const rows = async (t) => (await db.query(`select count(*)::int as n from public.${t}`)).rows[0].n;
  const eight = (await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(n => post(n)))).map(r => r.status).sort().join();
  ok('8 runs at once → 5 × 201 and 3 × 429, five rows', eight === '201,201,201,201,201,429,429,429' && (await rows('scores')) === 5, eight);
  await later(db, 61);
  const first = await post(9), again = await post(9);
  ok('the same run twice → 201, then 200 with the same id and rank; one row more', first.status === 201 && again.status === 200 && again.duplicate && again.id === first.id && again.rank === first.rank && (await rows('scores')) === 6, JSON.stringify([first, again]));
  const { run } = simulateRun(LB, { seed: 10, seconds: 60 });
  const added = await post(10, { replay: { ...run.replay, padding: 'x'.repeat(530000), zero: '\u0000' } }), kept = (await db.query(`select replay from public.scores where id = ${+added.id || 0}`)).rows[0]?.replay;
  ok('what a sender adds to a replay (530 KB of text, a NUL character) never gets to the table: the run is stored, whole and without it', added.status === 201 && isDeepStrictEqual(kept, run.replay), JSON.stringify([added, Object.keys(kept || {})]));
  await db.exec(`alter table public.scores add constraint only_in_this_test check (display_name <> 'Refused')`);         // the function lets nothing through that breaks the table's own rules
  const refused = await post(13, { display_name: 'Refused' }), tampered = await post(14, { score: 1 });
  ok('a row that breaks a rule of the table is final, 422, like a forged score', refused.status === 422 && refused.code === 'database' && tampered.status === 422 && tampered.code === 'score', JSON.stringify([refused, tampered]));
  const fifth = await post(11), sixth = await post(12);
  ok('…and both count: the next run is the 5th attempt of this minute, the one after gets 429', (await rows('score_refusals')) === 2 && fifth.status === 201 && sixth.status === 429, JSON.stringify([fifth.status, sixth.status]));
}

// ── upgrade from v2.3 / v2.4 (what the live project has) ──────────────────────────────
console.log('── upgrades ──');
{
  const db = await supabaseLike(); const { as, tryq } = roleRunner(db);
  await db.exec(sqlV23);
  // what the function of v2.3/v2.4 does: count, then insert
  const oldInsert = (score) => as('service_role', null, () => tryq(`insert into public.scores (user_id, board, display_name, score, enemies, rules, replay) values ('${A}', 'endless', 'Old', ${score}, 3, 'abcdef12', '{"v":1}') returning *`));
  const oldCount = () => as('service_role', null, () => tryq(`select id from public.scores where user_id = '${A}' and created_at >= now() - interval '1 minute' limit 5`));
  await oldInsert(100); await oldInsert(100);
  await db.exec(sql);
  const kept = await tryq(`select display_name, score, run_id from public.scores order by id`);
  ok('upgrade v2.3 → v2.4.1: the runs on the board stay, also two that are alike', kept.ok && kept.rows.length === 2 && kept.rows.every(r => r.display_name === 'Old' && r.score === 100 && r.run_id === null), JSON.stringify(kept));
  const still = await oldInsert(300), counted = await oldCount();
  ok('…and the function that is deployed today keeps working until the new one is', still.ok && still.rows[0].run_id === null && counted.ok && counted.rows.length === 3, JSON.stringify([still.err, counted.err]));
  const next = await submit(db, aRun(A, 'run-0001', 200)); await oldInsert(400);
  const full = await submit(db, aRun(A, 'run-0002', 200));
  ok('…its runs count for the new one too', next.status === 'stored' && next.rank === 2 && full.status === 'slow_down', JSON.stringify([next, full]));
  const schema = async () => (await db.query(`select conname as name, pg_get_constraintdef(oid) as what from pg_constraint where connamespace = 'public'::regnamespace
    union all select indexname, indexdef from pg_indexes where schemaname = 'public' union all select policyname, tablename from pg_policies
    union all select relname, relacl::text from pg_class where relnamespace = 'public'::regnamespace union all select proname, proacl::text from pg_proc where pronamespace = 'public'::regnamespace order by 1, 2`)).rows;
  const once = await schema(); await db.exec(sql);
  const same = await submit(db, aRun(A, 'run-0001', 200)), twice = await schema();
  ok('…and running the file once more changes nothing: not the rows, not the rules, not the rights', same.status === 'duplicate' && same.id === next.id && (await tryq(`select from public.scores`)).rows.length === 5 && once.length > 30 && isDeepStrictEqual(once, twice), JSON.stringify([same, once.length, twice.filter(t => !once.some(o => isDeepStrictEqual(o, t)))]));
}

// ── upgrade from v2.2 ─────────────────────────────────────────────────────────────────
{
  const db = await supabaseLike(); const { as, tryq } = roleRunner(db);
  await db.exec(sqlV22);
  const before = await as('authenticated', A, () => tryq(`insert into public.scores (user_id, board, display_name, score) values ('${A}', 'endless', 'Old', 50)`));
  ok('(baseline) under v2.2 a player could insert directly', before.ok, before.err);
  await db.exec(sql);
  const after = await as('authenticated', A, () => tryq(`insert into public.scores (user_id, board, display_name, score) values ('${A}', 'endless', 'New', 60)`));
  ok('upgrade v2.2 → v2.4.1 removes the direct INSERT right', !after.ok && /permission denied/i.test(after.err), after.err);
  const pol = await tryq(`select policyname from pg_policies where tablename = 'scores' order by 1`);
  ok('…and the old insert policy; only the read policy remains', pol.ok && pol.rows.length === 1 && pol.rows[0].policyname === 'scores are readable by everyone', JSON.stringify(pol.rows));
  const con = await tryq(`select conname from pg_constraint where conrelid = 'public.scores'::regclass and conname like 'scores_replay%'`);
  ok('…and swaps the replay size check (jsonb size → JSON text size)', con.ok && con.rows.length === 1 && con.rows[0].conname === 'scores_replay_size', JSON.stringify(con.rows));
  const kept = await tryq(`select display_name from public.scores`);
  ok('…without touching existing rows', kept.ok && kept.rows.length === 1 && kept.rows[0].display_name === 'Old', JSON.stringify(kept.rows));
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
