-- Shuffle Rush v2.2 — online leaderboard for Supabase. OPTIONAL: the game runs fully
-- offline without it. Run this once in your project's SQL editor, then:
--   Authentication → Sign In / Providers → enable "Anonymous Sign-Ins"
--   (recommended: turn on CAPTCHA / Cloudflare Turnstile protection as well),
-- and paste the Project URL + publishable key (sb_publishable_…) into LeaderboardConfig.js.
--
-- Security model
--   * Players are signed in anonymously by the game: no email, no password, no personal data.
--   * Row-level security: anyone may READ scores; a signed-in player (anonymous included) may
--     only INSERT rows whose user_id is their own. Nobody can UPDATE or DELETE from the browser.
--   * Column grants: the browser can only fill the columns below (it cannot forge id/created_at).
--   * RLS does not prove a score is real. A replay-checking Edge Function is the next step
--     (see SHUFFLE_RUSH_V2_NOTES.md → "Online leaderboard: next steps").

create table if not exists public.scores (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  board        text not null default 'endless' check (char_length(board) between 1 and 32),
  display_name text not null check (char_length(display_name) between 2 and 16),
  score        integer not null check (score between 0 and 50000000),
  enemies      integer not null default 0 check (enemies between 0 and 1000000),
  rules        text not null default '' check (char_length(rules) <= 16),
  replay       jsonb check (replay is null or pg_column_size(replay) <= 262144),
  created_at   timestamptz not null default now()
);

alter table public.scores enable row level security;

-- Least privilege: start from nothing, then grant exactly what the game uses.
revoke all on table public.scores from anon, authenticated;
grant select on table public.scores to anon, authenticated;
grant insert (user_id, board, display_name, score, enemies, rules, replay)
  on table public.scores to authenticated;

drop policy if exists "scores are readable by everyone" on public.scores;
create policy "scores are readable by everyone"
  on public.scores for select
  to anon, authenticated
  using (true);

drop policy if exists "players insert their own scores" on public.scores;
create policy "players insert their own scores"
  on public.scores for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Top-10 reads are "where board = ? order by score desc limit 10".
create index if not exists scores_board_score_idx on public.scores (board, score desc);

-- OPTIONAL — only accounts that are NOT anonymous may post (if you later add email/OAuth sign-in):
-- create policy "no anonymous scores" on public.scores as restrictive for insert to authenticated
--   with check ((((select auth.jwt()) ->> 'is_anonymous')::boolean) is not true);
