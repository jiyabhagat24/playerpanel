-- New player requests must include an Instagram username and a ClubGG Name.
-- NOT VALID: applies to new requests only; existing rows are left as they are.
alter table player_signups drop constraint if exists signups_need_ig_clubgg;
alter table player_signups add constraint signups_need_ig_clubgg
  check (nullif(btrim(instagram_username), '') is not null and nullif(btrim(clubgg_id), '') is not null) not valid;
