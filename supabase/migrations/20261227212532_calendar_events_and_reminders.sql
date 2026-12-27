-- Calendar event storage and private calendar subscription feeds.
-- Applied to the connected Supabase project as migration calendar_events_and_reminders.

alter table public.tasks
  add column if not exists due_at timestamptz,
  add column if not exists reminder_offsets_minutes smallint[] not null default array[1440, 60]::smallint[];

alter table public.tasks
  drop constraint if exists tasks_reminder_offsets_minutes_check;
alter table public.tasks
  add constraint tasks_reminder_offsets_minutes_check
  check (
    cardinality(reminder_offsets_minutes) <= 5
    and 0 < all (reminder_offsets_minutes)
    and 40320 >= all (reminder_offsets_minutes)
  );

create index if not exists tasks_workspace_due_idx
  on public.tasks (project_id, due_at)
  where due_at is not null and not is_completed;
grant update (due_at, reminder_offsets_minutes) on public.tasks to authenticated;

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  event_type text not null default 'meeting' check (event_type in ('meeting', 'live_event')),
  start_at timestamptz not null,
  end_at timestamptz not null,
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 100),
  reminder_offsets_minutes smallint[] not null default array[15]::smallint[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (
    cardinality(reminder_offsets_minutes) <= 5
    and 0 <= all (reminder_offsets_minutes)
    and 40320 >= all (reminder_offsets_minutes)
  )
);

create index if not exists calendar_events_workspace_start_idx
  on public.calendar_events (workspace_id, start_at);
create index if not exists calendar_events_creator_start_idx
  on public.calendar_events (created_by, start_at);

alter table public.calendar_events enable row level security;

create policy "Workspace members can view calendar events" on public.calendar_events
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can create their calendar events" on public.calendar_events
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

create policy "Creators can update their calendar events" on public.calendar_events
  for update to authenticated
  using (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id));

create policy "Creators can delete their calendar events" on public.calendar_events
  for delete to authenticated
  using (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id));

grant select, insert, update, delete on public.calendar_events to authenticated;

create table if not exists public.workspace_reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  remind_at timestamptz not null,
  reminder_offsets_minutes smallint[] not null default array[15]::smallint[],
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    cardinality(reminder_offsets_minutes) <= 5
    and 0 <= all (reminder_offsets_minutes)
    and 40320 >= all (reminder_offsets_minutes)
  )
);

create index if not exists workspace_reminders_workspace_time_idx
  on public.workspace_reminders (workspace_id, remind_at)
  where completed_at is null;

alter table public.workspace_reminders enable row level security;

create policy "Workspace members can view reminders" on public.workspace_reminders
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "Workspace members can create their reminders" on public.workspace_reminders
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.is_workspace_member(workspace_id)
  );

create policy "Creators can update their reminders" on public.workspace_reminders
  for update to authenticated
  using (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id));

create policy "Creators can delete their reminders" on public.workspace_reminders
  for delete to authenticated
  using (created_by = (select auth.uid()) and public.is_workspace_member(workspace_id));

grant select, insert, update, delete on public.workspace_reminders to authenticated;

-- The raw feed secret is never stored. Only its SHA-256 hash is kept here.
-- This table is accessed by server code with the service-role key only.
create table if not exists public.calendar_feed_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists calendar_feed_tokens_active_user_idx
  on public.calendar_feed_tokens (user_id, created_at desc)
  where revoked_at is null;
create unique index if not exists calendar_feed_tokens_one_active_per_user_idx
  on public.calendar_feed_tokens (user_id)
  where revoked_at is null;

alter table public.calendar_feed_tokens enable row level security;
revoke all on public.calendar_feed_tokens from public, anon, authenticated;
grant all on public.calendar_feed_tokens to service_role;
