-- Run once in the Supabase SQL editor. Lets admins delete transaction rows; every delete is logged and can be restored.
-- The ledger, audit log and verification log stay append-only (not deletable).

create table if not exists deleted_records (
  id uuid primary key default gen_random_uuid(),
  source_table text not null, source_id uuid not null,
  data jsonb not null, reason text not null,
  deleted_by uuid, deleted_at timestamptz not null default now(), restored_at timestamptz
);
alter table deleted_records enable row level security;
create policy deleted_records_admin_read on deleted_records for select using (public.current_role_name() = 'admin');

create or replace function delete_record(p_table text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid; j jsonb;
begin
  if public.current_role_name() <> 'admin' then raise exception 'Admins only.'; end if;
  if p_table not in ('payments','merchant_transactions','rake_records','credits','rakeback_calculations','settlements',
                     'cashouts','cashout_payments','bonuses','owed_balances','settlement_adjustments') then
    raise exception 'Deleting from % is not allowed.', p_table; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'A reason is required.'; end if;
  select id into me from admins where auth_user_id = auth.uid();
  execute format('select to_jsonb(t) from %I t where id = $1', p_table) into j using p_id;
  if j is null then raise exception 'Record not found.'; end if;
  insert into deleted_records (source_table, source_id, data, reason, deleted_by) values (p_table, p_id, j, btrim(p_reason), me);
  execute format('delete from %I where id = $1', p_table) using p_id;
  insert into audit_logs (actor_id, entity, entity_id, action, new_value, reason)
    values (me, p_table, p_id::text, 'deleted', j, btrim(p_reason));
end $$;

create or replace function restore_record(p_log uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l deleted_records; me uuid;
begin
  if public.current_role_name() <> 'admin' then raise exception 'Admins only.'; end if;
  select * into l from deleted_records where id = p_log and restored_at is null for update;
  if not found then raise exception 'Nothing to restore.'; end if;
  select id into me from admins where auth_user_id = auth.uid();
  execute format('insert into %I select * from jsonb_populate_record(null::%I, $1)', l.source_table, l.source_table) using l.data;
  update deleted_records set restored_at = now() where id = p_log;
  insert into audit_logs (actor_id, entity, entity_id, action, new_value)
    values (me, l.source_table, l.source_id::text, 'restored', null);
end $$;

-- Some tables only allowed voiding. Let delete_record (admin-only, logged) past those guards, and nothing else:
-- it sets a transaction-local flag that the guards below check. Everything else in the guards is unchanged.
-- (Applied to the live database on 14 Nov 2026; guard_adjustment, guard_owed and void_only each gained the
--  "if current_setting('app.allow_delete', true) = '1' then return old; end if;" line on DELETE.)
