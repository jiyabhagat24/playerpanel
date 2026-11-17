-- Audit log: admins see every entry; employees see only their own. Applied 17 Nov 2026.
-- Employees' own entries pass the read rule, so saving their actions keeps working (an upsert checks new rows
-- against the read rule; tested with a simulated employee).
drop policy if exists audit_logs_staff_read on audit_logs;
drop policy if exists audit_logs_admin_read on audit_logs;
drop policy if exists audit_logs_read on audit_logs;
create policy audit_logs_read on audit_logs for select to authenticated using (
  current_role_name() = 'admin' or actor_id = (select id from admins where auth_user_id = auth.uid()));
