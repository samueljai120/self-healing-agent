-- Long-term memory for the Self-Healing Agent.
--
-- Same RLS shape as the flagship's query_history: RLS on, public SELECT so the
-- browser can show the memory, and NO insert/update/delete policy — writes
-- succeed only through the service-role client (the server). The browser can
-- read lessons but can never forge or delete them.

create table if not exists public.agent_lessons (
  id           uuid primary key default gen_random_uuid(),
  category     text not null,
  lesson       text not null,
  challenge_id text,
  created_at   timestamptz not null default now()
);

alter table public.agent_lessons enable row level security;

drop policy if exists "public can read lessons" on public.agent_lessons;
create policy "public can read lessons"
  on public.agent_lessons for select using (true);

create index if not exists agent_lessons_category_idx
  on public.agent_lessons (category, created_at desc);
