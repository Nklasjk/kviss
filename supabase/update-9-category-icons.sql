-- Kviss update 9: chosen icon or picture per category. Safe to run more than once.
alter table public.quizzes add column if not exists category_style jsonb not null default '{}'::jsonb;
