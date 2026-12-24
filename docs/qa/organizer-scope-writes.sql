-- Isolated candidate: organizer write RPCs and two protected match readers.
-- Do not activate assignments.
-- Requires organizer-scope-foundation.sql. Exact production RPC fingerprints
-- prevent replacement if deployment changes any of these definitions.
begin;

create function hub_organizer_scope.permits_game(actor uuid, target_game text)
returns boolean
language sql stable set search_path = '' as $$
 select actor is not null and (
  not exists(select 1 from hub_organizer_scope.scoped_organizers where user_id = actor)
  or exists(select 1 from hub_organizer_scope.owners where user_id = actor)
  or exists(select 1 from hub_organizer_scope.games where user_id = actor and game = target_game)
 );
$$;
revoke all on function hub_organizer_scope.permits_game(uuid,text) from public, anon, authenticated, service_role;

create function hub_organizer_scope.can_manage(actor uuid, organizer uuid, target_game text, require_legacy_role boolean)
returns boolean language sql stable set search_path = '' as $manage$
 select actor is not null and (
  (coalesce(target_game in ('dota2','cs2','fc'),false) and exists(
   select 1 from hub_organizer_scope.owners where user_id=actor
  ))
  or (organizer is not distinct from actor
   and hub_organizer_scope.permits_game(actor,target_game)
   and (not require_legacy_role or exists(select 1 from public.hub_organizers where user_id=actor)))
 );
$manage$;
revoke all on function hub_organizer_scope.can_manage(uuid,uuid,text,boolean) from public, anon, authenticated, service_role;

-- Independently assigned participant and referee permissions are unchanged.
do $patch$
declare
 patch record;
 definition text;
 patched_definition text;
 signature text;
begin
 for patch in
  select routine, fingerprint, old_text, new_text
  from (values
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer access required'; end if;$old$,
$new$  if not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer access required'; end if;
  if not hub_organizer_scope.permits_game(uid,p->>'game') then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if entry.id is null or not exists(select 1 from public.hub_tournaments where id=entry.tournament_id and organizer_id=uid and status<>'finished') then raise exception 'Organizer required'; end if;$old$,
$new$  if entry.id is null or not exists(select 1 from public.hub_tournaments where id=entry.tournament_id and hub_organizer_scope.can_manage(uid,organizer_id,game,false) and status<>'finished') then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if tour.organizer_id is distinct from uid or tour.status='finished' then raise exception 'Organizer required'; end if;$old$,
$new$  if not hub_organizer_scope.can_manage(uid,tour.organizer_id,tour.game,false) or tour.status='finished' then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if match.id is null or not exists(select 1 from public.hub_tournaments where id=match.tournament_id and organizer_id=uid) then raise exception 'Organizer required'; end if;$old$,
$new$  if match.id is null or not exists(select 1 from public.hub_tournaments where id=match.tournament_id and hub_organizer_scope.can_manage(uid,organizer_id,game,false)) then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if tour.organizer_id is distinct from uid then raise exception 'Organizer required'; end if;$old$,
$new$  if not hub_organizer_scope.can_manage(uid,tour.organizer_id,tour.game,false) then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  update public.hub_tournaments set status='closed' where id=(p->>'tournament_id')::uuid and organizer_id=uid and status='open';$old$,
$new$  update public.hub_tournaments set status='closed' where id=(p->>'tournament_id')::uuid and status='open' and hub_organizer_scope.can_manage(uid,organizer_id,game,false);$new$),
   ('public.hub_checkin_action(text,jsonb)', '4684de392dfcc940a3c7b733838800f9',
$old$  if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;$old$,
$new$  if not hub_organizer_scope.can_manage(uid,t.organizer_id,t.game,true) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb)', 'abd0c0e7bdce8b3ccef36582bb26537a',
$old$ if t.id is null or t.organizer_id<>actor or not exists(select 1 from public.hub_organizers where user_id=actor) then raise exception 'Organizer required';end if;$old$,
$new$ if t.id is null or not hub_organizer_scope.can_manage(actor,t.organizer_id,t.game,true) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_ops_action(text,jsonb)', '06db9a45d0e23f12f530ba96eaaf2d8e',
$old$ if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') and (t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid)) then raise exception 'Organizer required';end if;$old$,
$new$ if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') and not hub_organizer_scope.can_manage(uid,t.organizer_id,t.game,true) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_result_action(text,jsonb)', '294a5f5679527c905641d9b88caf85f5',
$old$ is_owner:=t.organizer_id=uid and exists(select 1 from public.hub_organizers where user_id=uid);$old$,
$new$ is_owner:=hub_organizer_scope.can_manage(uid,t.organizer_id,t.game,true);$new$),
   ('public.hub_set_auto_admission(uuid,boolean,text)', '6f01507595a34560180a04124631fbd6',
$old$ if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;$old$,
$new$ if not hub_organizer_scope.can_manage(uid,t.organizer_id,t.game,true) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_dota_import_access(uuid,text,uuid)', '13ae2636f9c1d8d37deb73fb98f76086',
$old$        or (organizer_id = actor and exists(select 1 from public.hub_organizers o where o.user_id = actor))$old$,
$new$        or hub_organizer_scope.can_manage(actor,organizer_id,'dota2',true)$new$),
   ('public.hub_match_reader(uuid,text)', '962dec46ca58436bbbda005218c85d1b',
$old$  exists(select 1 from public.hub_tournaments where id=tid and organizer_id=auth.uid()) or$old$,
$new$  exists(select 1 from public.hub_tournaments where id=tid and hub_organizer_scope.can_manage(auth.uid(),organizer_id,game,false)) or$new$),
   ('public.hub_try_auto_admit(uuid)', 'bab728c878759a888938fa7588bff7bd',
$old$ if not exists(select 1 from public.hub_admission_rules where tournament_id=t.id and enabled) or not exists(select 1 from public.hub_organizers where user_id=t.organizer_id) then return false;end if;$old$,
$new$ if not exists(select 1 from public.hub_admission_rules where tournament_id=t.id and enabled) then return false;end if;$new$),
   ('public.hub_try_auto_admit(uuid)', 'bab728c878759a888938fa7588bff7bd',
$old$ if policy.tournament_id is null or review.approved is distinct from true or review.policy_version is distinct from policy.version or review.actor_id is distinct from t.organizer_id then return false;end if;$old$,
$new$ if policy.tournament_id is null or review.approved is distinct from true or review.policy_version is distinct from policy.version or not hub_organizer_scope.can_manage(review.actor_id,t.organizer_id,t.game,true) then return false;end if;$new$)
  ) as patches(routine, fingerprint, old_text, new_text)
  order by routine, old_text
 loop
  if signature is distinct from patch.routine then
   if signature is not null then
    execute patched_definition;
   end if;
   signature := patch.routine;
   definition := pg_get_functiondef(signature::regprocedure);
   if md5(definition) is distinct from patch.fingerprint then
    raise exception 'Unexpected organizer RPC definition: %', signature;
   end if;
   -- Normalize source line endings after verifying the unmodified fingerprint.
   patched_definition := replace(definition, chr(13) || chr(10), chr(10));
  end if;
  if length(patched_definition) - length(replace(patched_definition, patch.old_text, ''))
      <> length(patch.old_text) then
   raise exception 'Expected one organizer RPC anchor: %', signature;
  end if;
  patched_definition := replace(patched_definition, patch.old_text, patch.new_text);
 end loop;
 execute patched_definition;
end
$patch$;

commit;
