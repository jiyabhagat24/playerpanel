-- Player-to-player payments: the receiving player has 24 hours to say "not received". If they say nothing, the
-- payment counts as confirmed (no job needed: anything still pending after 24h is treated as confirmed). Applied 18 Nov 2026.
create or replace function confirm_transfer(p_id uuid, p_received boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := public.my_player_id();
begin
  if pid is null then raise exception 'Not an approved player.'; end if;
  if not p_received and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'Tell us what happened.'; end if;
  perform set_config('app.receiver', 'on', true);
  update cashout_payments cp set receiver_status = case when p_received then 'confirmed' else 'disputed' end,
         receiver_note = nullif(btrim(coalesce(p_note, '')), ''), receiver_at = now()
    from cashouts c
   where cp.id = p_id and c.id = cp.cashout_id and c.player_id = pid and cp.kind = 'buyin'
     and cp.voided_at is null and cp.receiver_status = 'pending' and cp.created_at > now() - interval '24 hours';
  if not found then raise exception 'This payment was confirmed automatically after 24 hours. Message the team if something is wrong.'; end if;
end $$;

-- Same list as before, but anything waiting more than 24 hours is reported as confirmed.
create or replace function my_transfers() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'amount', cp.amount, 'from', fp.name, 'ref', cp.reference,
        'at', cp.created_at, 'status', case when cp.receiver_status = 'pending' and cp.created_at <= now() - interval '24 hours' then 'confirmed' else cp.receiver_status end,
        'auto', cp.receiver_status = 'pending' and cp.created_at <= now() - interval '24 hours') order by cp.created_at desc)
      from cashout_payments cp join cashouts c on c.id = cp.cashout_id left join players fp on fp.id = cp.from_player_id
      where c.player_id = public.my_player_id() and cp.kind = 'buyin' and cp.voided_at is null and cp.created_at > now() - interval '30 days'), '[]'),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'amount', cp.amount, 'ref', cp.reference,
        'at', cp.created_at, 'status', case when cp.receiver_status = 'pending' and cp.created_at <= now() - interval '24 hours' then 'confirmed' else cp.receiver_status end) order by cp.created_at desc)
      from cashout_payments cp where cp.from_player_id = public.my_player_id() and cp.kind = 'buyin' and cp.voided_at is null
        and cp.created_at > now() - interval '30 days'), '[]'));
$$;
notify pgrst, 'reload schema';
