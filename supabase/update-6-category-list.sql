-- Kviss update 6: an ordered list of categories per quiz. Safe to run more than once.
alter table public.quizzes add column if not exists categories jsonb not null default '[]'::jsonb;
