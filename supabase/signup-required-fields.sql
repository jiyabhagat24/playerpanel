-- New player requests must include a valid Instagram username, a ClubGG Name and a valid phone number.
-- NOT VALID: applies to new requests only; existing rows are left as they are.
alter table player_signups drop constraint if exists signups_need_ig_clubgg;
alter table player_signups add constraint signups_need_ig_clubgg check (
  regexp_replace(btrim(coalesce(instagram_username, '')), '^@', '') ~ '^[A-Za-z0-9._]{1,30}$'
  and nullif(btrim(clubgg_id), '') is not null
  and btrim(coalesce(phone, '')) ~ '^[0-9 +()-]+$'
  and length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) between 10 and 13
) not valid;
