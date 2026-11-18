-- Employees may correct credit amounts from the Credit list (a reason is required in the panel and every change
-- is written to the audit log and All Transactions). Deleting credits stays admin-only. Applied 18 Nov 2026.
drop policy if exists credits_employee_upd on credits;
create policy credits_employee_upd on credits for update to authenticated
  using (current_role_name() = 'employee')
  with check (current_role_name() = 'employee' and status in ('approved', 'rejected') and amount > 0);
-- Saving uses insert-or-update; a credit corrected to 0 is saved as cancelled ("rejected"), so allow that status too.
drop policy if exists credits_employee_ins on credits;
create policy credits_employee_ins on credits for insert to authenticated
  with check (current_role_name() = 'employee' and status in ('approved', 'rejected') and amount > 0);
