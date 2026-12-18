-- Kviss update 10: background music for the big screen. Safe to run more than once.
alter table public.quizzes add column if not exists bg_music text;
alter table public.quizzes add column if not exists bg_music_volume int not null default 40;
