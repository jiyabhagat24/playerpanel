-- Chat names are set once per team member: by the member themself (only while it is still blank),
-- or by an admin in Settings → Team (any time). The name is used for ALL of that member's messages, old and new.
-- Run after chat-names-unsend.sql. Safe to re-run.
create or replace function set_member_chat_name(p_admin uuid, p_name text) returns text language plpgsql security definer set search_path = public as $$
declare n text := btrim(p_name); t admins%rowtype;
begin
  select * into t from admins where id = p_admin;
  if not found then raise exception 'Team member not found.'; end if;
  if n is null or char_length(n) not between 2 and 40 then raise exception 'Use 2 to 40 characters.'; end if;
  if public.current_role_name() = 'admin' then null;                                    -- admins can set or change anyone's
  elsif t.auth_user_id = auth.uid() and coalesce(btrim(t.chat_name), '') = '' then null; -- you can set your own once
  elsif t.auth_user_id = auth.uid() then raise exception 'Your chat name is already set. Ask an admin to change it in Settings.';
  else raise exception 'Only admins can set other people''s chat names.'; end if;
  update admins set chat_name = n where id = p_admin;
  perform set_config('app.chat_admin', 'on', true);
  update player_messages set sender_name = n where sender_role = 'staff' and sender_id = t.auth_user_id;
  return n;
end $$;
grant execute on function set_member_chat_name(uuid, text) to authenticated;

-- The old self-service rename (from the Chat page) is retired.
drop function if exists set_chat_name(text);
notify pgrst, 'reload schema';
