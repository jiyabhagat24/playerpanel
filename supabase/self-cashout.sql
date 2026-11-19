-- Cashout payments can now be 'self': the player took the cashout themselves (not paid on our UPI or by another player).
-- It reduces what's pending on the cashout and counts in total cashout. Applied 19 Nov 2026.
alter table cashout_payments drop constraint if exists cashout_payments_kind_check;
alter table cashout_payments add constraint cashout_payments_kind_check check (kind in ('payout', 'buyin', 'self'));
