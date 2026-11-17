-- Players edit their own contact details once signed in. Only these fields, only their own row;
-- rakeback %, status, player ID and notes stay staff-only. Staff edit any player through the normal panel save.
create or replace function update_my_details(p_name text, p_instagram text, p_phone text, p_clubgg text, p_upi text)
returns void language plpgsql security definer set search_path = public as $$
declare pid uuid := public.my_player_id();
  nm text := btrim(coalesce(p_name, '')); ig text := regexp_replace(btrim(coalesce(p_instagram, '')), '^@', '');
  ph text := nullif(btrim(coalesce(p_phone, '')), ''); cg text := nullif(btrim(coalesce(p_clubgg, '')), '');
  up text := nullif(btrim(coalesce(p_upi, '')), '');
begin
  if pid is null then raise exception 'Not an approved player.'; end if;
  if char_length(nm) not between 2 and 80 then raise exception 'Name must be 2 to 80 characters.'; end if;
  if ig !~ '^[A-Za-z0-9._]{1,40}$' then raise exception 'Enter a valid Instagram username.'; end if;
  if ph is not null and ph !~ '^[0-9 +()-]{6,20}$' then raise exception 'Enter a valid phone number.'; end if;
  if cg is not null and char_length(cg) > 40 then raise exception 'ClubGG ID is too long.'; end if;
  if up is not null and up !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$' then raise exception 'Enter a valid UPI ID like name@bank.'; end if;
  update players set name = nm, instagram_username = ig, phone = ph, clubgg_id = cg, payout_upi = up where id = pid;
end $$;
revoke all on function update_my_details(text, text, text, text, text) from public, anon;
grant execute on function update_my_details(text, text, text, text, text) to authenticated;
notify pgrst, 'reload schema';
