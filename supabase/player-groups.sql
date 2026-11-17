-- Player group, used to section the Credit list (Daily Grinders, High Stakes, Agents, In-House Players).
alter table players add column if not exists player_group text not null default 'daily'
  check (player_group in ('daily', 'high_stakes', 'agent', 'in_house'));
notify pgrst, 'reload schema';
