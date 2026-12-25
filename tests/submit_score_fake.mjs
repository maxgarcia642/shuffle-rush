/**
 * A stand-in for public.submit_score (docs/leaderboard.sql), for the suites that run without a
 * database: function_handler, supabase_adapter, deno_function and the browser suite's G10.
 * The same rules in the same order. That it answers like the real one is checked by
 * leaderboard_sql.test.mjs, which plays one list of calls on both.
 * What it can't show is two attempts at the very same moment: nothing in here can come in between.
 */
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../docs/leaderboard.sql', import.meta.url), 'utf8');
/** The parameters of the SQL function, and those that have no default. */
const declared = [...sql.slice(sql.indexOf('function public.submit_score(')).split(') returns')[0].matchAll(/^\s*(p_\w+)(.*)$/gm)];
export const PARAMS = declared.map(m => m[1]);
const REQUIRED = declared.filter(m => !/\bdefault\b/.test(m[2])).map(m => m[1]);

/** rows and refusals are the two tables. now: the clock, in ms. */
export function fakeScoreDb({ rows = [], now = () => Date.now() } = {}) {
  const refusals = [];
  const stamp = () => new Date(now()).toISOString();
  const lastMinute = (when) => Date.parse(when) > now() - 60000;
  const rankOf = (board, score) => 1 + rows.filter(r => r.board === board && r.score > score).length;

  function submit_score(args) {
    const p = { p_refused: false, p_run_id: null, p_replay: null, p_keep_replay_top: 100, ...args };
    const mine = rows.filter(r => r.user_id === p.p_user_id);
    const before = p.p_run_id !== null && mine.find(r => r.run_id === p.p_run_id);
    if (before) return { status: 'duplicate', id: before.id, rank: rankOf(before.board, before.score), replay_kept: before.replay !== null };
    refusals.filter(r => r.user_id === p.p_user_id && !lastMinute(r.refused_at)).forEach(r => refusals.splice(refusals.indexOf(r), 1));
    const used = mine.filter(r => lastMinute(r.created_at)).length + refusals.filter(r => r.user_id === p.p_user_id).length;
    if (used >= p.p_per_minute) return { status: 'slow_down' };
    if (p.p_refused) { refusals.push({ user_id: p.p_user_id, refused_at: stamp() }); return { status: 'refused' }; }
    const rank = rankOf(p.p_board, p.p_score);
    const row = {
      id: Math.max(0, ...rows.map(r => r.id)) + 1, user_id: p.p_user_id, run_id: p.p_run_id, board: p.p_board, display_name: p.p_display_name,
      score: p.p_score, enemies: p.p_enemies, rules: p.p_rules, replay: rank <= p.p_keep_replay_top ? p.p_replay : null, created_at: stamp()
    };
    rows.push(row);
    return { status: 'stored', id: row.id, rank, replay_kept: row.replay !== null };
  }

  /** What Supabase answers to POST /rest/v1/rpc/submit_score → [HTTP status, body]. It finds a function by the names of its parameters. */
  function rpc(args) {
    const fits = Object.keys(args).every(k => PARAMS.includes(k)) && REQUIRED.every(k => k in args);
    return fits ? [200, submit_score(args)] : [404, { code: 'PGRST202', message: 'Could not find the function public.submit_score(' + Object.keys(args).sort().join(', ') + ') in the schema cache' }];
  }
  return { rows, refusals, submit_score, rpc };
}
