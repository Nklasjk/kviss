-- Kviss update 7: extra facts (text and picture) shown with the answer. Safe to run more than once.
alter table public.questions add column if not exists info_text text not null default '';
alter table public.questions add column if not exists info_image text;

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
