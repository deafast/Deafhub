begin;

create table hub_internal.fc_tournament_drafts (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 request_id uuid not null,
 last_edit_request uuid,
 revision integer not null default 1,
 title text not null check (char_length(title) between 3 and 100),
 rules text not null check (char_length(rules) between 20 and 12000),
 starts_at timestamptz not null check (isfinite(starts_at)),
 tournament_id uuid unique references public.hub_tournaments(id),
 created_at timestamptz not null default now(),
 unique (organizer_id, request_id)
);

alter table hub_internal.fc_tournament_drafts enable row level security;
revoke all on hub_internal.fc_tournament_drafts from public, anon, authenticated;

create function public.hub_list_fc_drafts()
returns table(id uuid, title text, rules text, starts_at timestamptz, revision integer)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null or not hub_internal.can_manage_game(actor,'fc') then
  raise exception 'FC organizer required' using errcode='42501';
 end if;
 return query select d.id,d.title,d.rules,d.starts_at,d.revision
 from hub_internal.fc_tournament_drafts d
 where d.organizer_id=actor and d.tournament_id is null
 order by d.created_at desc,d.id limit 100;
end $$;

create function public.hub_save_fc_draft(draft_request uuid, draft_title text, draft_rules text,
 draft_start timestamptz, draft_id uuid, expected_revision integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 saved hub_internal.fc_tournament_drafts;
 clean_title text := trim(draft_title);
begin
 if actor is null or not hub_internal.can_manage_game(actor,'fc') then
  raise exception 'FC organizer required' using errcode='42501';
 end if;
 if draft_request is null or clean_title is null or char_length(clean_title) not between 3 and 100
    or draft_rules is null or char_length(draft_rules) not between 20 and 12000
    or draft_start is null or not isfinite(draft_start)
    or (draft_id is null) <> (expected_revision is null) then
  raise exception 'Invalid FC draft' using errcode='22023';
 end if;
 if draft_id is null then
  if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
  insert into hub_internal.fc_tournament_drafts(organizer_id,request_id,title,rules,starts_at)
  values(actor,draft_request,clean_title,draft_rules,draft_start)
  on conflict (organizer_id,request_id) do nothing returning * into saved;
  if found then return saved.id;end if;
  select * into saved from hub_internal.fc_tournament_drafts d
  where d.organizer_id=actor and d.request_id=draft_request for update;
  if saved.tournament_id is null and saved.revision=1 and saved.title=clean_title
     and saved.rules=draft_rules and saved.starts_at=draft_start then return saved.id;end if;
 else
  select * into saved from hub_internal.fc_tournament_drafts d
  where d.organizer_id=actor and d.id=draft_id for update;
  if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
  if saved.tournament_id is null and saved.last_edit_request=draft_request
     and saved.revision-1=expected_revision and saved.title=clean_title
     and saved.rules=draft_rules and saved.starts_at=draft_start then return saved.id;end if;
  if saved.tournament_id is null and saved.revision=expected_revision then
   if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
   update hub_internal.fc_tournament_drafts
   set title=clean_title,rules=draft_rules,starts_at=draft_start,
       revision=saved.revision+1,last_edit_request=draft_request
   where id=saved.id;
   return saved.id;
  end if;
 end if;
 raise exception 'FC draft changed' using errcode='40001';
end $$;

create function public.hub_publish_fc_draft(draft_id uuid, expected_revision integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 draft hub_internal.fc_tournament_drafts;
 tournament uuid;
begin
 if actor is null or not hub_internal.can_manage_game(actor,'fc') then
  raise exception 'FC organizer required' using errcode='42501';
 end if;
 select * into draft from hub_internal.fc_tournament_drafts d
 where d.id=draft_id and d.organizer_id=actor for update;
 if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
 if draft.revision is distinct from expected_revision then
  raise exception 'FC draft changed' using errcode='40001';
 end if;
 if draft.tournament_id is not null then return draft.tournament_id;end if;
 if draft.starts_at<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
 insert into public.hub_tournaments(title,game,organizer_id,starts_at,rules,roster_size,status)
 values(draft.title,'fc',actor,draft.starts_at,draft.rules,1,'open')
 returning id into tournament;
 update hub_internal.fc_tournament_drafts set tournament_id=tournament where id=draft.id;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,details)
 values(tournament,actor,'publish_fc_draft',jsonb_build_object('draft_id',draft.id));
 return tournament;
end $$;

revoke all on function public.hub_list_fc_drafts(),
 public.hub_save_fc_draft(uuid,text,text,timestamptz,uuid,integer),
 public.hub_publish_fc_draft(uuid,integer) from public, anon, authenticated;
grant execute on function public.hub_list_fc_drafts(),
 public.hub_save_fc_draft(uuid,text,text,timestamptz,uuid,integer),
 public.hub_publish_fc_draft(uuid,integer) to authenticated;

notify pgrst,'reload schema';
commit;
