begin;

create table hub_dota_import_private.claim_cooldowns (
 actor_id uuid primary key references auth.users(id) on delete cascade,
 next_attempt timestamptz not null
);
alter table hub_dota_import_private.claim_cooldowns enable row level security;
revoke all on hub_dota_import_private.claim_cooldowns from public,anon,authenticated,service_role;

-- Only the server may pass a verified session actor and provider evidence.
create function public.hub_dota_import_card(
 tid uuid, mid text, actor uuid, dota_match text, slot integer,
 expected_revision integer default null, verified_stats jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 engine public.hub_engines%rowtype;
 series jsonb;
 side_a uuid;
 side_b uuid;
 roster_a jsonb;
 roster_b jsonb;
 scheduled_seconds bigint;
 saved hub_dota_import_private.maps%rowtype;
begin
 if actor is null or slot is null or slot not between 1 and 3
  or dota_match is null or dota_match !~ '^[1-9][0-9]{0,18}$'
  or (length(dota_match)=19 and dota_match collate "C">'9223372036854775807') then
  return jsonb_build_object('status','invalid');
 end if;
 -- Same lock order as the engine commit.
 perform 1 from public.hub_tournaments where id=tid for update;
 select * into engine from public.hub_engines where tournament_id=tid for update;
 if not exists(
  select 1 from public.hub_dota_import_access(tid,mid,actor) p where p.captain_entry is not null
 ) then return jsonb_build_object('status','forbidden'); end if;
 if engine.state->'config'->>'bestOf' is distinct from '3' then
  return jsonb_build_object('status','unavailable');
 end if;
 select m.value into series from jsonb_array_elements(engine.state->'matches') m where m.value->>'id'=mid;
 side_a:=(series->>'a')::uuid;
 side_b:=(series->>'b')::uuid;
 if (select count(*) from public.hub_entries where tournament_id=tid and id in (side_a,side_b) and status='approved')<>2 then
  return jsonb_build_object('status','review');
 end if;
 select * into saved from hub_dota_import_private.maps where dota_id=dota_match;
 if found then
  if saved.tournament_id=tid and saved.match_id=mid and saved.map_no=slot
   and saved.entry_a=side_a and saved.entry_b=side_b and saved.status='verified' then
   return jsonb_build_object('status','verified');
  end if;
  return jsonb_build_object('status','conflict');
 end if;
 if exists(select 1 from hub_dota_import_private.maps where tournament_id=tid and match_id=mid and map_no=slot and status<>'discarded')
  or (select count(*) from hub_dota_import_private.maps
      where tournament_id=tid and match_id=mid and entry_a=side_a and entry_b=side_b
      and status='verified' and map_no<slot)<>slot-1 then
  return jsonb_build_object('status','conflict');
 end if;
 if slot=3 and (select count(distinct stats->>'winner') from hub_dota_import_private.maps
  where tournament_id=tid and match_id=mid and entry_a=side_a and entry_b=side_b and status='verified' and map_no<3)<>2 then
  return jsonb_build_object('status','conflict');
 end if;
 if series->>'scheduledAt' is null then return jsonb_build_object('status','review'); end if;
 scheduled_seconds:=floor(extract(epoch from (series->>'scheduledAt')::timestamptz));
 select jsonb_agg(steam_id order by steam_id) filter (where entry_id=side_a),
        jsonb_agg(steam_id order by steam_id) filter (where entry_id=side_b)
 into roster_a,roster_b
 from hub_dota_import_private.starting_rosters
 where tournament_id=tid and entry_id in (side_a,side_b) and steam_id is not null
 having count(distinct steam_id)=10;
 if jsonb_array_length(roster_a) is distinct from 5 or jsonb_array_length(roster_b) is distinct from 5 then
  return jsonb_build_object('status','review');
 end if;
 if expected_revision is null and verified_stats is null then
  insert into hub_dota_import_private.claim_cooldowns(actor_id,next_attempt)
  values(actor,clock_timestamp()+interval '30 seconds')
  on conflict(actor_id) do update set next_attempt=excluded.next_attempt
  where claim_cooldowns.next_attempt<=clock_timestamp();
  if not found then return jsonb_build_object('status','waiting'); end if;
  return jsonb_build_object('status','ready','revision',engine.revision,'a',roster_a,'b',roster_b,
   'earliestStart',scheduled_seconds-1800,'latestStart',scheduled_seconds+43200);
 end if;
 if expected_revision is distinct from engine.revision or verified_stats is null then
  return jsonb_build_object('status','changed');
 end if;
 if verified_stats->>'id' is distinct from dota_match
  or coalesce(verified_stats->>'winner','') not in ('a','b')
  or coalesce(verified_stats->>'startsAt','') !~ '^[0-9]{1,12}$'
  or coalesce(jsonb_typeof(verified_stats->'players'),'')<>'array' then
  return jsonb_build_object('status','review');
 end if;
 if jsonb_array_length(verified_stats->'players')<>10
  or (verified_stats->>'startsAt')::bigint not between scheduled_seconds-1800 and scheduled_seconds+43200
  or exists(select 1 from hub_dota_import_private.maps
   where tournament_id=tid and match_id=mid and status='verified' and map_no<slot
   and (stats->>'startsAt')::bigint >= (verified_stats->>'startsAt')::bigint) then
  return jsonb_build_object('status','review');
 end if;
 insert into hub_dota_import_private.maps
  (dota_id,tournament_id,match_id,map_no,entry_a,entry_b,actor_id,a,b,starts_after,starts_before,status,stats)
 values(dota_match,tid,mid,slot,side_a,side_b,actor,roster_a,roster_b,
  scheduled_seconds-1800,scheduled_seconds+43200,'verified',verified_stats)
 on conflict do nothing;
 if not found then return jsonb_build_object('status','conflict'); end if;
 return jsonb_build_object('status','verified');
end;
$$;
revoke all on function public.hub_dota_import_card(uuid,text,uuid,text,integer,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.hub_dota_import_card(uuid,text,uuid,text,integer,integer,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
