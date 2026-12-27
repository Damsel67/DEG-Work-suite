-- Persistent, workspace-scoped Huddle direct and group conversations.
create table public.huddle_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('direct', 'group')),
  title text,
  direct_key text,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'direct' and direct_key is not null and title is null)
    or (kind = 'group' and direct_key is null and char_length(trim(coalesce(title, ''))) between 1 and 100))
);

create unique index huddle_conversations_direct_unique
  on public.huddle_conversations(workspace_id, direct_key) where kind = 'direct';
create unique index huddle_conversations_request_unique
  on public.huddle_conversations(workspace_id, created_by, request_key);
create index huddle_conversations_workspace_updated_idx
  on public.huddle_conversations(workspace_id, updated_at desc);

create table public.huddle_conversation_members (
  conversation_id uuid not null references public.huddle_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index huddle_conversation_members_user_idx on public.huddle_conversation_members(user_id, conversation_id);

create table public.huddle_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.huddle_conversations(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index huddle_messages_conversation_created_idx on public.huddle_messages(conversation_id, created_at);

create or replace function public.is_huddle_conversation_member(target_conversation_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.huddle_conversation_members cm
    join public.huddle_conversations c on c.id = cm.conversation_id
    where cm.conversation_id = target_conversation_id
      and cm.user_id = (select auth.uid())
      and public.is_workspace_member(c.workspace_id)
  );
$$;
revoke all on function public.is_huddle_conversation_member(uuid) from public, anon;
grant execute on function public.is_huddle_conversation_member(uuid) to authenticated;

create or replace function public.list_huddle_workspace_members(target_workspace_id uuid)
returns table(user_id uuid, display_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  return query
    select wm.user_id,
      coalesce(nullif(trim(up.full_name), ''), 'Workspace member')::text
    from public.workspace_members wm
    left join public.user_profiles up on up.user_id = wm.user_id
    where wm.workspace_id = target_workspace_id
    order by coalesce(nullif(trim(up.full_name), ''), 'Workspace member'), wm.user_id;
end;
$$;
revoke all on function public.list_huddle_workspace_members(uuid) from public, anon;
grant execute on function public.list_huddle_workspace_members(uuid) to authenticated;

create or replace function public.create_huddle_conversation(
  target_workspace_id uuid,
  participant_ids uuid[],
  conversation_kind text,
  conversation_title text,
  request_id uuid
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
  normalized_ids uuid[];
  pair_key text;
  conversation_id uuid;
  member_count integer;
  existing_ids uuid[];
begin
  if current_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  if conversation_kind not in ('direct', 'group') or request_id is null then
    raise exception 'Invalid conversation details' using errcode = '22023';
  end if;

  select array_agg(distinct uid order by uid) into normalized_ids
  from unnest(coalesce(participant_ids, '{}'::uuid[]) || array[current_user_id]) as requested(uid)
  where uid is not null;
  member_count := coalesce(cardinality(normalized_ids), 0);
  if member_count < 2 or member_count > 100
     or (conversation_kind = 'direct' and member_count <> 2)
     or (conversation_kind = 'group' and char_length(trim(coalesce(conversation_title, ''))) not between 1 and 100) then
    raise exception 'Invalid conversation participants or title' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(normalized_ids) requested(uid)
    where not exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = target_workspace_id and wm.user_id = requested.uid
    )
  ) then raise exception 'All participants must belong to this workspace' using errcode = '42501'; end if;

  if conversation_kind = 'direct' then
    pair_key := normalized_ids[1]::text || ':' || normalized_ids[2]::text;
  end if;
  insert into public.huddle_conversations(workspace_id, kind, title, direct_key, created_by, request_key)
    values (target_workspace_id, conversation_kind,
      case when conversation_kind = 'group' then trim(conversation_title) else null end,
      pair_key, current_user_id, request_id)
    on conflict do nothing
    returning id into conversation_id;

  if conversation_id is null then
    if conversation_kind = 'direct' then
      select c.id into conversation_id from public.huddle_conversations c
      where c.workspace_id = target_workspace_id and c.kind = 'direct' and c.direct_key = pair_key;
    else
      select c.id into conversation_id from public.huddle_conversations c
      where c.workspace_id = target_workspace_id and c.created_by = current_user_id and c.request_key = request_id;
    end if;
    if conversation_id is null then raise exception 'Could not create conversation'; end if;
    select array_agg(cm.user_id order by cm.user_id) into existing_ids
    from public.huddle_conversation_members cm where cm.conversation_id = conversation_id;
    if existing_ids is distinct from normalized_ids then
      raise exception 'Request key was already used for another conversation' using errcode = '22023';
    end if;
    return conversation_id;
  end if;

  insert into public.huddle_conversation_members(conversation_id, user_id)
    select conversation_id, uid from unnest(normalized_ids) requested(uid)
    on conflict do nothing;
  return conversation_id;
end;
$$;
revoke all on function public.create_huddle_conversation(uuid, uuid[], text, text, uuid) from public, anon;
grant execute on function public.create_huddle_conversation(uuid, uuid[], text, text, uuid) to authenticated;

create or replace function public.touch_huddle_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.huddle_conversations set updated_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;
create trigger huddle_message_touch_conversation after insert on public.huddle_messages
  for each row execute function public.touch_huddle_conversation();

alter table public.huddle_conversations enable row level security;
alter table public.huddle_conversation_members enable row level security;
alter table public.huddle_messages enable row level security;
create policy "Participants can read Huddle conversations" on public.huddle_conversations
  for select to authenticated using (public.is_huddle_conversation_member(id));
create policy "Participants can read Huddle conversation members" on public.huddle_conversation_members
  for select to authenticated using (public.is_huddle_conversation_member(conversation_id));
create policy "Participants can read Huddle messages" on public.huddle_messages
  for select to authenticated using (public.is_huddle_conversation_member(conversation_id));
create policy "Participants can send Huddle messages" on public.huddle_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and public.is_huddle_conversation_member(conversation_id)
  );
create policy "Senders can edit their Huddle messages" on public.huddle_messages
  for update to authenticated using (
    sender_id = (select auth.uid()) and public.is_huddle_conversation_member(conversation_id)
  ) with check (
    sender_id = (select auth.uid()) and public.is_huddle_conversation_member(conversation_id)
  );
create policy "Senders can delete their Huddle messages" on public.huddle_messages
  for delete to authenticated using (
    sender_id = (select auth.uid()) and public.is_huddle_conversation_member(conversation_id)
  );
grant select on public.huddle_conversations, public.huddle_conversation_members to authenticated;
grant select, insert, delete on public.huddle_messages to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'huddle_messages') then
      alter publication supabase_realtime add table public.huddle_messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'huddle_conversations') then
      alter publication supabase_realtime add table public.huddle_conversations;
    end if;
  end if;
end;
$$;

