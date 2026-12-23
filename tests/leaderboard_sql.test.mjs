/**
 * Runs docs/leaderboard.sql (v2.3) in a REAL PostgreSQL (PGlite: Postgres compiled to WebAssembly)
 * inside a minimal imitation of Supabase's auth setup, then checks the security rules by acting
 * as the browser's roles and as the Edge Function's secret key (service_role).
 * Imitated (not Supabase itself): the anon/authenticated/service_role roles, auth.users, auth.uid()
 * and auth.jwt() reading request.jwt.* settings the way PostgREST sets them, and Supabase's default
 * "grant all on public tables" privileges.
 *   cd tests && npm i @electric-sql/pglite && node leaderboard_sql.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, '..', 'docs', 'leaderboard.sql'), 'utf8');
const sqlV22 = fs.readFileSync(path.join(here, 'fixtures', 'leaderboard_v2.2.sql'), 'utf8');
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
const replayOf = (n) => {
  const ev = []; let ms = 400, s = 0;
  for (let i = 0; i < n; i++) { ms += 200 + (i % 7) * 37; const c = 'PGHM'[i % 4]; s += { P: 200, G: 150, H: 100, M: 0 }[c]; ev.push([ms, i % 3, c, s]); }
  return JSON.stringify({ v: 1, board: 'endless', rules: 'abcdef12', durationMs: ms + 500, finalScore: s, events: ev, fx: [] });
};

// ── fresh install ─────────────────────────────────────────────────────────────────────
{
  const db = await supabaseLike(); const { as, tryq } = roleRunner(db);
  await db.exec(sql);
  console.log('docs/leaderboard.sql (v2.3) executed in PostgreSQL (PGlite)');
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
}

// ── upgrade from v2.2 ─────────────────────────────────────────────────────────────────
{
  const db = await supabaseLike(); const { as, tryq } = roleRunner(db);
  await db.exec(sqlV22);
  const before = await as('authenticated', A, () => tryq(`insert into public.scores (user_id, board, display_name, score) values ('${A}', 'endless', 'Old', 50)`));
  ok('(baseline) under v2.2 a player could insert directly', before.ok, before.err);
  await db.exec(sql);
  const after = await as('authenticated', A, () => tryq(`insert into public.scores (user_id, board, display_name, score) values ('${A}', 'endless', 'New', 60)`));
  ok('upgrade v2.2 → v2.3 removes the direct INSERT right', !after.ok && /permission denied/i.test(after.err), after.err);
  const pol = await tryq(`select policyname from pg_policies where tablename = 'scores' order by 1`);
  ok('…and the old insert policy; only the read policy remains', pol.ok && pol.rows.length === 1 && pol.rows[0].policyname === 'scores are readable by everyone', JSON.stringify(pol.rows));
  const con = await tryq(`select conname from pg_constraint where conrelid = 'public.scores'::regclass and conname like 'scores_replay%'`);
  ok('…and swaps the replay size check (jsonb size → JSON text size)', con.ok && con.rows.length === 1 && con.rows[0].conname === 'scores_replay_size', JSON.stringify(con.rows));
  const kept = await tryq(`select display_name from public.scores`);
  ok('…without touching existing rows', kept.ok && kept.rows.length === 1 && kept.rows[0].display_name === 'Old', JSON.stringify(kept.rows));
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
