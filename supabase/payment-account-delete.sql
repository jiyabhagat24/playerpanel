-- Lets admins delete payment accounts (the dustbin in Settings). Run once in the Supabase SQL editor.
-- If payments or bank records still use an account, the database refuses and the panel disables it instead.
create policy payment_accounts_admin_delete on payment_accounts for delete using (current_role_name() = 'admin');
