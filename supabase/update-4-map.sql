-- Kviss update 4: map questions. Safe to run more than once.

-- ---------- Upgrades for databases made with an earlier version ------
alter table public.questions add column if not exists category text not null default '';
alter table public.quizzes add column if not exists intro_text text not null default '';
alter table public.quizzes add column if not exists intro_image text;
alter table public.questions add column if not exists target_lat double precision;
alter table public.questions add column if not exists target_lng double precision;
alter table public.questions add column if not exists map_lat double precision;
alter table public.questions add column if not exists map_lng double precision;
alter table public.questions add column if not exists map_zoom int;
alter table public.questions add column if not exists map_scale text not null default 'norge';
alter table public.questions drop constraint if exists questions_type_check;
alter table public.questions add constraint questions_type_check
  check (type in ('mc','tf','reveal','pin','map'));
alter table public.games drop constraint if exists games_status_check;
alter table public.games add constraint games_status_check
  check (status in ('lobby','category','question','reveal','leaderboard','ended'));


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
        'options', case when v_q.type in ('mc','reveal') then v_q.options else '[]'::jsonb end,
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
          'distance', v_ans.distance);
      end if;
    end if;
  end if;

  -- Category intro: only the category name, never the question.
  if v_game.status = 'category' then
    select category into v_cat from public.questions where id = v_game.question_id;
  end if;

  -- The full result list is only sent once the winners are on the big screen.
  if v_game.status = 'ended' then
    select json_agg(json_build_object('nickname', pl.nickname, 'score', pl.score, 'me', pl.id = v_player.id)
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
    'score', v_player.score,
    'rank', v_rank,
    'players', v_count,
    'question', v_qjson,
    'answered', v_ans.id is not null,
    'result', v_result);
end $$;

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

  if v_q.type in ('mc','tf','reveal') then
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
