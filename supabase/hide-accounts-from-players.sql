-- Players no longer see the club's payment accounts; staff send the right UPI in chat. Applied 7 Dec 2026.
-- To undo: create policy accounts_player_read on payment_accounts for select to authenticated
--   using (status = 'active' and current_role_name() = 'player');
drop policy if exists accounts_player_read on payment_accounts;
