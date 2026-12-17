-- Kviss update 3: start screen with welcome text and background photo.
-- Paste into Supabase SQL Editor and press Run. Safe to run more than once.
alter table public.quizzes add column if not exists intro_text text not null default '';
alter table public.quizzes add column if not exists intro_image text;
