begin;

alter table hub_internal.cs2_tournament_drafts
 add column revision integer not null default 1,
 add column last_edit_request uuid;

create function public.hub_list_cs2_drafts_versioned()
returns table(id uuid,title text,rules text,starts_at timestamptz,roster_size integer,revision integer)
language sql stable security definer set search_path='' as $$
 select d.id,d.title,d.rules,d.starts_at,d.roster_size,d.revision
 from public.hub_list_cs2_drafts() legacy
 join hub_internal.cs2_tournament_drafts d on d.id=legacy.id
 order by d.created_at desc,d.id;
$$;

create function public.hub_edit_cs2_draft(draft_id uuid,expected_revision integer,draft_request uuid,
 draft_title text,draft_rules text,draft_start timestamptz,draft_roster integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 saved hub_internal.cs2_tournament_drafts;
 clean_title text := trim(draft_title);
begin
 if actor is null or not hub_internal.can_manage_game(actor,'cs2') then
  raise exception 'CS2 organizer required' using errcode='42501';
 end if;
 if draft_request is null or expected_revision is null or expected_revision < 1
    or clean_title is null or char_length(clean_title) not between 3 and 100
    or draft_rules is null or char_length(draft_rules) not between 20 and 12000
    or draft_start is null or not isfinite(draft_start)
    or draft_roster is null or draft_roster not between 1 and 10 then
  raise exception 'Invalid CS2 draft' using errcode='22023';
 end if;
 select * into saved from hub_internal.cs2_tournament_drafts d
 where d.id=draft_id and d.organizer_id=actor for update;
 if not found or saved.tournament_id is not null then
  raise exception 'Draft unavailable' using errcode='42501';
 end if;
 if saved.last_edit_request=draft_request and saved.revision-1=expected_revision
    and saved.title=clean_title and saved.rules=draft_rules
    and saved.starts_at=draft_start and saved.roster_size=draft_roster then return saved.id;end if;
 if saved.revision<>expected_revision or saved.last_edit_request=draft_request then
  raise exception 'CS2 draft changed' using errcode='40001';
 end if;
 if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
 update hub_internal.cs2_tournament_drafts set title=clean_title,rules=draft_rules,
  starts_at=draft_start,roster_size=draft_roster,revision=saved.revision+1,last_edit_request=draft_request
 where id=saved.id;
 return saved.id;
end $$;

alter function public.hub_publish_cs2_draft(uuid) set schema hub_internal;
revoke all on function hub_internal.hub_publish_cs2_draft(uuid) from public,anon,authenticated;

create function public.hub_publish_cs2_draft_versioned(draft_id uuid,expected_revision integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 saved_revision integer;
begin
 if actor is null or not hub_internal.can_manage_game(actor,'cs2') then
  raise exception 'CS2 organizer required' using errcode='42501';
 end if;
 select d.revision into saved_revision from hub_internal.cs2_tournament_drafts d
 where d.id=draft_id and d.organizer_id=actor for update;
 if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
 if saved_revision is distinct from expected_revision then
  raise exception 'CS2 draft changed' using errcode='40001';
 end if;
 return hub_internal.hub_publish_cs2_draft(draft_id);
end $$;

create function public.hub_publish_cs2_draft(draft_id uuid)
returns uuid language sql security definer set search_path='' as $$
 select public.hub_publish_cs2_draft_versioned(draft_id,1);
$$;

revoke all on function public.hub_list_cs2_drafts_versioned(),
 public.hub_edit_cs2_draft(uuid,integer,uuid,text,text,timestamptz,integer),
 public.hub_publish_cs2_draft_versioned(uuid,integer),
 public.hub_publish_cs2_draft(uuid) from public,anon,authenticated;
grant execute on function public.hub_list_cs2_drafts_versioned(),
 public.hub_edit_cs2_draft(uuid,integer,uuid,text,text,timestamptz,integer),
 public.hub_publish_cs2_draft_versioned(uuid,integer),
 public.hub_publish_cs2_draft(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
