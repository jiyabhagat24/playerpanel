-- ONE-WAY: permanently deletes every player. Team members, payment accounts, settings and the audit log are kept.
-- Removes: all players, their chat messages, cashouts + cashout payments, freebies/bonuses, sign-up requests,
-- and player Google logins. Player IDs restart at P-1001 (the next ID is worked out from the players table).
-- Run on the live database on 17 Nov 2026. Uploaded chat screenshots are files: empty Storage -> chat-images by hand.
begin;
select set_config('app.allow_delete', '1', true);            -- lets the void-only guards allow deletes in this transaction
alter table public.player_messages disable trigger messages_guard;
delete from public.player_messages;
alter table public.player_messages enable trigger messages_guard;
delete from public.cashout_payments;
delete from public.cashouts;
delete from public.bonuses;
delete from public.player_signups;
delete from public.players;
delete from auth.users where id not in (select auth_user_id from public.admins where auth_user_id is not null);
commit;
