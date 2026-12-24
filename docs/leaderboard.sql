-- Shuffle Rush v2.3 — online leaderboard for Supabase. OPTIONAL: the game runs fully offline
-- without it. Safe to run more than once: works as a fresh install AND as the upgrade from v2.2.
--
-- After running it:
--   1. Authentication → Sign In / Providers → turn on "Allow anonymous sign-ins"
--      Leave CAPTCHA (Attack Protection) off: the game can't answer one yet, so nobody new could sign in.
--   2. Deploy the Edge Function in supabase/functions/submit-score with verify_jwt = true.
--   3. Paste the Project URL + publishable key (sb_publishable_…) into LeaderboardConfig.js.
--
-- Security model (v2.3)
--   * Players are signed in anonymously by the game: no email, no password, no personal data.
--   * The browser may only READ scores — and not who posted them (user_id is not readable).
--   * Scores are written ONLY by the submit-score Edge Function. It re-adds every run from its
--     replay with ScoreRules.js and inserts with the project's secret key, server-side.
--   * Nobody can UPDATE or DELETE from the browser.

create table if not exists public.scores (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  board        text not null default 'endless' check (char_length(board) between 1 and 32),
  display_name text not null check (char_length(display_name) between 2 and 16),
  score        integer not null check (score between 0 and 50000000),
  enemies      integer not null default 0 check (enemies between 0 and 1000000),
  rules        text not null default '' check (char_length(rules) <= 16),
  replay       jsonb,
  created_at   timestamptz not null default now()
);

-- Replay size: measure the JSON text (512 KB ≈ 20,000 judgments; the game sends at most 9,000).
-- v2.2 measured the UNCOMPRESSED jsonb (pg_column_size ≤ 256 KB), which refused any replay
-- longer than about 4,500 judgments — found by a size probe in v2.3.
alter table public.scores drop constraint if exists scores_replay_check;
alter table public.scores drop constraint if exists scores_replay_size;
alter table public.scores add constraint scores_replay_size
  check (replay is null or octet_length(replay::text) <= 524288);

alter table public.scores enable row level security;

-- Least privilege: start from nothing (this also removes v2.2's INSERT grant), then let the
-- browser read every column except user_id. The Edge Function writes with the secret key.
revoke all on table public.scores from anon, authenticated;
grant select (id, board, display_name, score, enemies, rules, replay, created_at)
  on table public.scores to anon, authenticated;

drop policy if exists "players insert their own scores" on public.scores;   -- v2.2's direct-insert rule
drop policy if exists "scores are readable by everyone" on public.scores;
create policy "scores are readable by everyone"
  on public.scores for select
  to anon, authenticated
  using (true);

-- Top-10 reads are "where board = ? order by score desc limit 10".
create index if not exists scores_board_score_idx on public.scores (board, score desc);
-- The function's "5 runs a minute" check reads a player's newest rows.
create index if not exists scores_user_recent_idx on public.scores (user_id, created_at desc);
