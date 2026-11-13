-- Run once in the Supabase SQL editor. (1) Pin chat messages. (2) Let admins remove team members.

-- 1) Pinned chat messages -----------------------------------------------------------------
alter table player_messages add column if not exists pinned_at timestamptz;

create or replace function guard_message_change() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Messages cannot be deleted.'; end if;
  -- Pinning only changes pinned_at: allow it on any kind of message.
  if (new.id, new.player_id, new.sender_role, new.sender_name, new.kind, new.image_path, new.created_at, new.sender_id, new.body, new.original_body, new.edited_at)
     is not distinct from (old.id, old.player_id, old.sender_role, old.sender_name, old.kind, old.image_path, old.created_at, old.sender_id, old.body, old.original_body, old.edited_at)
  then return new; end if;
  if (new.id, new.player_id, new.sender_role, new.sender_name, new.kind, new.image_path, new.created_at, new.sender_id) is distinct from (old.id, old.player_id, old.sender_role, old.sender_name, old.kind, old.image_path, old.created_at, old.sender_id) or old.kind <> 'text' then
    raise exception 'Only the text of a message can be edited.'; end if;
  return new;
end $$;

create or replace function pin_message(p_id uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.current_role_name() not in ('admin','employee') then raise exception 'Staff only.'; end if;
  update player_messages set pinned_at = case when p_pinned then now() else null end where id = p_id;
  if not found then raise exception 'Message not found.'; end if;
end $$;

-- 2) Remove team members ------------------------------------------------------------------
alter table admins add column if not exists removed_at timestamptz;

-- Deletes the login and the admin row. If history (credits, audit log) still points at the row,
-- the row is kept as a removed, disabled record with its email freed so the address can be added again.
create or replace function delete_admin(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid; r admins; me uuid;
begin
  if public.current_role_name() <> 'admin' then raise exception 'Admins only.'; end if;
  select * into r from admins where id = p_id and removed_at is null for update;
  if not found then raise exception 'Team member not found.'; end if;
  select id into me from admins where auth_user_id = auth.uid();
  if r.id = me then raise exception 'You cannot remove yourself.'; end if;
  if r.role = 'admin' and r.status = 'active'
     and (select count(*) from admins where role = 'admin' and status = 'active' and removed_at is null) <= 1 then
    raise exception 'You cannot remove the last active admin.'; end if;
  uid := r.auth_user_id;
  begin
    delete from admins where id = p_id;
  exception when foreign_key_violation then
    update admins set removed_at = now(), status = 'disabled', auth_user_id = null,
      email = 'removed-' || p_id || '@removed.invalid' where id = p_id;
  end;
  if uid is not null then delete from auth.users where id = uid; end if;
  insert into audit_logs (actor_id, entity, entity_id, action, new_value)
    values (me, 'admin', p_id::text, 'removed', to_jsonb(r.name));
end $$;
