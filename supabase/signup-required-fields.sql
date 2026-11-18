-- New player requests must include a valid Instagram username, a ClubGG Name and a 10-digit mobile number (digits only, no +91).
-- Placeholder answers like NA, N/A, none, nil, "-", "xxx" are refused for Instagram and ClubGG Name.
-- NOT VALID: applies to new requests only; existing rows are left as they are.
alter table player_signups drop constraint if exists signups_need_ig_clubgg;
alter table player_signups add constraint signups_need_ig_clubgg check (
  regexp_replace(btrim(coalesce(instagram_username, '')), '^@', '') ~ '^[A-Za-z0-9._]{1,30}$'
  and nullif(btrim(clubgg_id), '') is not null
  and coalesce(phone, '') ~ '^[6-9][0-9]{9}$'
  and lower(regexp_replace(btrim(coalesce(instagram_username, '')), '^@', '')) !~ '^(n/?a|n\.?a\.?|none|nil|null|no|nothing|not ?available|-+|\.+|x+|0+)$'
  and lower(btrim(coalesce(clubgg_id, ''))) !~ '^(n/?a|n\.?a\.?|none|nil|null|no|nothing|not ?available|-+|\.+|x+|0+)$'
) not valid;
