begin;

create schema hub_tournament_drafts;
revoke all on schema hub_tournament_drafts from public, anon, authenticated;

create table hub_tournament_drafts.drafts (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 game text not null check (game in ('cs2','fc')),
 request_id uuid not null,
 last_edit_request uuid,
 revision integer not null default 1,
 title text not null check (char_length(title) between 3 and 100),
 rules text not null check (char_length(rules) between 20 and 12000),
 starts_at timestamptz not null check (isfinite(starts_at)),
 roster_size integer not null check (roster_size between 1 and 10 and (game <> 'fc' or roster_size = 1)),
 tournament_id uuid unique references public.hub_tournaments(id),
 created_at timestamptz not null default now(),
 unique (organizer_id, game, request_id)
);

alter table hub_tournament_drafts.drafts enable row level security;
revoke all on hub_tournament_drafts.drafts from public, anon, authenticated;

create function hub_tournament_drafts.require_organizer(draft_game text)
returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if draft_game is null or draft_game not in ('cs2','fc') then
  raise exception 'Invalid draft game' using errcode='22023';
 end if;
 if actor is null or not exists(select 1 from public.hub_organizers where user_id=actor) then
  raise exception 'Organizer access required' using errcode='42501';
 end if;
 return actor;
end $$;

create function public.hub_list_private_tournament_drafts(draft_game text)
returns table(id uuid,title text,rules text,starts_at timestamptz,roster_size integer,revision integer)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := hub_tournament_drafts.require_organizer(draft_game);
begin
 return query select d.id,d.title,d.rules,d.starts_at,d.roster_size,d.revision
 from hub_tournament_drafts.drafts d
 where d.organizer_id=actor and d.game=draft_game and d.tournament_id is null
 order by d.created_at desc,d.id limit 100;
end $$;

create function public.hub_save_private_tournament_draft(
 draft_game text,draft_request uuid,draft_title text,draft_rules text,
 draft_start timestamptz,draft_roster integer,draft_id uuid,expected_revision integer
)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := hub_tournament_drafts.require_organizer(draft_game);
 saved hub_tournament_drafts.drafts;
 clean_title text := trim(draft_title);
begin
 if draft_request is null or clean_title is null or char_length(clean_title) not between 3 and 100
    or draft_rules is null or char_length(draft_rules) not between 20 and 12000
    or draft_start is null or not isfinite(draft_start)
    or draft_roster is null or draft_roster not between 1 and 10
    or (draft_game='fc' and draft_roster<>1)
    or (draft_id is null) <> (expected_revision is null) then
  raise exception 'Invalid tournament draft' using errcode='22023';
 end if;
 if draft_id is null then
  if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
  insert into hub_tournament_drafts.drafts(organizer_id,game,request_id,title,rules,starts_at,roster_size)
  values(actor,draft_game,draft_request,clean_title,draft_rules,draft_start,draft_roster)
  on conflict (organizer_id,game,request_id) do nothing returning * into saved;
  if found then return saved.id;end if;
  select * into saved from hub_tournament_drafts.drafts d
  where d.organizer_id=actor and d.game=draft_game and d.request_id=draft_request for update;
 else
  select * into saved from hub_tournament_drafts.drafts d
  where d.organizer_id=actor and d.game=draft_game and d.id=draft_id for update;
  if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
  if saved.tournament_id is null and saved.revision=expected_revision then
   if draft_start<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
   update hub_tournament_drafts.drafts
   set title=clean_title,rules=draft_rules,starts_at=draft_start,roster_size=draft_roster,
       revision=saved.revision+1,last_edit_request=draft_request
   where id=saved.id;
   return saved.id;
  end if;
 end if;
 if saved.tournament_id is null and saved.title=clean_title and saved.rules=draft_rules
    and saved.starts_at=draft_start and saved.roster_size=draft_roster
    and ((draft_id is null and saved.revision=1) or
         (saved.last_edit_request=draft_request and saved.revision-1=expected_revision)) then
  return saved.id;
 end if;
 raise exception 'Tournament draft changed' using errcode='40001';
end $$;

create function public.hub_publish_private_tournament_draft(draft_game text,draft_id uuid,expected_revision integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := hub_tournament_drafts.require_organizer(draft_game);
 draft hub_tournament_drafts.drafts;
 tournament uuid;
begin
 select * into draft from hub_tournament_drafts.drafts d
 where d.id=draft_id and d.organizer_id=actor and d.game=draft_game for update;
 if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
 if draft.revision is distinct from expected_revision then
  raise exception 'Tournament draft changed' using errcode='40001';
 end if;
 if draft.tournament_id is not null then return draft.tournament_id;end if;
 if draft.starts_at<=now() then raise exception 'Choose a future date' using errcode='22023';end if;
 -- Same columns and registration default as hub_action('create_tournament'), with the new ID retained atomically.
 insert into public.hub_tournaments(title,game,organizer_id,starts_at,rules,roster_size)
 values(draft.title,draft.game,actor,draft.starts_at,draft.rules,draft.roster_size)
 returning id into tournament;
 update hub_tournament_drafts.drafts set tournament_id=tournament where id=draft.id;
 return tournament;
end $$;

revoke all on function hub_tournament_drafts.require_organizer(text),
 public.hub_list_private_tournament_drafts(text),
 public.hub_save_private_tournament_draft(text,uuid,text,text,timestamptz,integer,uuid,integer),
 public.hub_publish_private_tournament_draft(text,uuid,integer) from public, anon, authenticated;
grant execute on function public.hub_list_private_tournament_drafts(text),
 public.hub_save_private_tournament_draft(text,uuid,text,text,timestamptz,integer,uuid,integer),
 public.hub_publish_private_tournament_draft(text,uuid,integer) to authenticated;

notify pgrst,'reload schema';
commit;
