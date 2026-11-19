-- Accept rules: a payment to one of our UPI accounts can only be accepted when the bank records (statement) have the
-- same UTR, amount and account. A player-to-player payment (no account of ours) is accepted after the team confirms
-- with the players. Still blocked: the same UTR accepted twice, and one bank record used by two payments. Applied 19 Nov 2026.
create or replace function guard_payment_verify() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from 'verified') then
    if coalesce(btrim(new.utr_reference), '') = '' or coalesce(new.amount, 0) <= 0 then
      raise exception 'Enter the amount and UTR before accepting.'; end if;
    if exists (select 1 from public.payments o where o.id <> new.id and o.status = 'verified'
               and upper(btrim(o.utr_reference)) = upper(btrim(new.utr_reference))) then
      raise exception 'This UTR is already accepted on another payment.'; end if;
    if exists (select 1 from public.merchant_transactions t where upper(t.utr_reference) = upper(btrim(new.utr_reference))
               and t.used_by_payment_id is not null and t.used_by_payment_id <> new.id) then
      raise exception 'This bank record is already used by another payment.'; end if;
    if new.payment_account_id is not null and not exists (
         select 1 from public.merchant_transactions t where upper(t.utr_reference) = upper(btrim(new.utr_reference))
           and t.payment_account_id = new.payment_account_id and t.amount = new.amount) then
      raise exception 'Not in the bank records yet. You can accept it once the day''s statement shows this money.'; end if;
  end if;
  return new;
end $$;
