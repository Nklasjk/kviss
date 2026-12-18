-- Kviss update 11: screen view. Extra screens (other offices, groups) open host.html?pin=123456
-- and follow the game without logging in and without controls. Safe to run more than once.
-- Only what the big screen may show at this moment is returned: the right answer, the target
-- and the extra facts stay hidden until the answer is shown, and later questions only give
-- their category and type. Player secrets are never returned.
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
