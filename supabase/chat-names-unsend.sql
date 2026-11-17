-- Chat names for the team (players never see real names) + unsend for chat messages.
-- Applied to the live database on 17 Nov 2026.

-- 1. Each team member has a chat-only name. Real names stay in admins.name (players cannot read that table).
alter table admins add column if not exists chat_name text check (chat_name is null or char_length(btrim(chat_name)) between 1 and 40);
alter table player_messages add column if not exists unsent_at timestamptz;

-- 2. Staff messages are always stamped with the sender's chat name, whatever the browser sent.
create or replace function stamp_staff_chat_name() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sender_role = 'staff' then
    new.sender_name := coalesce((select nullif(btrim(chat_name), '') from admins where auth_user_id = auth.uid() limit 1), '7deuce team');
  end if;
  return new;
end $$;
drop trigger if exists staff_chat_name on player_messages;
create trigger staff_chat_name before insert on player_messages for each row execute function stamp_staff_chat_name();

-- 3. Guard: also allow (a) renaming the sender on staff messages and (b) unsending, but only from the functions below.
create or replace function guard_message_change() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Messages cannot be deleted.'; end if;
  if current_setting('app.chat_admin', true) = 'on' then return new; end if;
  -- Pinning only changes pinned_at: allow it on any kind of message.
  if (new.id, new.player_id, new.sender_role, new.sender_name, new.kind, new.image_path, new.created_at, new.sender_id, new.body, new.original_body, new.edited_at, new.unsent_at)
     is not distinct from (old.id, old.player_id, old.sender_role, old.sender_name, old.kind, old.image_path, old.created_at, old.sender_id, old.body, old.original_body, old.edited_at, old.unsent_at)
  then return new; end if;
  if (new.id, new.player_id, new.sender_role, new.sender_name, new.kind, new.image_path, new.created_at, new.sender_id, new.unsent_at) is distinct from (old.id, old.player_id, old.sender_role, old.sender_name, old.kind, old.image_path, old.created_at, old.sender_id, old.unsent_at) or old.kind <> 'text' then
    raise exception 'Only the text of a message can be edited.'; end if;
  return new;
end $$;

-- 4. A team member sets their own chat name; their earlier messages switch to it too.
create or replace function set_chat_name(p_name text) returns text language plpgsql security definer set search_path = public as $$
declare n text := btrim(p_name);
begin
  if public.current_role_name() not in ('admin','employee') then raise exception 'Team only.'; end if;
  if n is null or char_length(n) not between 2 and 40 then raise exception 'Use 2 to 40 characters.'; end if;
  update admins set chat_name = n where auth_user_id = auth.uid();
  perform set_config('app.chat_admin', 'on', true);
  update player_messages set sender_name = n where sender_role = 'staff' and sender_id = auth.uid();
  return n;
end $$;

-- 5. Unsend: only your own message. The text/image is removed for everyone; a screenshot already sent to
--    the verification queue stays there (it is a payment record).
create or replace function unsend_message(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.chat_admin', 'on', true);
  update player_messages set kind = 'text', body = 'Message unsent', image_path = null, original_body = null, edited_at = null, pinned_at = null, unsent_at = now()
   where id = p_id and sender_id = auth.uid() and unsent_at is null;
  if not found then raise exception 'You can only unsend your own messages.'; end if;
end $$;

-- Unsent messages cannot be edited.
create or replace function edit_message(p_id uuid, p_body text) returns void language plpgsql security definer set search_path = public as $$
declare b text := btrim(p_body);
begin
  if b is null or b = '' or char_length(b) > 1000 then raise exception 'Enter 1 to 1000 characters.'; end if;
  update public.player_messages set original_body = coalesce(original_body, body), body = b, edited_at = now()
   where id = p_id and sender_id = auth.uid() and kind = 'text' and unsent_at is null;
  if not found then raise exception 'You can only edit your own text messages.'; end if;
end $$;

grant execute on function set_chat_name(text), unsend_message(uuid) to authenticated;

-- 6. Existing staff messages: replace real names with the chat name (or "7deuce team").
select set_config('app.chat_admin', 'on', true);
update player_messages m set sender_name = coalesce((select nullif(btrim(a.chat_name), '') from admins a where a.auth_user_id = m.sender_id limit 1), '7deuce team')
 where m.sender_role = 'staff';

-- Make the API see the new functions immediately (fixes "Could not find the function ... in the schema cache").
notify pgrst, 'reload schema';
