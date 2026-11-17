-- Player-to-player payments. The paying player records "I paid this UPI"; the panel attaches it to the open cashout
-- for that UPI; the receiving player confirms (or says not received). Applied 17 Nov 2026.

-- 1. Receiver confirmation on buy-ins paid straight to a cashing-out player.
alter table cashout_payments add column if not exists receiver_status text check (receiver_status in ('pending', 'confirmed', 'disputed'));
alter table cashout_payments add column if not exists receiver_note text;
alter table cashout_payments add column if not exists receiver_at timestamptz;

-- Every buy-in to a cashout that belongs to a registered player waits for that player's confirmation.
create or replace function set_receiver_pending() returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind = 'buyin' and exists (select 1 from cashouts c where c.id = new.cashout_id and c.player_id is not null) then
    new.receiver_status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists cashout_payments_receiver on cashout_payments;
create trigger cashout_payments_receiver before insert on cashout_payments for each row execute function set_receiver_pending();

-- The record is void-only; the receiver's answer is the one other change allowed, and only through confirm_transfer().
create or replace function void_only() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and current_setting('app.receiver', true) = 'on' then return new; end if;
  if tg_op = 'DELETE' then
    if current_setting('app.allow_delete', true) = '1' then return old; end if;
    raise exception 'Records cannot be deleted. Void them instead.'; end if;
  if old.voided_at is not null then raise exception 'Already voided.'; end if;
  if new.voided_at is null or nullif(btrim(coalesce(new.void_reason, '')), '') is null then raise exception 'A void needs a reason.'; end if;
  if tg_table_name = 'bonuses' then
    if (new.id, new.player_id, new.kind, new.amount, new.note, new.given_at) is distinct from (old.id, old.player_id, old.kind, old.amount, old.note, old.given_at) then raise exception 'Only voiding is allowed.'; end if;
  elsif (new.id, new.cashout_id, new.kind, new.amount, new.reference, new.proof_path, new.created_at) is distinct from (old.id, old.cashout_id, old.kind, old.amount, old.reference, old.proof_path, old.created_at) then raise exception 'Only voiding is allowed.'; end if;
  return new;
end $$;

-- 2. Paying player records the payment against the open cashout for the UPI they paid.
create or replace function record_player_transfer(p_upi text, p_amount numeric, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := public.my_player_id(); cid uuid; u text := lower(btrim(coalesce(p_upi, '')));
begin
  if pid is null then raise exception 'Not an approved player.'; end if;
  if u = '' then raise exception 'Enter the UPI ID you paid.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount you paid.'; end if;
  if char_length(coalesce(p_ref, '')) > 40 then raise exception 'UTR is too long.'; end if;
  select c.id into cid from cashouts c
   where c.status = 'open' and lower(btrim(c.upi_id)) = u and c.player_id is distinct from pid
   order by c.created_at limit 1;
  if cid is null then raise exception 'No open cashout uses this UPI. Check the UPI ID, or ask the team.'; end if;
  insert into cashout_payments (cashout_id, kind, amount, from_player_id, reference)
  values (cid, 'buyin', round(p_amount, 2), pid, nullif(btrim(coalesce(p_ref, '')), ''));
end $$;

-- 3. Receiving player answers: received or not.
create or replace function confirm_transfer(p_id uuid, p_received boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := public.my_player_id();
begin
  if pid is null then raise exception 'Not an approved player.'; end if;
  if not p_received and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'Tell us what happened (e.g. nothing arrived, wrong amount).'; end if;
  perform set_config('app.receiver', 'on', true);
  update cashout_payments cp set receiver_status = case when p_received then 'confirmed' else 'disputed' end,
         receiver_note = nullif(btrim(coalesce(p_note, '')), ''), receiver_at = now()
    from cashouts c
   where cp.id = p_id and c.id = cp.cashout_id and c.player_id = pid and cp.kind = 'buyin'
     and cp.voided_at is null and cp.receiver_status = 'pending';
  if not found then raise exception 'Nothing to confirm here.'; end if;
end $$;

-- 4. A player's own transfers: money others say they sent you, and payments you recorded.
create or replace function my_transfers() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'amount', cp.amount, 'from', fp.name, 'ref', cp.reference,
        'at', cp.created_at, 'status', cp.receiver_status) order by cp.created_at desc)
      from cashout_payments cp join cashouts c on c.id = cp.cashout_id left join players fp on fp.id = cp.from_player_id
      where c.player_id = public.my_player_id() and cp.kind = 'buyin' and cp.voided_at is null and cp.created_at > now() - interval '30 days'), '[]'),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'amount', cp.amount, 'ref', cp.reference,
        'at', cp.created_at, 'status', cp.receiver_status) order by cp.created_at desc)
      from cashout_payments cp where cp.from_player_id = public.my_player_id() and cp.kind = 'buyin' and cp.voided_at is null
        and cp.created_at > now() - interval '30 days'), '[]'));
$$;
grant execute on function record_player_transfer(text, numeric, text), confirm_transfer(uuid, boolean, text), my_transfers() to authenticated;

-- 5. Notifications: ask the receiver; alert the team if they say not received.
drop trigger if exists push_on_transfer on cashout_payments;
create trigger push_on_transfer after insert on cashout_payments for each row when (new.receiver_status = 'pending') execute function notify_push();
drop trigger if exists push_on_transfer_reply on cashout_payments;
create trigger push_on_transfer_reply after update of receiver_status on cashout_payments for each row
  when (new.receiver_status = 'disputed' and old.receiver_status is distinct from 'disputed') execute function notify_push();
notify pgrst, 'reload schema';
