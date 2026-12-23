begin;

create table hub_dota_import_private.maps (
 dota_id text primary key check (dota_id ~ '^[1-9][0-9]{0,18}$' and (length(dota_id)<19 or dota_id collate "C" <= '9223372036854775807')),
 tournament_id uuid not null references public.hub_tournaments(id),
 match_id text not null check(length(match_id) between 1 and 64),
 map_no smallint not null check (map_no between 1 and 3),
 entry_a uuid not null references public.hub_entries(id),
 entry_b uuid not null references public.hub_entries(id),
 actor_id uuid not null references auth.users(id),
 a jsonb not null check (jsonb_typeof(a)='array' and jsonb_array_length(a)=5),
 b jsonb not null check (jsonb_typeof(b)='array' and jsonb_array_length(b)=5),
 substitutions jsonb not null default '[]'::jsonb,
 starts_after bigint not null,
 starts_before bigint not null check (starts_before >= starts_after),
 status text not null default 'waiting' check (status in ('waiting','review','verified','discarded')),
 reason text not null default '',
 next_attempt timestamptz not null default now(),
 attempts smallint not null default 0 check(attempts between 0 and 24),
 created_at timestamptz not null default now(),
 stats jsonb,
 mvp_index smallint check (mvp_index between 0 and 9),
 mvp_actor uuid references auth.users(id),
 check (entry_a <> entry_b),
 check ((status='verified')=(stats is not null)),
 check (stats is null or (jsonb_typeof(stats)='object' and octet_length(stats::text)<=24000))
);
create unique index hub_dota_maps_live_slot on hub_dota_import_private.maps(tournament_id,match_id,map_no) where status<>'discarded';
create index hub_dota_maps_pending on hub_dota_import_private.maps(next_attempt) where status='waiting';
alter table hub_dota_import_private.maps enable row level security;
revoke all on hub_dota_import_private.maps from public, anon, authenticated, service_role;

create function public.hub_dota_import_access(tid uuid, mid text, actor uuid)
returns table(captain_entry uuid, judge boolean)
language sql stable security definer set search_path = '' as $$
  with selected_match as (
    select t.organizer_id, m.value->>'a' as side_a, m.value->>'b' as side_b
    from public.hub_tournaments t
    join public.hub_engines e on e.tournament_id = t.id
    cross join lateral jsonb_array_elements(e.state->'matches') m
    where t.id = tid and t.game = 'dota2' and t.roster_size = 5
      and m.value->>'id' = mid and m.value->>'status' in ('ready','finished')
      and m.value->>'a' is not null and m.value->>'b' is not null
      and actor is not null
  ), participation as (
    select sm.organizer_id, he.id as entry_id, ht.captain_id
    from selected_match sm
    left join public.hub_entry_players ep on ep.entry_id::text in (sm.side_a, sm.side_b) and ep.user_id = actor
    left join public.hub_entries he on he.id = ep.entry_id and he.tournament_id = tid
    left join public.hub_teams ht on ht.id = he.team_id and he.status = 'approved'
  ), permissions as (
    select (array_agg(entry_id order by entry_id) filter (where captain_id = actor))[1] as captain_entry,
      count(entry_id) = 0 and bool_or(
        exists(select 1 from public.hub_referees r where r.tournament_id = tid and r.user_id = actor)
        or (organizer_id = actor and exists(select 1 from public.hub_organizers o where o.user_id = actor))
      ) as judge
    from participation
  )
  select p.captain_entry, p.judge from permissions p
  where p.captain_entry is not null or p.judge;
$$;

revoke all on function public.hub_dota_import_access(uuid,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.hub_dota_import_access(uuid,text,uuid) to service_role;

create function public.hub_dota_import_status(tid uuid, mid text, actor uuid)
returns table(captain boolean, judge boolean, roster_status text, cards jsonb)
language sql stable security definer set search_path = '' as $$
  with access as (
    select * from public.hub_dota_import_access(tid, mid, actor)
  ), series as (
    select m.value->>'a' as side_a, m.value->>'b' as side_b
    from public.hub_engines e
    cross join lateral jsonb_array_elements(e.state->'matches') m
    where e.tournament_id = tid and m.value->>'id' = mid
      and e.state->'config'->>'bestOf' = '3'
  )
  select access.captain_entry is not null, access.judge,
    case when roster.a = 5 and roster.b = 5 and roster.ids = 10 then 'ready'
         when roster.a = 0 and roster.b = 0 then 'snapshot_unavailable'
         else 'incomplete_roster' end,
    coalesce((
      select jsonb_agg(jsonb_build_object('matchId', c.dota_id, 'map', c.map_no, 'status', c.status) order by c.map_no)
      from hub_dota_import_private.maps c
      where c.tournament_id = tid and c.match_id = mid
        and c.entry_a::text = s.side_a and c.entry_b::text = s.side_b and c.status <> 'discarded'
    ), '[]'::jsonb)
  from access cross join series s cross join lateral (
    select count(*) filter (where r.entry_id::text = s.side_a) as a,
           count(*) filter (where r.entry_id::text = s.side_b) as b,
           count(distinct r.steam_id) as ids
    from hub_dota_import_private.starting_rosters r
    where r.tournament_id = tid and r.entry_id::text in (s.side_a, s.side_b)
  ) roster;
$$;

revoke all on function public.hub_dota_import_status(uuid,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.hub_dota_import_status(uuid,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
