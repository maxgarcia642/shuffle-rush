-- Shuffle Rush v2.4.1 — online leaderboard for Supabase. OPTIONAL: the game runs fully offline
-- without it. Safe to run more than once: works as a fresh install AND as the upgrade from v2.2–v2.4.
--
-- Upgrading a board that is already set up? This file first, then the Edge Function, then the game.
-- The steps, with a check for each: SHUFFLE_RUSH_V2_NOTES.md → "v2.4.1 — going live".
--
-- After running it (new project):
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
--   * v2.4.1: it inserts through submit_score (at the end of this file), which takes a player's
--     attempts one by one: a few a minute, refused ones included, and no run twice.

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

-- ── v2.4.1: one attempt, one step ─────────────────────────────────────────────────────
-- Until v2.4 the Edge Function counted a player's last minute first and inserted the run afterwards.
-- Two runs sent at the same instant could both get past the limit, a run whose answer got lost was
-- stored again when the game sent it again, and refused attempts were not counted at all.
-- submit_score does it in one transaction. The function of v2.3/v2.4 keeps working next to it.

-- The id the game gives a run: a player can't store the same run twice. Games before v2.4.1 send
-- none, and any number of rows may have none. The browser can't read it (see the column list above).
alter table public.scores add column if not exists run_id text check (char_length(run_id) between 8 and 64);
create unique index if not exists scores_user_run_idx on public.scores (user_id, run_id);

-- When the Edge Function refused an attempt. A player never has more rows here than the limit
-- allows attempts: the old ones go with the next attempt, and all of them with the account.
create table if not exists public.score_refusals (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  refused_at timestamptz not null default now()
);
create index if not exists score_refusals_user_idx on public.score_refusals (user_id, refused_at);
alter table public.score_refusals enable row level security;
revoke all on table public.score_refusals from anon, authenticated;
-- The revoke keeps browsers out. The policy only tells Supabase's security advisor that it is meant so.
drop policy if exists "not for the browser" on public.score_refusals;
create policy "not for the browser"
  on public.score_refusals for all
  to anon, authenticated
  using (false);

-- One attempt of one player. → { "status": … }
--   stored     the run is on the board now       + id, rank, replay_kept
--   duplicate  this run was there already        + the same three, of the row that is there
--   slow_down  p_per_minute attempts in the last minute already; nothing is written
--   refused    p_refused = true: the Edge Function turned the attempt down, and it is counted now
create or replace function public.submit_score(
  p_user_id         uuid,
  p_per_minute      integer,
  p_refused         boolean default false,
  p_run_id          text    default null,
  p_board           text    default null,
  p_display_name    text    default null,
  p_score           integer default null,
  p_enemies         integer default null,
  p_rules           text    default null,
  p_replay          jsonb   default null,
  p_keep_replay_top integer default 100
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  moment timestamptz;
  since  timestamptz;
  answer jsonb;
  place  bigint;
  new_id bigint;
  kept   boolean;
begin
  -- A player's attempts go one at a time: the next one waits here until this transaction is over.
  -- A statement of its own, because only the ones after it see what the attempt before has written.
  perform pg_advisory_xact_lock(hashtextextended('submit_score ' || p_user_id::text, 0));
  moment := clock_timestamp();   -- the attempt counts from its turn; now() is when it began to wait
  since := moment - interval '1 minute';

  loop
    -- The same run again, because its answer got lost: the row that is there is the answer.
    -- Before the limit, so that it is never one too many.
    select jsonb_build_object('status', 'duplicate', 'id', s.id, 'replay_kept', s.replay is not null,
             'rank', 1 + (select count(*) from public.scores o where o.board = s.board and o.score > s.score))
      into answer
      from public.scores s
     where s.user_id = p_user_id and s.run_id = p_run_id;
    if found then
      return answer;
    end if;

    -- The limit: stored and refused attempts together. The one too many is not counted itself, so
    -- a minute later the player gets in again, however often the game has asked meanwhile.
    delete from public.score_refusals where user_id = p_user_id and refused_at <= since;
    if (select count(*) from public.scores where user_id = p_user_id and created_at > since)
     + (select count(*) from public.score_refusals where user_id = p_user_id) >= p_per_minute then
      return jsonb_build_object('status', 'slow_down');
    end if;

    if p_refused then
      insert into public.score_refusals (user_id, refused_at) values (p_user_id, moment);
      return jsonb_build_object('status', 'refused');
    end if;

    -- Ghosts race the top, so only the best runs keep their replay (the free database stays small).
    select 1 + count(*) into place from public.scores where board = p_board and score > p_score;
    insert into public.scores (user_id, run_id, board, display_name, score, enemies, rules, replay, created_at)
    values (p_user_id, p_run_id, p_board, p_display_name, p_score, p_enemies, p_rules,
            case when place <= p_keep_replay_top then p_replay end, moment)
    on conflict (user_id, run_id) do nothing
    returning id, replay is not null into new_id, kept;
    if found then
      return jsonb_build_object('status', 'stored', 'id', new_id, 'rank', place, 'replay_kept', kept);
    end if;
    -- Only when something else stored this run without taking the lock: look again, it is there now.
  end loop;
end;
$$;

-- Only the Edge Function may call it: its secret key is the role service_role. Postgres lets
-- everybody call a new function, so that right goes first.
revoke all on function public.submit_score from public, anon, authenticated;
grant execute on function public.submit_score to service_role;
grant select, insert on table public.scores to service_role;
grant select, insert, delete on table public.score_refusals to service_role;

notify pgrst, 'reload schema';   -- Supabase's API learns the new function at once
