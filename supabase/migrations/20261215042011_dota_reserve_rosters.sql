begin;
create table public.hub_dota_reserves (
 tournament_id uuid not null references public.hub_tournaments(id),
 entry_id uuid not null references public.hub_entries(id),
 user_id uuid not null references auth.users(id),
 primary key(tournament_id,user_id)
);
create table public.hub_dota_roster_snapshots (
 tournament_id uuid not null references public.hub_tournaments(id),
 entry_id uuid not null references public.hub_entries(id),
 user_id uuid not null references auth.users(id),
 steam_id text,
 nickname text not null,
 reserve boolean not null,
 primary key(tournament_id,user_id),
 unique(tournament_id,steam_id)
);
alter table public.hub_dota_reserves enable row level security;
alter table public.hub_dota_roster_snapshots enable row level security;
revoke all on public.hub_dota_reserves,public.hub_dota_roster_snapshots from public,anon,authenticated;
grant select on public.hub_dota_roster_snapshots to service_role;

create function public.hub_set_dota_reserve(eid uuid,subject uuid,enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); entry public.hub_entries; cup public.hub_tournaments;
begin
 select * into entry from public.hub_entries where id=eid;
 select * into cup from public.hub_tournaments where id=entry.tournament_id for update;
 if cup.id is null or cup.game<>'dota2' or cup.roster_size<>5 or not (
    exists(select 1 from hub_internal.site_owners where user_id=actor)
    or (actor=cup.organizer_id and hub_internal.can_manage_game(actor,cup.game))
    or public.hub_tournament_staff(cup.id)
 ) then raise exception 'Tournament staff required' using errcode='42501';end if;
 if cup.status='finished' or exists(select 1 from public.hub_engines where tournament_id=cup.id)
    or exists(select 1 from public.hub_matches where tournament_id=cup.id)
 then raise exception 'Roster is locked';end if;
 if subject is null or enabled is null then raise exception 'Invalid reserve assignment';end if;
 if enabled then
  if entry.status not in ('pending','approved') or not exists(select 1 from public.steam_accounts where user_id=subject)
    or exists(select 1 from public.hub_entry_players p join public.hub_entries e on e.id=p.entry_id
      where e.tournament_id=cup.id and e.status<>'rejected' and p.user_id=subject)
  then raise exception 'Reserve must have Steam and cannot already be registered';end if;
  if (select count(*) from public.hub_dota_reserves where entry_id=eid)>=5 then raise exception 'Reserve limit reached';end if;
  insert into public.hub_dota_reserves values(cup.id,eid,subject);
 else
  delete from public.hub_dota_reserves where tournament_id=cup.id and entry_id=eid and user_id=subject;
 end if;
 if found then
  insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id,details)
  values(cup.id,actor,'dota_reserve',eid,jsonb_build_object('user_id',subject,'enabled',enabled));
 end if;
end $$;

create function hub_internal.freeze_dota_rosters() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.hub_tournaments where id=new.tournament_id and game='dota2' and roster_size=5) then
  insert into public.hub_dota_roster_snapshots
   select e.tournament_id,e.id,p.user_id,s.steam_id,p.nickname,false
   from public.hub_entries e join public.hub_entry_players p on p.entry_id=e.id
   left join public.steam_accounts s on s.user_id=p.user_id
   where e.tournament_id=new.tournament_id and e.status='approved'
   union all
   select r.tournament_id,r.entry_id,r.user_id,s.steam_id,coalesce(p.nickname,'Reserve'),true
   from public.hub_dota_reserves r join public.hub_entries e on e.id=r.entry_id
   left join public.steam_accounts s on s.user_id=r.user_id
   left join public.profiles p on p.id=r.user_id
   where r.tournament_id=new.tournament_id and e.status='approved';
 end if;
 return new;
end $$;
create trigger freeze_dota_rosters after insert on public.hub_engines
 for each row execute function hub_internal.freeze_dota_rosters();

create function hub_internal.guard_dota_reserve_registration() returns trigger
language plpgsql security definer set search_path='' as $$
declare cup uuid;
begin
 select tournament_id into cup from public.hub_entries where id=new.entry_id;
 perform 1 from public.hub_tournaments where id=cup for update;
 if exists(select 1 from public.hub_dota_reserves where tournament_id=cup and user_id=new.user_id)
 then raise exception 'Player is already registered as a reserve';end if;
 return new;
end $$;
create trigger prevent_duplicate_reserve before insert or update on public.hub_entry_players
for each row execute function hub_internal.guard_dota_reserve_registration();
revoke all on function public.hub_set_dota_reserve(uuid,uuid,boolean) from public,anon;
grant execute on function public.hub_set_dota_reserve(uuid,uuid,boolean) to authenticated;
create function public.hub_dota_reserve_list(tid uuid)
returns table(entry_id uuid,user_id uuid,nickname text)
language sql stable security definer set search_path='' as $$
 select r.entry_id,r.user_id,coalesce(p.nickname,'Reserve')
 from public.hub_dota_reserves r join public.hub_tournaments t on t.id=r.tournament_id
 left join public.profiles p on p.id=r.user_id
 where r.tournament_id=tid and auth.uid() is not null and (
  auth.uid()=r.user_id or public.hub_match_reader(tid,'')
  or public.hub_tournament_staff(tid)
  or exists(select 1 from public.hub_entry_players ep where ep.entry_id=r.entry_id and ep.user_id=auth.uid())
  or exists(select 1 from hub_internal.site_owners where user_id=auth.uid())
 )
 order by r.entry_id,r.user_id
$$;
revoke all on function public.hub_dota_reserve_list(uuid) from public,anon;
grant execute on function public.hub_dota_reserve_list(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
