-- Credit list groups are chosen per credit (Daily Grinders, High Stakes, Agents, In-House Players).
-- A credit can go to a player (deducted from their weekly settlement as before) or to a typed name that is not a
-- player, e.g. an agent or "Club expense" (shown in the Credit list only). Existing credits stay Daily Grinders.
alter table credits add column if not exists credit_group text not null default 'daily'
  check (credit_group in ('daily', 'high_stakes', 'agent', 'in_house'));
alter table credits add column if not exists holder_name text
  check (holder_name is null or char_length(btrim(holder_name)) between 1 and 60);
alter table credits alter column player_id drop not null;
alter table credits drop constraint if exists credits_who;
alter table credits add constraint credits_who check (player_id is not null or holder_name is not null);
notify pgrst, 'reload schema';
