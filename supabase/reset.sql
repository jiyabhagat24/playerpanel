-- DESTRUCTIVE: permanently deletes the Player Panel tables, functions and data listed below.
-- Run this once in the Supabase SQL editor, then run schema.sql. Only objects named here are touched.
begin;

drop table if exists
  public.settlement_advance_allocations, public.settlement_payouts, public.weekly_settlements,
  public.player_advances, public.rake_records, public.settlement_periods, public.player_rakeback_rates,
  public.ledger_entries, public.verification_logs, public.player_activity, public.support_tickets,
  public.payments, public.upi_transactions, public.payment_accounts,
  -- tables from ops-panel/supabase/schema.sql
  public.payment_verification_logs, public.merchant_transactions, public.credits, public.settlements,
  public.rakeback_calculations, public.audit_logs,
  public.players, public.admins
cascade;

drop function if exists public.panel_reject_history_change() cascade;
drop function if exists public.panel_check_week_input() cascade;
drop function if exists public.panel_post_advance() cascade;
drop function if exists public.panel_post_deposit() cascade;
drop function if exists public.panel_protect_linked_upi() cascade;
drop function if exists public.panel_preview_settlement(text, date) cascade;
drop function if exists public.panel_approve_settlement(text, date, uuid) cascade;
drop function if exists public.panel_record_payout(bigint, text, uuid) cascade;
drop function if exists public.panel_reverse_entry(bigint, text, uuid) cascade;
drop function if exists public.block_mutation() cascade;
drop function if exists public.lock_calc() cascade;
drop function if exists public.current_role_name() cascade;

drop type if exists public.admin_role, public.payment_status, public.calc_status cascade;

drop policy if exists proofs_rw on storage.objects;

commit;

-- Should return no rows:
select tablename from pg_tables where schemaname = 'public';
