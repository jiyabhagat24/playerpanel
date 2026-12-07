-- SECURITY. Someone with no role (signed out, or signed in but not approved) used to get NULL from current_role_name().
-- "NULL <> 'admin'" is not true in SQL, so every "Admins only" / "Staff only" check let them through. They now get
-- 'none', which fails those checks. Keep the 'none' fallback if this function is ever rewritten. Applied 7 Dec 2026.
create or replace function public.current_role_name() returns text language sql stable security definer set search_path to 'public' as $function$
  select coalesce(
    (select role::text from public.admins where auth_user_id = auth.uid() and status = 'active'),
    (select 'player' from public.players where auth_user_id = auth.uid() and status = 'active'),
    'none'
  )
$function$;

-- These need a signed-in person; signed-out visitors can no longer call them at all.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('delete_admin','delete_player','delete_record','restore_record','pin_message','set_member_chat_name','unsend_message','edit_message') loop
    execute format('grant execute on function %s to authenticated', f);
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
end $$;
