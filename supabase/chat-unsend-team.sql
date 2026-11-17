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
notify pgrst, 'reload schema';
