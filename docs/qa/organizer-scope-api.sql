-- Isolated candidate. Requires the organizer scope foundation, writes and reads.
begin;

create table hub_organizer_scope.assignment_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 target_id uuid not null,
 game text not null check (game in ('dota2','cs2','fc')),
 created_at timestamptz not null default now()
);
alter table hub_organizer_scope.assignment_audit enable row level security;
revoke all on hub_organizer_scope.assignment_audit from public, anon, authenticated, service_role;

create function public.hub_my_organizer_access()
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(
  (select jsonb_build_object('kind',a.access_kind,'games',a.games)
   from hub_organizer_scope.current_access() a),
  jsonb_build_object('kind','none','games',array[]::text[])
 );
$$;
revoke all on function public.hub_my_organizer_access() from public, anon, authenticated, service_role;
grant execute on function public.hub_my_organizer_access() to authenticated;

create function public.hub_assign_scoped_organizer(confirmed_email text, target_game text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := auth.uid();
 email_key text := pg_catalog.lower(pg_catalog.btrim(confirmed_email));
 candidate record;
 target uuid;
 inserted integer;
begin
 if actor is null or not exists(
  select 1 from hub_organizer_scope.owners where user_id=actor
 ) then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 if target_game is null or target_game not in ('dota2','cs2','fc')
  or email_key is null or pg_catalog.length(email_key)>254
  or email_key !~ '^[^@[:space:]]+@[^@[:space:]]+$'
  or email_key like '%.invalid' then
  raise exception 'Invalid organizer assignment' using errcode='22023';
 end if;

 -- Lock the matching Auth row and reject ambiguous addresses before granting.
 for candidate in
  select u.id, u.email_confirmed_at, u.is_anonymous
  from auth.users u where pg_catalog.lower(u.email)=email_key
  order by u.id for update
 loop
  if target is not null or candidate.email_confirmed_at is null
   or candidate.is_anonymous is distinct from false then
   raise exception 'Eligible account not found' using errcode='22023';
  end if;
  target := candidate.id;
 end loop;
 if target is null or exists(select 1 from hub_organizer_scope.owners where user_id=target) then
  raise exception 'Eligible account not found' using errcode='22023';
 end if;

 insert into public.hub_organizers(user_id) values(target)
 on conflict(user_id) do nothing;
 get diagnostics inserted = row_count;
 if inserted=1 then
  insert into hub_organizer_scope.scoped_organizers(user_id) values(target);
 elsif not exists(select 1 from hub_organizer_scope.scoped_organizers where user_id=target) then
  -- Converting legacy access requires a separate explicit decision.
  raise exception 'Legacy organizer assignment unchanged' using errcode='22023';
 end if;

 insert into hub_organizer_scope.games(user_id,game) values(target,target_game)
 on conflict(user_id,game) do nothing;
 get diagnostics inserted = row_count;
 if inserted=1 then
  insert into hub_organizer_scope.assignment_audit(actor_id,target_id,game)
  values(actor,target,target_game);
 end if;
 return jsonb_build_object('saved',true);
end;
$$;
revoke all on function public.hub_assign_scoped_organizer(text,text) from public, anon, authenticated, service_role;
grant execute on function public.hub_assign_scoped_organizer(text,text) to authenticated;

commit;
