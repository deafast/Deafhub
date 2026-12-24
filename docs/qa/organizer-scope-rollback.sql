-- Restore definitions captured from Production before the organizer scope candidate.
-- Restore only after reverting the application and stopping new assignments.
-- Keep the scope tables and audit rows for reconciliation. Never remove role rows
-- from hub_organizers without reviewing specifically which rows the rollout added.
begin;

revoke execute on function public.hub_assign_scoped_organizer(text,text) from authenticated;

do $rollback$
declare
 captured record;
 definition text;
begin
 for captured in select * from (values
  ('hub_action', '968148895d420bc43daa3525be5c129f', true, $captured$CREATE OR REPLACE FUNCTION public.hub_action(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); team public.hub_teams; tour public.hub_tournaments; match public.hub_matches; entry public.hub_entries; pid uuid; nickname_value text; result jsonb:='{}'; a uuid; b uuid; scorea int; scoreb int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select nickname into nickname_value from public.profiles where id=uid;
 if action in ('create_team','join_team') and nickname_value is null then raise exception 'Save your player nickname first'; end if;
 if action='create_team' then
  insert into public.hub_teams(name,game,captain_id) values(trim(p->>'name'),p->>'game',uid) returning * into team;
  insert into public.hub_members values(team.id,uid,team.game,nickname_value);
  insert into public.hub_invites(team_id) values(team.id);
  result:=jsonb_build_object('id',team.id);
 elsif action='join_team' then
  select t.* into team from public.hub_teams t join public.hub_invites i on i.team_id=t.id where i.code=(p->>'code')::uuid for update of t;
  if team.id is null then raise exception 'Invitation not found'; end if;
  if exists(select 1 from public.hub_entries e join public.hub_tournaments t on t.id=e.tournament_id where e.team_id=team.id and e.status<>'rejected' and t.status<>'finished') then raise exception 'Roster locked during tournament participation'; end if;
  if (select count(*) from public.hub_members where team_id=team.id)>=10 then raise exception 'Roster full'; end if;
  insert into public.hub_members values(team.id,uid,team.game,nickname_value);
 elsif action='register' then
  select * into tour from public.hub_tournaments where id=(p->>'tournament_id')::uuid for update;
  select * into team from public.hub_teams where id=(p->>'team_id')::uuid for update;
  if team.captain_id is distinct from uid or tour.id is null or tour.game<>team.game then raise exception 'Captain and matching game required'; end if;
  if tour.status<>'open' or tour.starts_at<=now() then raise exception 'Registration closed'; end if;
  if coalesce((p->>'accepted')::boolean,false) is not true or (p->>'rules_version')::uuid is distinct from tour.rules_version then raise exception 'Read and accept current rules'; end if;
  if (select count(*) from public.hub_members where team_id=team.id)<>tour.roster_size then raise exception 'Roster size does not match tournament'; end if;
  if exists(select 1 from public.hub_entry_players ep join public.hub_entries e on e.id=ep.entry_id join public.hub_members m on m.user_id=ep.user_id where m.team_id=team.id and e.tournament_id=tour.id and e.status<>'rejected') then raise exception 'A player is already registered'; end if;
  insert into public.hub_entries(tournament_id,team_id,rules_version) values(tour.id,team.id,tour.rules_version) returning id into pid;
  insert into public.hub_entry_players(entry_id,user_id,nickname) select pid,user_id,nickname from public.hub_members where team_id=team.id;
 elsif action='create_tournament' then
  if not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer access required'; end if;
  if (p->>'starts_at')::timestamptz<=now() then raise exception 'Choose a future date'; end if;
  insert into public.hub_tournaments(title,game,organizer_id,starts_at,rules,roster_size) values(trim(p->>'title'),p->>'game',uid,(p->>'starts_at')::timestamptz,p->>'rules',(p->>'roster_size')::int);
 elsif action='review_entry' then
  select * into entry from public.hub_entries where id=(p->>'entry_id')::uuid for update;
  if entry.id is null or not exists(select 1 from public.hub_tournaments where id=entry.tournament_id and organizer_id=uid and status<>'finished') then raise exception 'Organizer required'; end if;
  if exists(select 1 from public.hub_matches where entry_a=entry.id or entry_b=entry.id) then raise exception 'Entry is already in a match'; end if;
  if p->>'status' not in ('approved','rejected') then raise exception 'Invalid status'; end if;
  update public.hub_entries set status=p->>'status' where id=entry.id;
 elsif action='create_match' then
  select * into tour from public.hub_tournaments where id=(p->>'tournament_id')::uuid for update;
  if tour.organizer_id is distinct from uid or tour.status='finished' then raise exception 'Organizer required'; end if;
  a:=(p->>'entry_a')::uuid; b:=(p->>'entry_b')::uuid;
  if a=b or (select count(*) from public.hub_entries where id in (a,b) and tournament_id=tour.id and status='approved')<>2 then raise exception 'Two approved entries required'; end if;
  insert into public.hub_matches(tournament_id,entry_a,entry_b,starts_at) values(tour.id,a,b,(p->>'starts_at')::timestamptz);
 elsif action='finish_match' then
  select * into match from public.hub_matches where id=(p->>'match_id')::uuid for update;
  if match.id is null or not exists(select 1 from public.hub_tournaments where id=match.tournament_id and organizer_id=uid) then raise exception 'Organizer required'; end if;
  if match.status='finished' then raise exception 'Result already confirmed'; end if;
  scorea:=(p->>'score_a')::int; scoreb:=(p->>'score_b')::int;
  update public.hub_matches set score_a=scorea,score_b=scoreb,status='finished' where id=match.id;
 elsif action='finish_tournament' then
  select * into tour from public.hub_tournaments where id=(p->>'tournament_id')::uuid for update;
  if tour.organizer_id is distinct from uid then raise exception 'Organizer required'; end if;
  if not exists(select 1 from public.hub_matches where tournament_id=tour.id) or exists(select 1 from public.hub_matches where tournament_id=tour.id and status<>'finished') then raise exception 'Finish all matches first'; end if;
  update public.hub_tournaments set status='finished' where id=tour.id;
 elsif action='leave_team' then
  select * into team from public.hub_teams where id=(p->>'team_id')::uuid for update;
  if team.captain_id=uid then raise exception 'Captain cannot leave the team'; end if;
  if exists(select 1 from public.hub_entries e join public.hub_tournaments t on t.id=e.tournament_id where e.team_id=team.id and e.status<>'rejected' and t.status<>'finished') then raise exception 'Roster locked during tournament participation'; end if;
  delete from public.hub_members where team_id=team.id and user_id=uid;
  if not found then raise exception 'Membership not found'; end if;
 elsif action='rotate_invite' then
  if not exists(select 1 from public.hub_teams where id=(p->>'team_id')::uuid and captain_id=uid) then raise exception 'Captain required'; end if;
  update public.hub_invites set code=gen_random_uuid() where team_id=(p->>'team_id')::uuid;
 elsif action='close_tournament' then
  update public.hub_tournaments set status='closed' where id=(p->>'tournament_id')::uuid and organizer_id=uid and status='open';
  if not found then raise exception 'Cannot close tournament'; end if;
 else raise exception 'Unknown action'; end if;
 return result;
end $function$
$captured$),
  ('hub_checkin_action', '4684de392dfcc940a3c7b733838800f9', false, $captured$CREATE OR REPLACE FUNCTION public.hub_checkin_action(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();tid uuid;eid uuid;t public.hub_tournaments;w public.hub_checkin_windows;policy public.hub_participation_policies;opening timestamptz;closing timestamptz;active boolean;ready_value boolean;
begin
 if uid is null then raise exception 'Sign in required';end if;
 if action='check_in' then
  eid:=(p->>'entry_id')::uuid;select tournament_id into tid from public.hub_entries where id=eid;
 elsif action='configure' then tid:=(p->>'tournament_id')::uuid;
 else raise exception 'Unknown action';end if;
 select * into t from public.hub_tournaments where id=tid for update;
 if t.id is null then raise exception 'Tournament not found';end if;
 if t.status='finished' or exists(select 1 from public.hub_engines where tournament_id=tid) or exists(select 1 from public.hub_matches where tournament_id=tid) then raise exception 'Check-in is locked after launch';end if;
 select * into w from public.hub_checkin_windows where tournament_id=tid;
 select * into policy from public.hub_participation_policies where tournament_id=tid;
 if action='configure' then
  if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;
  if coalesce(length(trim(p->>'reason')),0) not between 3 and 500 then raise exception 'Reason required';end if;
  active:=(p->>'enabled')::boolean;
  if active is null then raise exception 'Invalid check-in window';end if;
  if active then
   opening:=(p->>'opens_at')::timestamptz;closing:=(p->>'closes_at')::timestamptz;
   if opening is null or closing is null or not isfinite(opening) or not isfinite(closing) or opening>=closing or closing<=now() then raise exception 'Invalid check-in window';end if;
  end if;
  if w.enabled=active and w.opens_at is not distinct from opening and w.closes_at is not distinct from closing then return jsonb_build_object('saved',true);end if;
  insert into public.hub_checkin_windows(tournament_id,enabled,opens_at,closes_at) values(tid,active,opening,closing)
  on conflict(tournament_id) do update set enabled=excluded.enabled,opens_at=excluded.opens_at,closes_at=excluded.closes_at,version=gen_random_uuid();
 else
  if not exists(select 1 from public.hub_entries e join public.hub_entry_players ep on ep.entry_id=e.id where e.id=eid and e.status='approved' and ep.user_id=uid) then raise exception 'Approved registered player required';end if;
  if w.enabled is distinct from true or (p->>'window_version')::uuid is distinct from w.version then raise exception 'Refresh the check-in window';end if;
  ready_value:=(p->>'ready')::boolean;
  if ready_value is null then raise exception 'Invalid check-in';end if;
  if ready_value then
   if now()<w.opens_at or now()>=w.closes_at then raise exception 'Check-in window is closed';end if;
   if (select count(*) from public.hub_entry_players where entry_id=eid)<>t.roster_size then raise exception 'Registered roster is incomplete';end if;
   if policy.require_acceptance and not exists(select 1 from public.hub_entry_attestations where entry_id=eid and user_id=uid and policy_version=policy.version and accepted) then raise exception 'Confirm current participation rules first';end if;
  end if;
  if exists(select 1 from public.hub_player_checkins where entry_id=eid and user_id=uid and window_version=w.version and rules_version=t.rules_version and policy_version is not distinct from policy.version and ready=ready_value) then return jsonb_build_object('saved',true);end if;
  insert into public.hub_player_checkins(entry_id,user_id,window_version,rules_version,policy_version,ready) values(eid,uid,w.version,t.rules_version,policy.version,ready_value)
  on conflict(entry_id,user_id) do update set window_version=excluded.window_version,rules_version=excluded.rules_version,policy_version=excluded.policy_version,ready=excluded.ready,updated_at=now();
 end if;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id,details) values(tid,uid,'checkin_'||action,eid,case when action='configure' then jsonb_build_object('reason',trim(p->>'reason'),'previous',to_jsonb(w),'enabled',active,'opens_at',opening,'closes_at',closing) else jsonb_build_object('ready',ready_value,'window_version',w.version) end);
 return jsonb_build_object('saved',true);
end $function$
$captured$),
  ('hub_engine_commit', 'abd0c0e7bdce8b3ccef36582bb26537a', false, $captured$CREATE OR REPLACE FUNCTION public.hub_engine_commit(tid uuid, actor uuid, expected integer, request_id uuid, command jsonb, next_state jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.hub_tournaments; e public.hub_engines; prior public.hub_engine_audit; ids jsonb; n integer;
begin
 select * into t from public.hub_tournaments where id=tid for update;
 if t.id is null or t.organizer_id<>actor or not exists(select 1 from public.hub_organizers where user_id=actor) then raise exception 'Organizer required';end if;
 select * into prior from public.hub_engine_audit a where a.tournament_id=tid and a.request_id=hub_engine_commit.request_id;
 if prior.request_id is not null then
  if prior.actor_id<>actor or prior.command<>command then raise exception 'Idempotency key reused';end if;
  return (select jsonb_build_object('revision',revision,'state',state) from public.hub_engines where tournament_id=tid);
 end if;
 select * into e from public.hub_engines where tournament_id=tid;
 if coalesce(e.revision,0)<>expected then raise exception 'Revision conflict';end if;
 if jsonb_typeof(next_state)<>'object' or next_state->>'schema'<>'1' or next_state->>'game'<>t.game or octet_length(next_state::text)>2000000 then raise exception 'Invalid engine state';end if;
 if e.tournament_id is null then
  if command->>'type'<>'launch' or t.status='finished' or exists(select 1 from public.hub_matches where tournament_id=tid) or exists(select 1 from public.hub_entries where tournament_id=tid and status='pending') then raise exception 'Review entries and remove manual scheduling before launch';end if;
  select jsonb_agg(id::text order by id::text),count(*) into ids,n from public.hub_entries where tournament_id=tid and status='approved';
  if n<2 or n>(case when t.game='fc' then 100 else 64 end) or ids is distinct from (select jsonb_agg(value order by value) from jsonb_array_elements_text(next_state->'entries')) then raise exception 'Approved entries changed';end if;
 else
  if next_state->'entries'<>e.state->'entries' or next_state->'config'<>e.state->'config' then raise exception 'Tournament rules are locked';end if;
 end if;
 insert into public.hub_engines(tournament_id,revision,state) values(tid,expected+1,next_state)
 on conflict(tournament_id) do update set revision=excluded.revision,state=excluded.state,updated_at=now();
 insert into public.hub_engine_audit(tournament_id,request_id,actor_id,revision,command) values(tid,request_id,actor,expected+1,command);
 update public.hub_tournaments set status=case when next_state->>'phase'='finished' then 'finished' else 'closed' end where id=tid;
 return jsonb_build_object('revision',expected+1,'state',next_state);
end $function$
$captured$),
  ('hub_ops_action', '06db9a45d0e23f12f530ba96eaaf2d8e', false, $captured$CREATE OR REPLACE FUNCTION public.hub_ops_action(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();tid uuid;eid uuid; t public.hub_tournaments;policy public.hub_participation_policies;engine public.hub_engines;bid uuid;ranked record;player record;avatar text;last_match jsonb;placements jsonb:='[]';bronze_entry text;
begin
 if uid is null then raise exception 'Sign in required';end if;
 if p ? 'entry_id' then eid:=(p->>'entry_id')::uuid;select tournament_id into tid from public.hub_entries where id=eid;else tid:=(p->>'tournament_id')::uuid;end if;
 select * into t from public.hub_tournaments where id=tid for update;
 if t.id is null then raise exception 'Tournament not found';end if;
 select * into policy from public.hub_participation_policies where tournament_id=tid;
 select * into engine from public.hub_engines where tournament_id=tid;
 if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') and (t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid)) then raise exception 'Organizer required';end if;
 if action='set_policy' then
  if engine.tournament_id is not null or t.status='finished' then raise exception 'Participation rules are locked';end if;
  if policy.body=p->>'body' and policy.require_acceptance=(p->>'require_acceptance')::boolean and policy.bronze=p->>'bronze' then return jsonb_build_object('saved',true);end if;
  insert into public.hub_participation_policies(tournament_id,body,require_acceptance,bronze) values(tid,p->>'body',(p->>'require_acceptance')::boolean,p->>'bronze')
  on conflict(tournament_id) do update set body=excluded.body,require_acceptance=excluded.require_acceptance,bronze=excluded.bronze,version=gen_random_uuid(),updated_at=now();
 elsif action='attest' then
  if engine.tournament_id is not null or t.status='finished' then raise exception 'Participation rules are locked';end if;
  if not exists(select 1 from public.hub_entry_players where entry_id=eid and user_id=uid) then raise exception 'Registered player required';end if;
  if policy.tournament_id is null or (p->>'policy_version')::uuid is distinct from policy.version then raise exception 'Read the current participation rules';end if;
  insert into public.hub_entry_attestations(entry_id,user_id,policy_version,accepted) values(eid,uid,policy.version,(p->>'accepted')::boolean)
  on conflict(entry_id,user_id) do update set policy_version=excluded.policy_version,accepted=excluded.accepted,updated_at=now();
 elsif action='review_eligibility' then
  if engine.tournament_id is not null or t.status='finished' then raise exception 'Participation rules are locked';end if;
  if policy.tournament_id is null or (p->>'policy_version')::uuid is distinct from policy.version then raise exception 'Read the current participation rules';end if;
  insert into public.hub_eligibility_reviews(entry_id,policy_version,approved,reason,actor_id) values(eid,policy.version,(p->>'approved')::boolean,p->>'reason',uid)
  on conflict(entry_id) do update set policy_version=excluded.policy_version,approved=excluded.approved,reason=excluded.reason,actor_id=uid,updated_at=now();
 elsif action='issue_awards' then
  if t.status<>'finished' or engine.state->>'phase' is distinct from 'finished' or engine.state->>'champion' is null then raise exception 'Finish the tournament first';end if;
  if policy.tournament_id is null then raise exception 'Publish award rules before launch';end if;
  select id into bid from public.hub_award_batches where tournament_id=tid and engine_revision=engine.revision;
  if bid is not null then return jsonb_build_object('batch_id',bid);end if;
  select m into last_match from jsonb_array_elements(engine.state->'matches') with ordinality x(m,n) where m->>'stage' in ('upper','final','reset') order by n desc limit 1;
  placements:=jsonb_build_array(jsonb_build_object('entry',engine.state->>'champion','place',1),jsonb_build_object('entry',last_match->>'loser','place',2));
  if policy.bronze='shared_semifinal' then
   if engine.state->'config'->>'format'<>'single' then raise exception 'Third-place rule does not match the format';end if;
   for ranked in select m from jsonb_array_elements(engine.state->'matches') m where m->>'id' in(select s->>'match' from jsonb_array_elements(last_match->'sources') s where s ? 'match') loop
    if ranked.m->>'loser' is not null then placements:=placements||jsonb_build_array(jsonb_build_object('entry',ranked.m->>'loser','place',3));end if;
   end loop;
  elsif policy.bronze='bronze_match' then
   if engine.state->'config'->>'format'<>'single' or coalesce(engine.state->'config'->>'bronzeMatch','false')<>'true' then raise exception 'Third-place rule does not match the format';end if;
   select m->>'winner' into bronze_entry from jsonb_array_elements(engine.state->'matches') m where m->>'id'='BR1' and m->>'stage'='bronze' and m->>'status'='finished';
   if bronze_entry is null then raise exception 'Finish the bronze match first';end if;
   placements:=placements||jsonb_build_array(jsonb_build_object('entry',bronze_entry,'place',3));
  elsif policy.bronze='lower_final' then
   if engine.state->'config'->>'format'<>'double' then raise exception 'Third-place rule does not match the format';end if;
   select m->>'loser' into bronze_entry from jsonb_array_elements(engine.state->'matches') with ordinality x(m,n) where m->>'stage'='lower' and m->>'loser' is not null order by n desc limit 1;
   if bronze_entry is not null then placements:=placements||jsonb_build_array(jsonb_build_object('entry',bronze_entry,'place',3));end if;
  end if;
  if exists(select 1 from jsonb_array_elements(placements) r group by r->>'entry' having count(*)>1) or exists(select 1 from jsonb_array_elements(placements) r where r->>'entry' is null) then raise exception 'Placements are incomplete';end if;
  insert into public.hub_award_batches(tournament_id,engine_revision,issued_by) values(tid,engine.revision,uid) returning id into bid;
  for ranked in select (r->>'entry')::uuid entry_id,(r->>'place')::int place from jsonb_array_elements(placements) r loop
   if not exists(select 1 from public.hub_entries where id=ranked.entry_id and tournament_id=tid and status='approved') then raise exception 'Invalid award entry';end if;
   if (select count(*) from public.hub_entry_players where entry_id=ranked.entry_id)<>t.roster_size then raise exception 'Registered roster is incomplete';end if;
   for player in select ep.user_id,coalesce(pr.nickname,ep.nickname) nickname,coalesce(team.name,'') as name,u.raw_user_meta_data->>'avatar_url' avatar from public.hub_entry_players ep join public.hub_entries e on e.id=ep.entry_id left join public.hub_teams team on team.id=e.team_id join auth.users u on u.id=ep.user_id left join public.profiles pr on pr.id=ep.user_id where ep.entry_id=ranked.entry_id loop
    avatar:=case when player.avatar ~ '^https://(lh[3-6]\.googleusercontent\.com|avatars\.steamstatic\.com|avatars\.akamai\.steamstatic\.com|avatars\.githubusercontent\.com)/[^[:space:]]+$' then player.avatar else null end;
    insert into public.hub_awards(batch_id,entry_id,recipient_id,place,game,tournament_title,team_name,nickname,avatar_url) values(bid,ranked.entry_id,player.user_id,ranked.place,t.game,t.title,player.name,player.nickname,avatar);
   end loop;
  end loop;
 elsif action='revoke_awards' then
  if coalesce(char_length(trim(p->>'reason')),0) not between 3 and 500 then raise exception 'Reason required';end if;
  update public.hub_award_batches set status='revoked',revoked_at=now(),revoke_reason=p->>'reason' where tournament_id=tid and status='issued';
 else raise exception 'Unknown action';end if;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id) values(tid,uid,action,eid);
 return jsonb_build_object('saved',true,'batch_id',bid);
end $function$
$captured$),
  ('hub_result_action', '294a5f5679527c905641d9b88caf85f5', false, $captured$CREATE OR REPLACE FUNCTION public.hub_result_action(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();tid uuid;t public.hub_tournaments;engine public.hub_engines;m jsonb;report public.hub_result_reports;eid uuid;is_owner boolean;is_captain boolean;fingerprint_value text;rid uuid;target uuid;
begin
 if uid is null then raise exception 'Sign in required';end if;
 tid:=(p->>'tournament_id')::uuid;
 select * into t from public.hub_tournaments where id=tid for update;
 if t.id is null then raise exception 'Tournament not found';end if;
 is_owner:=t.organizer_id=uid and exists(select 1 from public.hub_organizers where user_id=uid);
 select * into engine from public.hub_engines where tournament_id=tid;
 if action='configure' then
  if not is_owner then raise exception 'Organizer required';end if;
  if engine.tournament_id is not null or exists(select 1 from public.hub_matches where tournament_id=tid) or t.status='finished' then raise exception 'Result rules are locked';end if;
  insert into public.hub_result_rules values(tid,(p->>'required')::boolean) on conflict(tournament_id) do update set require_confirmation=excluded.require_confirmation;
 elsif action='assign_referee' then
  if not is_owner then raise exception 'Organizer required';end if;
  target:=(p->>'user_id')::uuid;
  -- Only already registered participants can be selected; no global organizer grant.
  if (p->>'enabled')::boolean and not exists(select 1 from public.hub_entry_players ep join public.hub_entries e on e.id=ep.entry_id where e.tournament_id=tid and ep.user_id=target) then raise exception 'Registered participant required';end if;
  if (p->>'enabled')::boolean then insert into public.hub_referees values(tid,target) on conflict do nothing;
  else delete from public.hub_referees where tournament_id=tid and user_id=target;end if;
 else
  select item into m from jsonb_array_elements(engine.state->'matches') item where item->>'id'=p->>'match_id';
  if m is null or m->>'a' is null or m->>'b' is null or m->>'status' not in('ready','finished') then raise exception 'Playable match required';end if;
  if exists(select 1 from public.hub_award_batches where tournament_id=tid and status='issued') then raise exception 'Revoke awards before correcting results';end if;
  fingerprint_value:=md5((m-'scheduledAt')::text);
  eid:=(p->>'entry_id')::uuid;
  is_captain:=eid::text in(m->>'a',m->>'b') and exists(
   select 1 from public.hub_entries e join public.hub_entry_players ep on ep.entry_id=e.id left join public.hub_teams team on team.id=e.team_id
   where e.id=eid and ep.user_id=uid and (e.player_id=uid or team.captain_id=uid)
  );
  select * into report from public.hub_result_reports where tournament_id=tid and match_id=p->>'match_id' order by sequence desc limit 1;
  if action='submit' then
   if not coalesce(is_captain,false) then raise exception 'Match captain required';end if;
   if p->'result'->>'kind' is distinct from 'played' or jsonb_typeof(p->'result'->'a') is distinct from 'number' or jsonb_typeof(p->'result'->'b') is distinct from 'number' or (p->'result'->>'a')::numeric not between 0 and 1000 or (p->'result'->>'b')::numeric not between 0 and 1000 or (p->'result'->>'a')::numeric<>trunc((p->'result'->>'a')::numeric) or (p->'result'->>'b')::numeric<>trunc((p->'result'->>'b')::numeric) then raise exception 'Invalid result report';end if;
   if coalesce(length(p->>'evidence'),0)>2000 then raise exception 'Evidence is too long';end if;
   -- Identical retransmission preserves the existing report and second captain's vote.
   if report.id is not null and report.fingerprint=fingerprint_value and report.result=p->'result' and report.author_id=uid and report.evidence=coalesce(p->>'evidence','') then return jsonb_build_object('saved',true,'report_id',report.id);end if;
   insert into public.hub_result_reports(tournament_id,match_id,fingerprint,result,author_id,evidence) values(tid,p->>'match_id',fingerprint_value,p->'result',uid,coalesce(p->>'evidence','')) returning id into rid;
   insert into public.hub_result_confirmations(report_id,entry_id,actor_id,accepted) values(rid,eid,uid,true);
  elsif action in('confirm','decide') then
   if report.id is null or report.id is distinct from (p->>'report_id')::uuid or report.fingerprint<>fingerprint_value then raise exception 'Report changed; refresh the match';end if;
   rid:=report.id;
   if action='confirm' then
    if not coalesce(is_captain,false) then raise exception 'Match captain required';end if;
    if not (p->>'accepted')::boolean and coalesce(length(trim(p->>'reason')),0)<3 then raise exception 'Explain the dispute';end if;
    insert into public.hub_result_confirmations(report_id,entry_id,actor_id,accepted,reason) values(rid,eid,uid,(p->>'accepted')::boolean,coalesce(p->>'reason',''))
    on conflict(report_id,entry_id) do update set actor_id=excluded.actor_id,accepted=excluded.accepted,reason=excluded.reason,updated_at=now();
    -- A new objection invalidates an earlier ruling, requiring a new decision.
    if not (p->>'accepted')::boolean then update public.hub_result_reports set decided_by=null,decision_reason=null,decided_at=null where id=rid;end if;
   else
    if not is_owner and not exists(select 1 from public.hub_referees where tournament_id=tid and user_id=uid) then raise exception 'Referee required';end if;
    if exists(select 1 from public.hub_entry_players where entry_id::text in(m->>'a',m->>'b') and user_id=uid) then raise exception 'A participant cannot adjudicate their match';end if;
    if coalesce(length(trim(p->>'reason')),0) not between 3 and 2000 then raise exception 'Explain the decision';end if;
    update public.hub_result_reports set decided_by=uid,decision_reason=trim(p->>'reason'),decided_at=now() where id=rid;
   end if;
  else raise exception 'Unknown action';end if;
 end if;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id,details) values(tid,uid,'result_'||action,eid,jsonb_build_object('match_id',p->>'match_id','report_id',rid,'reason',p->>'reason','required',p->'required','referee_id',target,'enabled',p->'enabled','accepted',p->'accepted'));
 return jsonb_build_object('saved',true,'report_id',rid);
end $function$
$captured$),
  ('hub_set_auto_admission', '6f01507595a34560180a04124631fbd6', false, $captured$CREATE OR REPLACE FUNCTION public.hub_set_auto_admission(tid uuid, enabled_value boolean, reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();t public.hub_tournaments;eid uuid;n integer:=0;previous boolean;
begin
 if uid is null then raise exception 'Sign in required';end if;
 select * into t from public.hub_tournaments where id=tid for update;
 if t.id is null then raise exception 'Tournament not found';end if;
 if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;
 if t.status='finished' or exists(select 1 from public.hub_engines where tournament_id=tid) or exists(select 1 from public.hub_matches where tournament_id=tid) then raise exception 'Admission rules are locked after launch';end if;
 if enabled_value is null or coalesce(length(trim(reason)),0) not between 3 and 500 then raise exception 'Reason required';end if;
 select enabled into previous from public.hub_admission_rules where tournament_id=tid;
 if previous is not distinct from enabled_value then return jsonb_build_object('saved',true,'admitted',0);end if;
 insert into public.hub_admission_rules values(tid,enabled_value) on conflict(tournament_id) do update set enabled=excluded.enabled;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,details) values(tid,uid,'set_auto_admission',jsonb_build_object('enabled',enabled_value,'reason',trim(reason)));
 if enabled_value then
  for eid in select id from public.hub_entries where tournament_id=tid and status='pending' order by id loop
   if public.hub_try_auto_admit(eid) then n:=n+1;end if;
  end loop;
 end if;
 return jsonb_build_object('saved',true,'admitted',n);
end $function$
$captured$),
  ('hub_dota_import_access', '13ae2636f9c1d8d37deb73fb98f76086', false, $captured$CREATE OR REPLACE FUNCTION public.hub_dota_import_access(tid uuid, mid text, actor uuid)
 RETURNS TABLE(captain_entry uuid, judge boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
$captured$),
  ('hub_match_reader', '962dec46ca58436bbbda005218c85d1b', false, $captured$CREATE OR REPLACE FUNCTION public.hub_match_reader(tid uuid, mid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and (
  exists(select 1 from public.hub_tournaments where id=tid and organizer_id=auth.uid()) or
  exists(select 1 from public.hub_referees where tournament_id=tid and user_id=auth.uid()) or
  exists(select 1 from public.hub_engines e cross join lateral jsonb_array_elements(e.state->'matches') m join public.hub_entry_players ep on ep.entry_id::text in(m->>'a',m->>'b') where e.tournament_id=tid and m->>'id'=mid and ep.user_id=auth.uid())
 );
$function$
$captured$),
  ('require_organizer', '3fb920d1b7c4735878c43881a61fe00d', false, $captured$CREATE OR REPLACE FUNCTION hub_tournament_drafts.require_organizer(draft_game text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid();
begin
 if draft_game is null or draft_game not in ('cs2','fc') then
  raise exception 'Invalid draft game' using errcode='22023';
 end if;
 if actor is null or not exists(select 1 from public.hub_organizers where user_id=actor) then
  raise exception 'Organizer access required' using errcode='42501';
 end if;
 return actor;
end $function$
$captured$)
  ,('hub_try_auto_admit', 'bab728c878759a888938fa7588bff7bd', false, $captured$CREATE OR REPLACE FUNCTION public.hub_try_auto_admit(eid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.hub_tournaments;e public.hub_entries;policy public.hub_participation_policies;review public.hub_eligibility_reviews;uid uuid:=auth.uid();
begin
 if uid is null then return false;end if;
 select * into t from public.hub_tournaments where id=(select tournament_id from public.hub_entries where id=eid) for update;
 if t.id is null or t.status='finished' or exists(select 1 from public.hub_engines where tournament_id=t.id) or exists(select 1 from public.hub_matches where tournament_id=t.id) then return false;end if;
 if not exists(select 1 from public.hub_admission_rules where tournament_id=t.id and enabled) or not exists(select 1 from public.hub_organizers where user_id=t.organizer_id) then return false;end if;
 select * into e from public.hub_entries where id=eid;
 if e.status<>'pending' or e.rules_version<>t.rules_version then return false;end if;
 select * into policy from public.hub_participation_policies where tournament_id=t.id;
 select * into review from public.hub_eligibility_reviews where entry_id=eid;
 -- An explicit positive human review is required even when personal acceptance is optional.
 if policy.tournament_id is null or review.approved is distinct from true or review.policy_version is distinct from policy.version or review.actor_id is distinct from t.organizer_id then return false;end if;
 if (select count(*) from public.hub_entry_players where entry_id=eid)<>t.roster_size then return false;end if;
 if policy.require_acceptance and exists(
  select 1 from public.hub_entry_players ep where ep.entry_id=eid and not exists(
   select 1 from public.hub_entry_attestations a where a.entry_id=eid and a.user_id=ep.user_id and a.policy_version=policy.version and a.accepted
  )
 ) then return false;end if;
 update public.hub_entries set status='approved' where id=eid;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id,details) values(t.id,uid,'auto_admit',eid,jsonb_build_object('policy_version',policy.version,'rules_version',t.rules_version,'review_actor',review.actor_id));
 return true;
end $function$
$captured$)
 ) as functions(name, fingerprint, has_crlf, source)
 loop
  definition := replace(captured.source, chr(13) || chr(10), chr(10));
  if captured.has_crlf then
   -- The catalog header and final newline use LF. The function body uses CRLF.
   definition := split_part(definition, '$function$', 1) || '$function$'
    || replace(split_part(definition, '$function$', 2), chr(10), chr(13) || chr(10))
    || '$function$' || chr(10);
  end if;
  if md5(definition) is distinct from captured.fingerprint then
   raise exception 'Unexpected rollback definition: %', captured.name;
  end if;
  execute definition;
 end loop;
end
$rollback$;

alter policy reviews_private on public.hub_eligibility_reviews using ((EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_eligibility_reviews.entry_id) AND ((t.organizer_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
           FROM hub_entry_players ep
          WHERE ((ep.entry_id = e.id) AND (ep.user_id = ( SELECT auth.uid() AS uid))))))))));

alter policy engine_audit_owner on public.hub_engine_audit using ((EXISTS ( SELECT 1
   FROM hub_tournaments t
  WHERE ((t.id = hub_engine_audit.tournament_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid))))));

alter policy attestations_private on public.hub_entry_attestations using (((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_entry_attestations.entry_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid)))))));

alter policy ops_audit_owner on public.hub_ops_audit using ((EXISTS ( SELECT 1
   FROM hub_tournaments t
  WHERE ((t.id = hub_ops_audit.tournament_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid))))));

alter policy checkin_private on public.hub_player_checkins using (((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_player_checkins.entry_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid)))))));

alter policy referee_read on public.hub_referees using (((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM hub_tournaments
  WHERE ((hub_tournaments.id = hub_referees.tournament_id) AND (hub_tournaments.organizer_id = ( SELECT auth.uid() AS uid)))))));

commit;
