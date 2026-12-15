begin;
create schema if not exists hub_internal;
revoke all on schema hub_internal from public, anon, authenticated;

-- Provision the first owner explicitly with a database administrator.
create table hub_internal.site_owners (
 user_id uuid primary key references auth.users(id)
);
create table hub_internal.organizer_games (
 user_id uuid not null references auth.users(id),
 game text not null check (game in ('dota2','cs2','fc')),
 primary key (user_id, game)
);
create table hub_internal.organizer_game_audit (
 actor_id uuid not null references auth.users(id),
 subject_id uuid not null references auth.users(id),
 game text not null,
 enabled boolean not null,
 changed_at timestamptz not null default clock_timestamp()
);
alter table hub_internal.site_owners enable row level security;
alter table hub_internal.organizer_games enable row level security;
alter table hub_internal.organizer_game_audit enable row level security;

create function hub_internal.can_manage_game(actor uuid, target_game text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from hub_internal.site_owners where user_id=actor)
 or exists(select 1 from hub_internal.organizer_games where user_id=actor and game=target_game)
$$;

create function public.hub_set_organizer_game(subject uuid, target_game text, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if not exists(select 1 from hub_internal.site_owners where user_id=actor)
 then raise exception 'Owner required' using errcode='42501'; end if;
 if subject is null or target_game is null or target_game not in ('dota2','cs2','fc') or enabled is null
 then raise exception 'Invalid organizer assignment'; end if;

 perform pg_advisory_xact_lock(hashtextextended(subject::text, 7793));
 if enabled then
  insert into public.hub_organizers values(subject) on conflict do nothing;
  insert into hub_internal.organizer_games values(subject,target_game) on conflict do nothing;
 else
  delete from hub_internal.organizer_games where user_id=subject and game=target_game;
 end if;
 if found then
  insert into hub_internal.organizer_game_audit(actor_id,subject_id,game,enabled)
  values(actor,subject,target_game,enabled);
 end if;
end $$;
revoke all on function public.hub_set_organizer_game(uuid,text,boolean) from public,anon;
grant execute on function public.hub_set_organizer_game(uuid,text,boolean) to authenticated;

-- Guard the existing browser RPC and bracket RPC without changing player actions.
alter function public.hub_action(text,jsonb) set schema hub_internal;
revoke all on function hub_internal.hub_action(text,jsonb) from public,anon,authenticated;
create function public.hub_action(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); target_game text; tournament uuid; result jsonb;
begin
 if action='create_tournament' then
  target_game:=p->>'game';
 elsif action='review_entry' then
  select tournament_id into tournament from public.hub_entries where id=(p->>'entry_id')::uuid;
 elsif action='finish_match' then
  select tournament_id into tournament from public.hub_matches where id=(p->>'match_id')::uuid;
 elsif action in ('create_match','finish_tournament','close_tournament') then
  tournament:=(p->>'tournament_id')::uuid;
 end if;
 if action in ('review_entry','finish_match','create_match','finish_tournament','close_tournament') then
  select game into target_game from public.hub_tournaments where id=tournament for update;
 end if;
 if action in ('create_tournament','review_entry','finish_match','create_match','finish_tournament','close_tournament')
    and (target_game is null or not hub_internal.can_manage_game(actor,target_game))
 then raise exception 'Organizer game assignment required' using errcode='42501'; end if;
 result:=hub_internal.hub_action(action,p);
 if tournament is not null then
  insert into public.hub_ops_audit(tournament_id,actor_id,action,details)
  values(tournament,actor,'legacy_'||action,jsonb_strip_nulls(jsonb_build_object('entry_id',p->'entry_id','match_id',p->'match_id','entry_a',p->'entry_a','entry_b',p->'entry_b','starts_at',p->'starts_at','status',p->'status','score_a',p->'score_a','score_b',p->'score_b')));
 end if;
 return result;
end $$;
revoke all on function public.hub_action(text,jsonb) from public,anon;
grant execute on function public.hub_action(text,jsonb) to authenticated;

alter function public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb) set schema hub_internal;
revoke all on function hub_internal.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
create function public.hub_engine_commit(tid uuid, actor uuid, expected integer, request_id uuid, command jsonb, next_state jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target_game text;
begin
 select game into target_game from public.hub_tournaments where id=tid for update;
 if target_game is null or not hub_internal.can_manage_game(actor,target_game)
 then raise exception 'Organizer game assignment required' using errcode='42501'; end if;
 return hub_internal.hub_engine_commit(tid,actor,expected,request_id,command,next_state);
end $$;
revoke all on function public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb) to service_role;
create function hub_internal.assert_tournament_scope(actor uuid, tid uuid)
returns void language plpgsql set search_path='' as $$
declare target_game text;
begin
 select game into target_game from public.hub_tournaments where id=tid for update;
 if target_game is null or not hub_internal.can_manage_game(actor,target_game)
 then raise exception 'Organizer game assignment required' using errcode='42501'; end if;
end $$;

alter function public.hub_ops_action(text,jsonb) set schema hub_internal;
revoke all on function hub_internal.hub_ops_action(text,jsonb) from public,anon,authenticated;
create function public.hub_ops_action(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if action in ('set_policy','review_eligibility','issue_awards','revoke_awards') then
  perform hub_internal.assert_tournament_scope(auth.uid(),case when p ? 'entry_id' then (select tournament_id from public.hub_entries where id=(p->>'entry_id')::uuid) else (p->>'tournament_id')::uuid end);
 end if;
 return hub_internal.hub_ops_action(action,p);
end $$;
revoke all on function public.hub_ops_action(text,jsonb) from public,anon;
grant execute on function public.hub_ops_action(text,jsonb) to authenticated;

alter function public.hub_checkin_action(text,jsonb) set schema hub_internal;
revoke all on function hub_internal.hub_checkin_action(text,jsonb) from public,anon,authenticated;
create function public.hub_checkin_action(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if action='configure' then
  perform hub_internal.assert_tournament_scope(auth.uid(),(p->>'tournament_id')::uuid);
 end if;
 return hub_internal.hub_checkin_action(action,p);
end $$;
revoke all on function public.hub_checkin_action(text,jsonb) from public,anon;
grant execute on function public.hub_checkin_action(text,jsonb) to authenticated;

alter function public.hub_result_action(text,jsonb) set schema hub_internal;
revoke all on function hub_internal.hub_result_action(text,jsonb) from public,anon,authenticated;
create function public.hub_result_action(action text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if action in ('configure','assign_referee') or (action='decide' and exists(select 1 from public.hub_tournaments where id=(p->>'tournament_id')::uuid and organizer_id=auth.uid())) then
  perform hub_internal.assert_tournament_scope(auth.uid(),(p->>'tournament_id')::uuid);
 end if;
 return hub_internal.hub_result_action(action,p);
end $$;
revoke all on function public.hub_result_action(text,jsonb) from public,anon;
grant execute on function public.hub_result_action(text,jsonb) to authenticated;

alter function public.hub_set_auto_admission(uuid,boolean,text) set schema hub_internal;
revoke all on function hub_internal.hub_set_auto_admission(uuid,boolean,text) from public,anon,authenticated;
create function public.hub_set_auto_admission(tid uuid,enabled_value boolean,reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform hub_internal.assert_tournament_scope(auth.uid(),tid);
 return hub_internal.hub_set_auto_admission(tid,enabled_value,reason);
end $$;
revoke all on function public.hub_set_auto_admission(uuid,boolean,text) from public,anon;
grant execute on function public.hub_set_auto_admission(uuid,boolean,text) to authenticated;
create function public.hub_is_site_owner() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from hub_internal.site_owners where user_id=auth.uid())
$$;
revoke all on function public.hub_is_site_owner() from public,anon;
grant execute on function public.hub_is_site_owner() to authenticated;
notify pgrst,'reload schema';
commit;