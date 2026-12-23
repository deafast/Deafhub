begin;

create schema hub_dota_import_private;
revoke all on schema hub_dota_import_private from public, anon, authenticated, service_role;

create table hub_dota_import_private.starting_rosters (
  tournament_id uuid not null references public.hub_engines(tournament_id) on delete cascade,
  entry_id uuid not null,
  user_id uuid not null,
  steam_id text,
  primary key (tournament_id, entry_id, user_id)
);
alter table hub_dota_import_private.starting_rosters enable row level security;
revoke all on hub_dota_import_private.starting_rosters from public, anon, authenticated, service_role;

create function hub_dota_import_private.freeze_starting_rosters() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.revision = 1 and exists (
    select 1 from public.hub_tournaments t
    where t.id = new.tournament_id and t.game = 'dota2' and t.roster_size = 5
  ) then
    insert into hub_dota_import_private.starting_rosters (tournament_id, entry_id, user_id, steam_id)
    select e.tournament_id, e.id, p.user_id,
      case when s.steam_id ~ '^[0-9]{17}$'
            and s.steam_id collate "C" between '76561197960265729' and '76561202255233022'
           then s.steam_id end
    from public.hub_entries e
    join public.hub_entry_players p on p.entry_id = e.id
    left join public.steam_accounts s on s.user_id = p.user_id
    where e.tournament_id = new.tournament_id and e.status = 'approved'
      and (new.state->'entries') ? e.id::text
      and (select count(*) from public.hub_entry_players starters where starters.entry_id = e.id) = 5
    on conflict (tournament_id, entry_id, user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function hub_dota_import_private.freeze_starting_rosters() from public, anon, authenticated, service_role;

create trigger freeze_dota_starting_rosters
after insert on public.hub_engines
for each row execute function hub_dota_import_private.freeze_starting_rosters();

commit;
