-- Employees may issue credits (advances) to players. Deleting credits stays admin-only (delete_record).
-- Additive policies: Postgres ORs them with the existing admin policies. Safe to re-run.
drop policy if exists credits_employee_ins on credits;
create policy credits_employee_ins on credits for insert to authenticated
  with check (current_role_name() = 'employee' and status = 'approved' and amount > 0);

-- Issuing a credit also writes one ledger row of type 'credit'.
drop policy if exists ledger_employee_credit on ledger_entries;
create policy ledger_employee_credit on ledger_entries for insert to authenticated
  with check (current_role_name() = 'employee' and type = 'credit');
