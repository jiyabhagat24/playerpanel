-- Employees may calculate a week and send it to review (pending / under_review). Approving and settling stay admin-only.
-- Applied to the live database on 14 Nov 2026. Safe to re-run after dropping the two policies.
create policy calc_employee_ins on rakeback_calculations for insert
  with check (current_role_name() = 'employee' and status in ('pending','under_review'));
create policy calc_employee_upd on rakeback_calculations for update
  using (current_role_name() = 'employee' and status in ('pending','under_review'))
  with check (current_role_name() = 'employee' and status in ('pending','under_review'));
-- The settlements table (created on approval) already allows admins only.
