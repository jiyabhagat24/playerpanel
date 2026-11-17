-- Phone notifications (web push). Applied 17 Nov 2026.
-- 1. Each phone/browser that allowed notifications. People only see and save their own.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists push_own_read on push_subscriptions;
create policy push_own_read on push_subscriptions for select to authenticated using (auth_user_id = auth.uid());
drop policy if exists push_own_delete on push_subscriptions;
create policy push_own_delete on push_subscriptions for delete to authenticated using (auth_user_id = auth.uid());

-- Save (or move to the current user) this browser's subscription.
create or replace function save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  insert into push_subscriptions (auth_user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 300))
  on conflict (endpoint) do update set auth_user_id = excluded.auth_user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
grant execute on function save_push_subscription(text, text, text, text) to authenticated;

-- 2. The shared secret lives in the encrypted vault (same value as PUSH_SECRET in Vercel). Run once:
--    select vault.create_secret('PASTE_PUSH_SECRET_HERE', 'push_secret');

-- 3. Events -> POST https://www.7deuce.in/api/push. A failed notification never blocks the real save.
create or replace function notify_push() returns trigger language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_secret';
  if s is null then return new; end if;
  perform net.http_post(
    url := 'https://www.7deuce.in/api/push',
    body := jsonb_build_object('table', tg_table_name, 'op', tg_op, 'record', to_jsonb(new)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s));
  return new;
exception when others then return new;
end $$;

drop trigger if exists push_on_message on player_messages;
create trigger push_on_message after insert on player_messages for each row execute function notify_push();
drop trigger if exists push_on_signup on player_signups;
create trigger push_on_signup after insert on player_signups for each row execute function notify_push();
drop trigger if exists push_on_credit on credits;
create trigger push_on_credit after insert on credits for each row when (new.player_id is not null) execute function notify_push();
drop trigger if exists push_on_settled on settlements;
create trigger push_on_settled after update of settled_at on settlements for each row
  when (old.settled_at is null and new.settled_at is not null) execute function notify_push();
