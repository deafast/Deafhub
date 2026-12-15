begin;
create table hub_internal.tournament_assistants (
 tournament_id uuid not null references public.hub_tournaments(id),
 user_id uuid not null references auth.users(id),
 primary key(tournament_id,user_id)
);
alter table hub_internal.tournament_assistants enable row level security;

create function public.hub_set_tournament_assistant(tid uuid,subject uuid,enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 perform hub_internal.assert_tournament_scope(actor,tid);
 if not exists(select 1 from public.hub_tournaments where id=tid and organizer_id=actor)
    and not exists(select 1 from hub_internal.site_owners where user_id=actor)
 then raise exception 'Organizer required' using errcode='42501';end if;
 if subject is null or enabled is null then raise exception 'Invalid assistant assignment';end if;
 if enabled then
  insert into hub_internal.tournament_assistants values(tid,subject) on conflict do nothing;
 else
  delete from hub_internal.tournament_assistants where tournament_id=tid and user_id=subject;
 end if;
 if found then
  insert into public.hub_ops_audit(tournament_id,actor_id,action,details)
  values(tid,actor,'assistant_assignment',jsonb_build_object('user_id',subject,'enabled',enabled));
 end if;
end $$;

create function public.hub_tournament_staff(tid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from hub_internal.tournament_assistants where tournament_id=tid and user_id=auth.uid())
$$;
create policy assistant_reviews on public.hub_eligibility_reviews for select to authenticated
using (public.hub_tournament_staff((select tournament_id from public.hub_entries where id=entry_id)));

create or replace function public.hub_ops_action(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); tid uuid; eid uuid;
 policy public.hub_participation_policies; approved boolean; reason text;
begin
 if p ? 'entry_id' then
  eid:=(p->>'entry_id')::uuid;
  select tournament_id into tid from public.hub_entries where id=eid;
 else
  tid:=(p->>'tournament_id')::uuid;
 end if;
 if action='review_eligibility' and tid is not null then
  perform 1 from public.hub_tournaments where id=tid for update;
  if public.hub_tournament_staff(tid) then
   if exists(select 1 from public.hub_engines where tournament_id=tid)
      or exists(select 1 from public.hub_tournaments where id=tid and status='finished')
   then raise exception 'Participation rules are locked';end if;
   select * into policy from public.hub_participation_policies where tournament_id=tid;
   if policy.version is null or (p->>'policy_version')::uuid is distinct from policy.version
   then raise exception 'Read the current participation rules';end if;
   approved:=(p->>'approved')::boolean;
   reason:=trim(p->>'reason');
   if approved is null or reason is null or length(reason) not between 3 and 500
   then raise exception 'Invalid eligibility review';end if;
   insert into public.hub_eligibility_reviews(entry_id,policy_version,approved,reason,actor_id)
   values(eid,policy.version,approved,reason,actor)
   on conflict(entry_id) do update set policy_version=excluded.policy_version,approved=excluded.approved,
     reason=excluded.reason,actor_id=excluded.actor_id,updated_at=now();
   insert into public.hub_ops_audit(tournament_id,actor_id,action,entry_id,details)
   values(tid,actor,'assistant_review',eid,jsonb_build_object('approved',approved,'policy_version',policy.version));
   return jsonb_build_object('saved',true);
  end if;
 end if;
 if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') then
  perform hub_internal.assert_tournament_scope(actor,tid);
 end if;
 return hub_internal.hub_ops_action(action,p);
end $$;
revoke all on function public.hub_set_tournament_assistant(uuid,uuid,boolean),public.hub_tournament_staff(uuid) from public,anon;
grant execute on function public.hub_set_tournament_assistant(uuid,uuid,boolean),public.hub_tournament_staff(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
