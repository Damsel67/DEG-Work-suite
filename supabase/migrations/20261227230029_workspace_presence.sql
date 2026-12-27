-- Shared Huddle/Pulse status scoped to active workspace membership.
create table public.workspace_presence (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'Available for Collaboration'
    check (status in ('Available for Collaboration', 'Engaged at Work', 'Meal Break', 'Short Break', 'Do Not Disturb', 'Offline')),
  status_expires_at timestamptz,
  checked_in_at timestamptz,
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_presence_recent_idx on public.workspace_presence(workspace_id, last_seen_at desc);
alter table public.workspace_presence enable row level security;
create policy "Workspace members can view presence" on public.workspace_presence
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "Users can create their own workspace presence" on public.workspace_presence
  for insert to authenticated with check (
    user_id = (select auth.uid()) and public.is_workspace_member(workspace_id)
  );
create policy "Users can update their own workspace presence" on public.workspace_presence
  for update to authenticated using (
    user_id = (select auth.uid()) and public.is_workspace_member(workspace_id)
  ) with check (
    user_id = (select auth.uid()) and public.is_workspace_member(workspace_id)
  );
grant select on public.workspace_presence to authenticated;
grant insert (workspace_id, user_id, status, status_expires_at, checked_in_at, last_seen_at, updated_at)
  on public.workspace_presence to authenticated;
grant update (status, status_expires_at, checked_in_at, last_seen_at, updated_at)
  on public.workspace_presence to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'workspace_presence') then
    alter publication supabase_realtime add table public.workspace_presence;
  end if;
end;
$$;

