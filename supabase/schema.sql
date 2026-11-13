-- Player Ops Panel schema. Paste into Supabase SQL editor (project okqfluvcwcuugmrlwvyx) and run.
-- Internal record-keeping only. Screenshots are evidence; verification relies on merchant_transactions.

create extension if not exists pgcrypto;

create type admin_role as enum ('super_admin','payment_verifier','settlement_manager','support','viewer');
create type payment_status as enum ('pending','under_review','verified','rejected','duplicate','mismatch');
create type calc_status as enum ('pending','under_review','approved','settled');

create table admins (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null, email text not null unique,
  role admin_role not null default 'viewer',
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  player_code text not null unique,
  name text not null, instagram_username text not null, phone text,
  clubgg_id text, rakeback_percentage numeric(5,2) not null default 0 check (rakeback_percentage between 0 and 100),
  status text not null default 'active' check (status in ('active','inactive')),
  notes text, created_at timestamptz not null default now()
);

create table payment_accounts (
  id uuid primary key default gen_random_uuid(),
  account_name text not null, payment_identifier text not null unique,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);

-- Authorized merchant/bank transaction records. The source of truth for verification.
create table merchant_transactions (
  id uuid primary key default gen_random_uuid(),
  payment_account_id uuid references payment_accounts(id),
  utr_reference text not null unique, amount numeric(12,2) not null check (amount > 0),
  txn_timestamp timestamptz not null, used_by_payment_id uuid,
  created_at timestamptz not null default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id),
  payment_account_id uuid references payment_accounts(id),
  amount numeric(12,2) not null check (amount > 0),
  utr_reference text not null, payment_timestamp timestamptz not null,
  proof_url text, status payment_status not null default 'pending',
  verified_by uuid references admins(id), verified_at timestamptz, rejection_reason text,
  created_at timestamptz not null default now()
);
-- A reference can back at most one verified payment (no double verification / reuse).
create unique index payments_one_verified_utr on payments (upper(utr_reference)) where status = 'verified';
alter table merchant_transactions add constraint mt_used_by foreign key (used_by_payment_id) references payments(id);

create table payment_verification_logs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id),
  admin_id uuid references admins(id), action text not null, reason text,
  "timestamp" timestamptz not null default now()
);

create table rake_records (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id),
  period_start date not null, period_end date not null,
  rake_amount numeric(12,2) not null check (rake_amount >= 0),
  created_at timestamptz not null default now(),
  unique (player_id, period_start)
);

create table credits (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id),
  amount numeric(12,2) not null check (amount > 0), date date not null default current_date,
  reason text, status text not null default 'approved' check (status in ('pending','approved','rejected')),
  approved_by uuid references admins(id), notes text,
  created_at timestamptz not null default now()
);

-- Gross rakeback and credits are stored separately. Rows are never edited after approval; use adjustments.
create table rakeback_calculations (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id),
  period_start date not null, period_end date not null,
  rake_amount numeric(12,2) not null, rakeback_percentage numeric(5,2) not null,
  gross_rakeback numeric(12,2) not null, credit_amount numeric(12,2) not null default 0,
  net_settlement numeric(12,2) not null,
  status calc_status not null default 'pending', calculated_at timestamptz not null default now(),
  unique (player_id, period_start),
  check (net_settlement = gross_rakeback - credit_amount)
);

create table settlements (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id),
  rakeback_calculation_id uuid not null unique references rakeback_calculations(id), -- cannot settle twice
  amount numeric(12,2) not null, status calc_status not null default 'approved',
  approved_by uuid references admins(id), settled_at timestamptz
);

create table ledger_entries (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references players(id),
  type text not null check (type in ('deposit','verified_payment','credit','rake','gross_rakeback','settlement','adjustment')),
  amount numeric(12,2) not null, reference_id uuid, description text,
  created_by uuid references admins(id), created_at timestamptz not null default now()
);

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique default ('T-' || lpad((floor(random()*90000)+10000)::text,5,'0')),
  player_id uuid references players(id), subject text not null, description text,
  category text default 'general',
  status text not null default 'open' check (status in ('open','in_progress','waiting','resolved')),
  assigned_to uuid references admins(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references admins(id), entity text not null, entity_id uuid,
  action text not null, old_value jsonb, new_value jsonb, reason text,
  created_at timestamptz not null default now()
);

-- Ledger and audit log are append-only.
create function block_mutation() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger ledger_immutable before update or delete on ledger_entries for each row execute function block_mutation();
create trigger audit_immutable before update or delete on audit_logs for each row execute function block_mutation();
create trigger verlog_immutable before update or delete on payment_verification_logs for each row execute function block_mutation();

-- Approved calculations cannot be edited silently.
create function lock_calc() returns trigger language plpgsql as $$
begin
  if old.status in ('approved','settled') and (new.rake_amount,new.rakeback_percentage,new.gross_rakeback,new.credit_amount,new.net_settlement)
     is distinct from (old.rake_amount,old.rakeback_percentage,old.gross_rakeback,old.credit_amount,old.net_settlement)
  then raise exception 'Approved calculation is locked; record an adjustment instead'; end if;
  return new;
end $$;
create trigger calc_lock before update on rakeback_calculations for each row execute function lock_calc();

-- Role helper + RLS
create function current_role_name() returns admin_role language sql stable security definer set search_path = public as
$$ select role from admins where auth_user_id = auth.uid() and status = 'active' $$;

do $$
declare t text;
begin
  foreach t in array array['admins','players','payment_accounts','merchant_transactions','payments','payment_verification_logs','rake_records','credits','rakeback_calculations','settlements','ledger_entries','support_tickets','audit_logs']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "%s_read" on %I for select to authenticated using (current_role_name() is not null)', t, t);
  end loop;
end $$;

-- Write policies by role
create policy players_write on players for all to authenticated using (current_role_name() in ('super_admin','support')) with check (current_role_name() in ('super_admin','support'));
create policy tickets_write on support_tickets for all to authenticated using (current_role_name() in ('super_admin','support')) with check (current_role_name() in ('super_admin','support'));
create policy payments_insert on payments for insert to authenticated with check (current_role_name() in ('super_admin','payment_verifier','support'));
create policy payments_update on payments for update to authenticated using (current_role_name() in ('super_admin','payment_verifier')) with check (current_role_name() in ('super_admin','payment_verifier'));
create policy mt_write on merchant_transactions for all to authenticated using (current_role_name() in ('super_admin','payment_verifier')) with check (current_role_name() in ('super_admin','payment_verifier'));
create policy credits_write on credits for all to authenticated using (current_role_name() in ('super_admin','settlement_manager')) with check (current_role_name() in ('super_admin','settlement_manager'));
create policy rake_write on rake_records for all to authenticated using (current_role_name() in ('super_admin','settlement_manager')) with check (current_role_name() in ('super_admin','settlement_manager'));
create policy calc_write on rakeback_calculations for all to authenticated using (current_role_name() in ('super_admin','settlement_manager')) with check (current_role_name() in ('super_admin','settlement_manager'));
create policy settle_write on settlements for all to authenticated using (current_role_name() in ('super_admin','settlement_manager')) with check (current_role_name() in ('super_admin','settlement_manager'));
create policy ledger_insert on ledger_entries for insert to authenticated with check (current_role_name() in ('super_admin','payment_verifier','settlement_manager'));
create policy audit_insert on audit_logs for insert to authenticated with check (current_role_name() is not null);
create policy verlog_insert on payment_verification_logs for insert to authenticated with check (current_role_name() in ('super_admin','payment_verifier'));
create policy admins_write on admins for all to authenticated using (current_role_name() = 'super_admin') with check (current_role_name() = 'super_admin');
create policy accounts_write on payment_accounts for all to authenticated using (current_role_name() = 'super_admin') with check (current_role_name() = 'super_admin');

-- Private bucket for payment proofs
insert into storage.buckets (id, name, public) values ('payment-proofs','payment-proofs',false) on conflict do nothing;
create policy proofs_rw on storage.objects for all to authenticated
  using (bucket_id = 'payment-proofs' and current_role_name() is not null)
  with check (bucket_id = 'payment-proofs' and current_role_name() is not null);
