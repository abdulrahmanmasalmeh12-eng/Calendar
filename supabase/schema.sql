create table if not exists public.assignments (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  source text not null check (source in ('Google Classroom', 'Canvas', 'Personal')),
  title text not null,
  course text not null default '',
  due_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists assignments_user_due_date_idx
  on public.assignments (user_id, due_date);

alter table public.assignments enable row level security;

drop policy if exists "Users can read their own assignments" on public.assignments;
create policy "Users can read their own assignments"
  on public.assignments for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own assignments" on public.assignments;
create policy "Users can add their own assignments"
  on public.assignments for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own assignments" on public.assignments;
create policy "Users can update their own assignments"
  on public.assignments for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own assignments" on public.assignments;
create policy "Users can delete their own assignments"
  on public.assignments for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.assignments to authenticated;
