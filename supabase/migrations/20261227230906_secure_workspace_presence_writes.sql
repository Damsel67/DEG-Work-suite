-- Keep presence timestamps server-authored so clients cannot spoof online state.
revoke all on public.workspace_presence from authenticated;
revoke insert (workspace_id, user_id, status, status_expires_at, checked_in_at, last_seen_at, updated_at)
  on public.workspace_presence from authenticated;
revoke update (status, status_expires_at, checked_in_at, last_seen_at, updated_at)
  on public.workspace_presence from authenticated;
grant select on public.workspace_presence to authenticated;

create or replace function public.heartbeat_workspace_presence(target_workspace_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  insert into public.workspace_presence(workspace_id, user_id)
    values (target_workspace_id, current_user_id)
  on conflict (workspace_id, user_id) do update
    set last_seen_at = now(), updated_at = now();
end;
$$;
revoke all on function public.heartbeat_workspace_presence(uuid) from public, anon;
grant execute on function public.heartbeat_workspace_presence(uuid) to authenticated;

create or replace function public.save_workspace_presence(
  target_workspace_id uuid,
  target_status text,
  target_status_expires_at timestamptz,
  target_checked_in_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  if target_status not in ('Available for Collaboration', 'Engaged at Work', 'Meal Break', 'Short Break', 'Do Not Disturb', 'Offline')
     or (target_status_expires_at is not null and target_status_expires_at > now() + interval '1 day')
     or (target_checked_in_at is not null and target_checked_in_at > now()) then
    raise exception 'Invalid workspace presence values' using errcode = '22023';
  end if;
  insert into public.workspace_presence(workspace_id, user_id, status, status_expires_at, checked_in_at)
    values (target_workspace_id, current_user_id, target_status, target_status_expires_at, target_checked_in_at)
  on conflict (workspace_id, user_id) do update set
    status = excluded.status,
    status_expires_at = excluded.status_expires_at,
    checked_in_at = excluded.checked_in_at,
    last_seen_at = now(),
    updated_at = now();
end;
$$;
revoke all on function public.save_workspace_presence(uuid, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.save_workspace_presence(uuid, text, timestamptz, timestamptz) to authenticated;

