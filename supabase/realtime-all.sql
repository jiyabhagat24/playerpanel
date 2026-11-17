-- Live panel: every table the panel shows broadcasts its changes, so open screens update without a refresh.
-- Read permissions (row-level security) still decide who receives which changes. Safe to re-run.
do $$
declare t text;
begin
  foreach t in array array['admins','app_settings','audit_logs','bonuses','credits','ledger_entries','merchant_transactions',
    'payment_accounts','payment_verification_logs','players','rake_records','rakeback_calculations','settlements','support_tickets',
    'cashout_payments','cashouts','owed_balances','payments','player_messages','player_signups','settlement_adjustments']
  loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
