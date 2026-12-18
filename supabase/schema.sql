-- =====================================================================
--  Kviss – database schema for Supabase
--  Run this whole file once in Supabase → SQL Editor → New query → Run.
--  It is safe to run again (it drops and recreates the functions only).
-- =====================================================================

-- gen_random_uuid() is built into Postgres 13+, so no extension is needed.

-- ---------- Tables ----------------------------------------------------

create table if not exists public.quizzes (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null default 'Ny quiz',
  intro_text  text not null default '',                  -- welcome line on the start screen
  intro_image text,                                       -- optional background photo for the start screen
  bg_music    text,                                       -- optional song looped on the big screen during the quiz
  bg_music_volume int not null default 40,                -- 0-100
  categories  jsonb not null default '[]'::jsonb,         -- category names in play order
  category_style jsonb not null default '{}'::jsonb,     -- per category (lower-case name): chosen icon and/or picture
  created_at  timestamptz not null default now()
);

create table if not exists public.questions (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid not null references public.quizzes(id) on delete cascade,
  position      int  not null default 0,
  category      text not null default '',                -- e.g. 'Historie'; a new category gets its own intro screen
  type          text not null check (type in ('mc','tf','reveal','pin','map','music')),
  prompt        text not null default '',
  options       jsonb not null default '[]'::jsonb,   -- answer texts (mc / reveal)
  correct       int,                                   -- index of the right option (tf: 0 = Sant, 1 = Usant)
  image_url     text,
  image_aspect  double precision,                      -- width / height of the picture
  target_x      double precision,                      -- point drop: 0..1 across the picture
  target_y      double precision,                      -- point drop: 0..1 down the picture
  target_lat    double precision,                      -- map: the right place
  target_lng    double precision,
  map_lat       double precision,                      -- map: where the players' map starts
  map_lng       double precision,
  map_zoom      int,
  map_scale     text not null default 'norge',          -- map: 'by' | 'region' | 'norge' | 'verden'
  audio_url     text,                                   -- music: the clip the big screen plays
  audio_start   double precision not null default 0,    -- music: start the clip this many seconds in
  info_text     text not null default '',               -- optional extra facts shown with the answer
  info_image    text,                                   -- optional picture shown with the answer
  time_limit    int  not null default 20 check (time_limit between 5 and 120),
  created_at    timestamptz not null default now()
);
create index if not exists questions_quiz_idx on public.questions(quiz_id, position);

create table if not exists public.games (
  id                   uuid primary key default gen_random_uuid(),
  quiz_id              uuid not null references public.quizzes(id) on delete cascade,
  host                 uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pin                  text not null unique,
  status               text not null default 'lobby'
                         check (status in ('lobby','category','question','reveal','leaderboard','ended')),
  current_index        int  not null default -1,
  question_id          uuid references public.questions(id) on delete set null,
  question_started_at  timestamptz,
  created_at           timestamptz not null default now()
);

create table if not exists public.players (
  id         uuid primary key default gen_random_uuid(),
  game_id    uuid not null references public.games(id) on delete cascade,
  nickname   text not null,
  avatar     text not null default '',
  secret     uuid not null default gen_random_uuid(),
  score      int  not null default 0,
  joined_at  timestamptz not null default now()
);
create unique index if not exists players_nick_idx on public.players(game_id, lower(nickname));

create table if not exists public.answers (
  id           uuid primary key default gen_random_uuid(),
  game_id      uuid not null references public.games(id) on delete cascade,
  player_id    uuid not null references public.players(id) on delete cascade,
  question_id  uuid not null references public.questions(id) on delete cascade,
  choice       int,
  x            double precision,
  y            double precision,
  ms           int  not null,
  correct      boolean not null default false,
  points       int  not null default 0,
  distance     double precision,
  created_at   timestamptz not null default now(),
  unique (player_id, question_id)
);
create index if not exists answers_game_q_idx on public.answers(game_id, question_id);

-- ---------- Upgrades for databases made with an earlier version ------
alter table public.questions add column if not exists category text not null default '';
alter table public.quizzes add column if not exists intro_text text not null default '';
alter table public.quizzes add column if not exists intro_image text;
alter table public.quizzes add column if not exists bg_music text;
alter table public.quizzes add column if not exists bg_music_volume int not null default 40;
alter table public.quizzes add column if not exists categories jsonb not null default '[]'::jsonb;
alter table public.quizzes add column if not exists category_style jsonb not null default '{}'::jsonb;
alter table public.players add column if not exists avatar text not null default '';
alter table public.questions add column if not exists target_lat double precision;
alter table public.questions add column if not exists target_lng double precision;
alter table public.questions add column if not exists map_lat double precision;
alter table public.questions add column if not exists map_lng double precision;
alter table public.questions add column if not exists map_zoom int;
alter table public.questions add column if not exists map_scale text not null default 'norge';
alter table public.questions add column if not exists audio_url text;
alter table public.questions add column if not exists audio_start double precision not null default 0;
alter table public.questions add column if not exists info_text text not null default '';
alter table public.questions add column if not exists info_image text;
alter table public.questions drop constraint if exists questions_type_check;
alter table public.questions add constraint questions_type_check
  check (type in ('mc','tf','reveal','pin','map','music'));
alter table public.games drop constraint if exists games_status_check;
alter table public.games add constraint games_status_check
  check (status in ('lobby','category','question','reveal','leaderboard','ended'));

-- ---------- Row level security ---------------------------------------
-- Only the logged-in admin can read or change quizzes, games and results.
-- Players never touch tables directly; they go through the functions below.

alter table public.quizzes   enable row level security;
alter table public.questions enable row level security;
alter table public.games     enable row level security;
alter table public.players   enable row level security;
alter table public.answers   enable row level security;

drop policy if exists quizzes_owner   on public.quizzes;
drop policy if exists questions_owner on public.questions;
drop policy if exists games_host      on public.games;
drop policy if exists players_host    on public.players;
drop policy if exists answers_host    on public.answers;

create policy quizzes_owner on public.quizzes
  for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

create policy questions_owner on public.questions
  for all to authenticated
  using (exists (select 1 from public.quizzes q where q.id = quiz_id and q.owner = auth.uid()))
  with check (exists (select 1 from public.quizzes q where q.id = quiz_id and q.owner = auth.uid()));

create policy games_host on public.games
  for all to authenticated
  using (host = auth.uid()) with check (host = auth.uid());

create policy players_host on public.players
  for all to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and g.host = auth.uid()));

create policy answers_host on public.answers
  for select to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and g.host = auth.uid()));

-- ---------- Helper ----------------------------------------------------

create or replace function public.server_now()
returns timestamptz language sql stable as $$ select now() $$;

-- The n-th question of a quiz (0-based), in the order set in the editor.
create or replace function public._question_at(p_quiz uuid, p_index int)
returns public.questions language sql stable as $$
  select * from public.questions
   where quiz_id = p_quiz
   order by position, created_at
   offset greatest(p_index, 0) limit 1
$$;

-- ---------- Player: join a game ---------------------------------------

drop function if exists public.join_game(text, text);
create or replace function public.join_game(p_pin text, p_nickname text, p_avatar text default '')
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_game   public.games;
  v_nick   text;
  v_player public.players;
begin
  v_nick := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
  if char_length(v_nick) < 1 or char_length(v_nick) > 20 then
    raise exception 'NICK_INVALID';
  end if;

  select * into v_game from public.games where pin = btrim(coalesce(p_pin, ''));
  if not found then raise exception 'GAME_NOT_FOUND'; end if;
  if v_game.status = 'ended' then raise exception 'GAME_ENDED'; end if;
  if (select count(*) from public.players pl where pl.game_id = v_game.id) >= 80 then
    raise exception 'GAME_FULL';
  end if;

  begin
    insert into public.players (game_id, nickname, avatar)
    values (v_game.id, v_nick, left(regexp_replace(coalesce(p_avatar, ''), '[^a-z0-9-]', '', 'g'), 20))
    returning * into v_player;
  exception when unique_violation then
    raise exception 'NICK_TAKEN';
  end;

  return json_build_object('player_id', v_player.id, 'secret', v_player.secret,
                           'game_id', v_game.id, 'nickname', v_player.nickname, 'avatar', v_player.avatar);
end $$;

-- ---------- Player: everything the phone needs to draw its screen -----

create or replace function public.player_state(p_player uuid, p_secret uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_player public.players;
  v_game   public.games;
  v_q      public.questions;
  v_total  int;
  v_rank   int;
  v_count  int;
  v_ans    public.answers;
  v_qjson  json := null;
  v_result json := null;
  v_cat    text := null;
  v_list   json := null;
  v_streak int := 0;
  v_upto   int;
  v_qid    uuid;
begin
  select * into v_player from public.players where id = p_player and secret = p_secret;
  if not found then raise exception 'NO_PLAYER'; end if;
  select * into v_game from public.games where id = v_player.game_id;

  select count(*) into v_total from public.questions where quiz_id = v_game.quiz_id;
  select count(*) into v_count from public.players where game_id = v_game.id;
  select 1 + count(*) into v_rank from public.players
   where game_id = v_game.id and score > v_player.score;

  if v_game.question_id is not null and v_game.status in ('question','reveal','leaderboard') then
    select * into v_q from public.questions where id = v_game.question_id;
    if found then
      -- Never send the right answer or the point-drop target to phones.
      v_qjson := json_build_object(
        'id', v_q.id, 'type', v_q.type, 'prompt', v_q.prompt,
        'options', case when v_q.type in ('mc','reveal','music') then v_q.options else '[]'::jsonb end,
        'image_url', case when v_q.type = 'pin' then v_q.image_url else null end,
        'image_aspect', v_q.image_aspect,
        'map', case when v_q.type = 'map'
                    then json_build_object('lat', v_q.map_lat, 'lng', v_q.map_lng, 'zoom', v_q.map_zoom) end,
        'time_limit', v_q.time_limit,
        'started_at', v_game.question_started_at);

      select * into v_ans from public.answers
       where player_id = v_player.id and question_id = v_q.id;

      if v_game.status in ('reveal','leaderboard') then
        v_result := json_build_object(
          'answered', v_ans.id is not null,
          'correct',  coalesce(v_ans.correct, false),
          'points',   coalesce(v_ans.points, 0),
          'distance', v_ans.distance,
          'info',     nullif(btrim(v_q.info_text), ''));
      end if;
    end if;
  end if;

  -- Category intro: only the category name, never the question.
  -- Correct answers in a row, counted back from the last question whose answer has been shown.
  v_upto := case when v_game.status in ('reveal','leaderboard','ended') then v_game.current_index else v_game.current_index - 1 end;
  if v_upto >= 0 then
    for v_qid in
      select id from public.questions where quiz_id = v_game.quiz_id
       order by position desc, created_at desc
      offset greatest(0, v_total - 1 - v_upto)
    loop
      exit when not exists (select 1 from public.answers a
                             where a.player_id = v_player.id and a.question_id = v_qid and a.correct);
      v_streak := v_streak + 1;
    end loop;
  end if;

  if v_game.status = 'category' then
    select category into v_cat from public.questions where id = v_game.question_id;
  end if;

  -- The full result list is only sent once the winners are on the big screen.
  if v_game.status = 'ended' then
    select json_agg(json_build_object('nickname', pl.nickname, 'avatar', pl.avatar, 'score', pl.score, 'me', pl.id = v_player.id)
                    order by pl.score desc, pl.joined_at)
      into v_list from public.players pl where pl.game_id = v_game.id;
  end if;

  return json_build_object(
    'now', now(),
    'status', v_game.status,
    'category', v_cat,
    'results', v_list,
    'index', v_game.current_index,
    'total', v_total,
    'nickname', v_player.nickname,
    'avatar', v_player.avatar,
    'streak', v_streak,
    'score', v_player.score,
    'rank', v_rank,
    'players', v_count,
    'question', v_qjson,
    'answered', v_ans.id is not null,
    'result', v_result);
end $$;

-- ---------- Player: send an answer (scored here, on the server) --------
--  Multiple choice / true-false: right answer = 500–1000 points, faster = more.
--  Photo reveal: right answer = 100–1000 points, the earlier (fewer squares gone) the more.
--  Point drop: 1000 points for a near-perfect pin, then a sliding scale: about 670 at 10 %
--  of the picture width away, 300 at 30 %, and a few points even for a wild miss.
--  Map: distance in km. Half the points at 1 km ('by'), 10 km ('region'), 50 km ('norge')
--  or 500 km ('verden'); full points very close, and a few points for any answer.

create or replace function public.submit_answer(
  p_player uuid, p_secret uuid, p_question uuid,
  p_choice int default null, p_x double precision default null, p_y double precision default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_player  public.players;
  v_game    public.games;
  v_q       public.questions;
  v_ms      int;
  v_frac    double precision;
  v_ok      boolean := false;
  v_pts     int := 0;
  v_dist    double precision := null;
  v_aspect  double precision;
  v_half    double precision;
  v_n       int;
begin
  select * into v_player from public.players where id = p_player and secret = p_secret;
  if not found then raise exception 'NO_PLAYER'; end if;

  select * into v_game from public.games where id = v_player.game_id for update;
  if v_game.status <> 'question' or v_game.question_id is distinct from p_question then
    raise exception 'CLOSED';
  end if;

  select * into v_q from public.questions where id = p_question;
  v_ms := greatest(0, floor(extract(epoch from (now() - v_game.question_started_at)) * 1000))::int;
  if v_ms > v_q.time_limit * 1000 + 1500 then raise exception 'TOO_LATE'; end if;
  v_frac := least(1.0, v_ms / (v_q.time_limit * 1000.0));

  if v_q.type in ('mc','tf','reveal','music') then
    v_n := case when v_q.type = 'tf' then 2 else jsonb_array_length(v_q.options) end;
    if p_choice is null or p_choice < 0 or p_choice >= v_n then raise exception 'BAD_CHOICE'; end if;
    v_ok := (p_choice = v_q.correct);
    if v_ok then
      if v_q.type = 'reveal' then
        v_pts := round(1000 * (1 - 0.9 * v_frac));
      else
        v_pts := round(1000 * (1 - 0.5 * v_frac));
      end if;
    end if;
  elsif v_q.type = 'map' then
    -- p_x = longitude, p_y = latitude; distance stored in km
    if p_x is null or p_y is null or p_y < -90 or p_y > 90 then raise exception 'BAD_POINT'; end if;
    v_dist := 2 * 6371 * asin(least(1, sqrt(
                power(sin(radians(p_y - v_q.target_lat) / 2), 2)
              + cos(radians(v_q.target_lat)) * cos(radians(p_y))
              * power(sin(radians(p_x - v_q.target_lng) / 2), 2))));
    v_half := case v_q.map_scale when 'by' then 1 when 'region' then 10 when 'verden' then 500 else 50 end;
    if v_dist <= v_half * 0.05 then
      v_pts := 1000;
    else
      v_pts := greatest(1, round(1000 * power(0.5, v_dist / v_half)));
    end if;
    v_ok := v_pts >= 500;
  else -- pin
    if p_x is null or p_y is null then raise exception 'BAD_POINT'; end if;
    v_aspect := coalesce(nullif(v_q.image_aspect, 0), 1.5);
    -- distance measured in "picture widths" so wide and tall photos are fair
    v_dist := sqrt(power(least(1, greatest(0, p_x)) - v_q.target_x, 2)
                 + power((least(1, greatest(0, p_y)) - v_q.target_y) / v_aspect, 2));
    if v_dist <= 0.02 then
      v_pts := 1000;
    else
      v_pts := greatest(1, round(1000 * exp(-(v_dist - 0.02) / 0.25)));
    end if;
    v_ok := v_pts >= 500;
  end if;

  begin
    insert into public.answers (game_id, player_id, question_id, choice, x, y, ms, correct, points, distance)
    values (v_game.id, v_player.id, v_q.id, p_choice, p_x, p_y, v_ms, v_ok, v_pts, v_dist);
  exception when unique_violation then
    raise exception 'ALREADY';
  end;

  update public.players set score = score + v_pts where id = v_player.id;
  return json_build_object('received', true);
end $$;

-- ---------- Host: move the game forward --------------------------------
--  p_status: 'lobby' | 'category' | 'question' | 'reveal' | 'leaderboard' | 'ended'

create or replace function public.host_goto(p_game uuid, p_status text, p_index int default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_game public.games;
  v_q    public.questions;
  v_idx  int;
begin
  select * into v_game from public.games where id = p_game and host = auth.uid() for update;
  if not found then raise exception 'NOT_HOST'; end if;

  v_idx := coalesce(p_index, v_game.current_index);

  if p_status = 'question' then
    v_q := public._question_at(v_game.quiz_id, v_idx);
    if v_q.id is null then raise exception 'NO_QUESTION'; end if;
    update public.games
       set status = 'question', current_index = v_idx, question_id = v_q.id,
           question_started_at = now()
     where id = p_game;
  elsif p_status = 'category' then
    v_q := public._question_at(v_game.quiz_id, v_idx);
    if v_q.id is null then raise exception 'NO_QUESTION'; end if;
    update public.games
       set status = 'category', current_index = v_idx, question_id = v_q.id
     where id = p_game;
  elsif p_status in ('reveal','leaderboard','ended','lobby') then
    update public.games set status = p_status where id = p_game;
  else
    raise exception 'BAD_STATUS';
  end if;

  return json_build_object('ok', true, 'now', now());
end $$;

-- ---------- Permissions -----------------------------------------------

revoke all on function public.join_game(text, text, text)                             from public;
revoke all on function public.player_state(uuid, uuid)                                from public;
revoke all on function public.submit_answer(uuid, uuid, uuid, int, double precision, double precision) from public;
revoke all on function public.host_goto(uuid, text, int)                              from public;
revoke all on function public._question_at(uuid, int)                                 from public;

grant execute on function public.server_now()                                          to anon, authenticated;
grant execute on function public.join_game(text, text, text)                           to anon, authenticated;
grant execute on function public.player_state(uuid, uuid)                              to anon, authenticated;
grant execute on function public.submit_answer(uuid, uuid, uuid, int, double precision, double precision) to anon, authenticated;
grant execute on function public.host_goto(uuid, text, int)                            to authenticated;

-- ---------- Picture storage -------------------------------------------
-- A public bucket: anyone can view pictures by link, only the admin can upload.

insert into storage.buckets (id, name, public)
values ('quiz-images', 'quiz-images', true)
on conflict (id) do update set public = true;

drop policy if exists quiz_images_insert on storage.objects;
drop policy if exists quiz_images_update on storage.objects;
drop policy if exists quiz_images_delete on storage.objects;

create policy quiz_images_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'quiz-images');
create policy quiz_images_update on storage.objects
  for update to authenticated using (bucket_id = 'quiz-images');
create policy quiz_images_delete on storage.objects
  for delete to authenticated using (bucket_id = 'quiz-images');

-- ---------------------------------------------------------------- screen view (extra screens, no login, no controls)
create or replace function public.screen_state(p_pin text)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  v_game  public.games;
  v_quiz  public.quizzes;
  v_cur   int;
  v_known int;   -- questions up to this index have had their answer shown
  v_shown int;   -- questions up to this index may be shown
begin
  select * into v_game from public.games where pin = btrim(coalesce(p_pin, ''));
  if not found then raise exception 'GAME_NOT_FOUND'; end if;
  select * into v_quiz from public.quizzes where id = v_game.quiz_id;
  v_cur := v_game.current_index;
  v_known := case when v_game.status = 'ended' then 100000
                  when v_game.status in ('reveal','leaderboard') then v_cur else v_cur - 1 end;
  v_shown := case when v_game.status in ('question','reveal','leaderboard','ended') then greatest(v_cur, v_known) else v_cur - 1 end;

  return json_build_object(
    'game', json_build_object('id', v_game.id, 'pin', v_game.pin, 'status', v_game.status,
              'current_index', v_cur, 'question_id', v_game.question_id,
              'question_started_at', v_game.question_started_at),
    'quiz', json_build_object('title', v_quiz.title, 'intro_text', v_quiz.intro_text, 'intro_image', v_quiz.intro_image,
              'bg_music', v_quiz.bg_music, 'bg_music_volume', v_quiz.bg_music_volume,
              'categories', v_quiz.categories, 'category_style', v_quiz.category_style),
    'questions', coalesce((
      select json_agg(case
        when x.i <= v_known then to_json(x.q)
        when x.i <= v_shown then json_build_object(
          'id', (x.q).id, 'position', (x.q).position, 'category', (x.q).category, 'type', (x.q).type,
          'prompt', (x.q).prompt, 'options', (x.q).options, 'image_url', (x.q).image_url, 'image_aspect', (x.q).image_aspect,
          'map_lat', (x.q).map_lat, 'map_lng', (x.q).map_lng, 'map_zoom', (x.q).map_zoom, 'map_scale', (x.q).map_scale,
          'audio_url', (x.q).audio_url, 'audio_start', (x.q).audio_start, 'time_limit', (x.q).time_limit)
        else json_build_object('id', (x.q).id, 'position', (x.q).position, 'category', (x.q).category,
          'type', (x.q).type, 'time_limit', (x.q).time_limit)
        end order by x.i)
      from (select q, (row_number() over (order by q.position, q.created_at) - 1)::int as i
              from public.questions q where q.quiz_id = v_game.quiz_id) x), '[]'::json),
    -- while a question runs, scores leave out this question's points so nobody can read who was right
    'players', coalesce((
      select json_agg(json_build_object('id', p.id, 'nickname', p.nickname, 'avatar', p.avatar, 'joined_at', p.joined_at,
               'score', p.score - case when v_game.status = 'question'
                                       then coalesce((select a.points from public.answers a
                                                       where a.player_id = p.id and a.question_id = v_game.question_id), 0)
                                       else 0 end)
             order by p.joined_at)
      from public.players p where p.game_id = v_game.id), '[]'::json),
    'answer_count', (select count(*) from public.answers a where a.game_id = v_game.id and a.question_id = v_game.question_id),
    'answers', case when v_game.status = 'question' then '[]'::json else coalesce((
      select json_agg(json_build_object('player_id', a.player_id, 'choice', a.choice, 'x', a.x, 'y', a.y, 'ms', a.ms,
               'correct', a.correct, 'points', a.points, 'distance', a.distance))
      from public.answers a where a.game_id = v_game.id and a.question_id = v_game.question_id), '[]'::json) end,
    -- right answers so far, for the streak flames on the leaderboard
    'hits', case when v_game.status = 'leaderboard' then coalesce((
      select json_agg(json_build_object('player_id', a.player_id, 'question_id', a.question_id))
      from public.answers a where a.game_id = v_game.id and a.correct), '[]'::json) else '[]'::json end,
    'server_now', now());
end $$;

revoke all on function public.screen_state(text) from public;
grant execute on function public.screen_state(text) to anon, authenticated;
