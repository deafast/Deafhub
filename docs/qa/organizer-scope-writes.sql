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

-- The helper narrows existing authority. It does not substitute for the legacy
-- role and tournament ownership checks or independently assigned match duties.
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
$new$  if entry.id is null or not exists(select 1 from public.hub_tournaments where id=entry.tournament_id and organizer_id=uid and hub_organizer_scope.permits_game(uid,game) and status<>'finished') then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if tour.organizer_id is distinct from uid or tour.status='finished' then raise exception 'Organizer required'; end if;$old$,
$new$  if tour.organizer_id is distinct from uid or tour.status='finished' then raise exception 'Organizer required'; end if;
  if not hub_organizer_scope.permits_game(uid,tour.game) then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if match.id is null or not exists(select 1 from public.hub_tournaments where id=match.tournament_id and organizer_id=uid) then raise exception 'Organizer required'; end if;$old$,
$new$  if match.id is null or not exists(select 1 from public.hub_tournaments where id=match.tournament_id and organizer_id=uid and hub_organizer_scope.permits_game(uid,game)) then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  if tour.organizer_id is distinct from uid then raise exception 'Organizer required'; end if;$old$,
$new$  if tour.organizer_id is distinct from uid then raise exception 'Organizer required'; end if;
  if not hub_organizer_scope.permits_game(uid,tour.game) then raise exception 'Organizer required'; end if;$new$),
   ('public.hub_action(text,jsonb)', '968148895d420bc43daa3525be5c129f',
$old$  update public.hub_tournaments set status='closed' where id=(p->>'tournament_id')::uuid and organizer_id=uid and status='open';$old$,
$new$  update public.hub_tournaments set status='closed' where id=(p->>'tournament_id')::uuid and organizer_id=uid and status='open' and hub_organizer_scope.permits_game(uid,game);$new$),
   ('public.hub_checkin_action(text,jsonb)', '4684de392dfcc940a3c7b733838800f9',
$old$  if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;$old$,
$new$  if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) or not hub_organizer_scope.permits_game(uid,t.game) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb)', 'abd0c0e7bdce8b3ccef36582bb26537a',
$old$ if t.id is null or t.organizer_id<>actor or not exists(select 1 from public.hub_organizers where user_id=actor) then raise exception 'Organizer required';end if;$old$,
$new$ if t.id is null or t.organizer_id<>actor or not exists(select 1 from public.hub_organizers where user_id=actor) or not hub_organizer_scope.permits_game(actor,t.game) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_ops_action(text,jsonb)', '06db9a45d0e23f12f530ba96eaaf2d8e',
$old$ if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') and (t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid)) then raise exception 'Organizer required';end if;$old$,
$new$ if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') and (t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) or not hub_organizer_scope.permits_game(uid,t.game)) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_result_action(text,jsonb)', '294a5f5679527c905641d9b88caf85f5',
$old$ is_owner:=t.organizer_id=uid and exists(select 1 from public.hub_organizers where user_id=uid);$old$,
$new$ is_owner:=t.organizer_id=uid and exists(select 1 from public.hub_organizers where user_id=uid) and hub_organizer_scope.permits_game(uid,t.game);$new$),
   ('public.hub_set_auto_admission(uuid,boolean,text)', '6f01507595a34560180a04124631fbd6',
$old$ if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) then raise exception 'Organizer required';end if;$old$,
$new$ if t.organizer_id<>uid or not exists(select 1 from public.hub_organizers where user_id=uid) or not hub_organizer_scope.permits_game(uid,t.game) then raise exception 'Organizer required';end if;$new$),
   ('public.hub_dota_import_access(uuid,text,uuid)', '13ae2636f9c1d8d37deb73fb98f76086',
$old$        or (organizer_id = actor and exists(select 1 from public.hub_organizers o where o.user_id = actor))$old$,
$new$        or (organizer_id = actor and hub_organizer_scope.permits_game(actor,'dota2') and exists(select 1 from public.hub_organizers o where o.user_id = actor))$new$),
   ('public.hub_match_reader(uuid,text)', '962dec46ca58436bbbda005218c85d1b',
$old$  exists(select 1 from public.hub_tournaments where id=tid and organizer_id=auth.uid()) or$old$,
$new$  exists(select 1 from public.hub_tournaments where id=tid and organizer_id=auth.uid() and hub_organizer_scope.permits_game(auth.uid(),game)) or$new$)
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
