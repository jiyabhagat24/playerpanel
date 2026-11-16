-- Stops a forwarded chat screenshot from being queued as a payment. Run once in the Supabase SQL editor.
-- Forwarded copies are stored as "<player id>/fwd-<id>.<ext>"; any payment created with such a proof is dropped at the door.
create or replace function skip_forwarded_payment() returns trigger language plpgsql as $$
begin
  if new.proof_url like '%/fwd-%' then return null; end if;
  return new;
end $$;

drop trigger if exists a_skip_forwarded_payment on payments;
create trigger a_skip_forwarded_payment before insert on payments for each row execute function skip_forwarded_payment();

-- Optional cleanup of any forwarded screenshot already queued:
-- delete from payments where proof_url like '%/fwd-%' and status = 'pending';
