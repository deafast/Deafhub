begin;

-- Keep drafts out of the tournament catalog and registration tables.
create table hub_internal.cs2_tournament_drafts (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 request_id uuid not null,
 title text not null check (char_length(title) between 3 and 100),
 rules text not null check (char_length(rules) between 20 and 12000),
 starts_at timestamptz not null,
 roster_size integer not null check (roster_size between 1 and 10),
 tournament_id uuid unique references public.hub_tournaments(id),
 created_at timestamptz not null default now(),
 unique (organizer_id, request_id)
);

alter table hub_internal.cs2_tournament_drafts enable row level security;
revoke all on hub_internal.cs2_tournament_drafts from public, anon, authenticated;

create function public.hub_list_cs2_drafts()
returns table(id uuid, title text, rules text, starts_at timestamptz, roster_size integer)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null or not hub_internal.can_manage_game(actor,'cs2') then
  raise exception 'CS2 organizer required' using errcode='42501';
 end if;
 return query select d.id,d.title,d.rules,d.starts_at,d.roster_size
 from hub_internal.cs2_tournament_drafts d
 where d.organizer_id=actor and d.tournament_id is null
 order by d.created_at desc,d.id
 limit 100;
end $$;

create function public.hub_save_cs2_draft(draft_request uuid, draft_title text, draft_rules text, draft_start timestamptz, draft_roster integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 saved hub_internal.cs2_tournament_drafts;
 draft_id uuid;
begin
 if actor is null or not hub_internal.can_manage_game(actor,'cs2') then
  raise exception 'CS2 organizer required' using errcode='42501';
 end if;
 if draft_request is null or draft_title is null or char_length(trim(draft_title)) not between 3 and 100
    or draft_rules is null or char_length(draft_rules) not between 20 and 12000
    or draft_start is null or not isfinite(draft_start)
    or draft_roster is null or draft_roster not between 1 and 10 then
  raise exception 'Invalid CS2 draft' using errcode='22023';
 end if;
 if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;

 insert into hub_internal.cs2_tournament_drafts(organizer_id,request_id,title,rules,starts_at,roster_size)
 values(actor,draft_request,trim(draft_title),draft_rules,draft_start,draft_roster)
 on conflict (organizer_id,request_id) do nothing returning id into draft_id;
 if draft_id is not null then return draft_id; end if;
 select * into saved from hub_internal.cs2_tournament_drafts d
 where d.organizer_id=actor and d.request_id=draft_request;
 if saved.title is distinct from trim(draft_title) or saved.rules is distinct from draft_rules
    or saved.starts_at is distinct from draft_start or saved.roster_size is distinct from draft_roster then
  raise exception 'Invalid CS2 draft' using errcode='22023';
 end if;
 return saved.id;
end $$;

create function public.hub_publish_cs2_draft(draft_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 draft hub_internal.cs2_tournament_drafts;
 tournament uuid;
begin
 if actor is null or not hub_internal.can_manage_game(actor,'cs2') then
  raise exception 'CS2 organizer required' using errcode='42501';
 end if;
 select * into draft from hub_internal.cs2_tournament_drafts d
 where d.id=draft_id and d.organizer_id=actor for update;
 if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
 if draft.tournament_id is not null then return draft.tournament_id;end if;
 if draft.starts_at<=now() then raise exception 'Choose a future date' using errcode='22023';end if;

 insert into public.hub_tournaments(title,game,organizer_id,starts_at,rules,roster_size,status)
 values(draft.title,'cs2',actor,draft.starts_at,draft.rules,draft.roster_size,'open')
 returning id into tournament;
 update hub_internal.cs2_tournament_drafts set tournament_id=tournament where id=draft.id;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,details)
 values(tournament,actor,'publish_cs2_draft',jsonb_build_object('draft_id',draft.id));
 return tournament;
end $$;

revoke all on function public.hub_list_cs2_drafts(),
 public.hub_save_cs2_draft(uuid,text,text,timestamptz,integer),
 public.hub_publish_cs2_draft(uuid) from public, anon, authenticated;
grant execute on function public.hub_list_cs2_drafts(),
 public.hub_save_cs2_draft(uuid,text,text,timestamptz,integer),
 public.hub_publish_cs2_draft(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
