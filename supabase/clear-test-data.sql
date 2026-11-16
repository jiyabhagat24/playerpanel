-- ONE-WAY: erases all test data so the panel starts clean. There is no undo. Take a backup first
-- (Supabase dashboard -> Database -> Backups, or export the tables you care about).
--
-- KEEPS:  the team (admins table) and their Google sign-ins, plus the settings row (default rakeback %, tolerance).
-- ERASES: players, player requests, payments and verification logs, bank records, cashouts and their payments,
--         credits, rake, rakeback calculations, settlements, adjustments, owed balances, freebies, ledger,
--         audit log, chat messages, support tickets, payment accounts (UPI list), deleted-records log,
--         player sign-in accounts, and the removed or old admin rows (such as jiyagbms@gmail.com).
-- Player IDs start again at P-1001 because the next ID is worked out from the players table, which is now empty.
begin;

-- Every table in public except the team and the settings row. TRUNCATE skips the row-level "no delete" rules.
do $$
declare t text;
begin
  for t in select tablename from pg_tables
           where schemaname = 'public' and tablename not in ('admins', 'app_settings')
  loop
    execute format('truncate table public.%I restart identity cascade', t);
  end loop;
end $$;

-- Old or removed team rows (nothing points at them any more).
delete from public.admins where removed_at is not null or lower(email) = 'jiyagbms@gmail.com';

-- Player sign-in accounts: every login that is not a team member's.
delete from auth.users
where id not in (select auth_user_id from public.admins where auth_user_id is not null);

commit;

-- Check: team kept (8 rows), everything else empty.
select 'admins' as tbl, count(*) from public.admins
union all select 'players', count(*) from public.players
union all select 'payments', count(*) from public.payments
union all select 'ledger_entries', count(*) from public.ledger_entries
union all select 'audit_logs', count(*) from public.audit_logs
union all select 'payment_accounts', count(*) from public.payment_accounts;

-- NOT covered by SQL: uploaded files (payment proofs and chat screenshots).
-- Empty them in the dashboard: Storage -> each bucket -> select all -> Delete.
