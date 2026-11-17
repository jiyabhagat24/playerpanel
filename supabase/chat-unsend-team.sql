-- Any team member can unsend any team message (earlier ones too, whoever sent them).
-- Players can still unsend only their own messages. Safe to re-run.
create or replace function unsend_message(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.chat_admin', 'on', true);
  update player_messages set kind = 'text', body = 'Message unsent', image_path = null, original_body = null, edited_at = null, pinned_at = null, unsent_at = now()
   where id = p_id and unsent_at is null
     and (sender_id = auth.uid() or (sender_role = 'staff' and public.current_role_name() in ('admin','employee')));
  if not found then raise exception 'You can only unsend your own messages.'; end if;
end $$;
-- Unsent messages vanish: they no longer count as "player waiting for a reply" in the sidebar badge.
create or replace function chat_waiting_count() returns integer language sql stable set search_path = public as $$
  select count(*)::int from (
    select distinct on (player_id) player_id, sender_role from public.player_messages where unsent_at is null order by player_id, created_at desc
  ) t where sender_role = 'player'
$$;
notify pgrst, 'reload schema';
