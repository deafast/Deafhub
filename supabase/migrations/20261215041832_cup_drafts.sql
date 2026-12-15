begin;
create table public.hub_dota_cup_drafts (
 id uuid primary key default gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 title text not null check(length(trim(title)) between 3 and 100),
 rules text not null check(length(trim(rules)) between 20 and 12000),
 starts_at timestamptz not null,
 tournament_id uuid unique references public.hub_tournaments(id),
 created_at timestamptz not null default now()
);
alter table public.hub_dota_cup_drafts enable row level security;
revoke all on public.hub_dota_cup_drafts from public,anon,authenticated;
grant select on public.hub_dota_cup_drafts to authenticated;
create policy drafts_own on public.hub_dota_cup_drafts for select to authenticated
using(organizer_id=(select auth.uid()));

create function public.hub_save_dota_cup_draft(draft_title text,draft_rules text,draft_start timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); draft uuid;
begin
 if not hub_internal.can_manage_game(actor,'dota2') then
  raise exception 'Dota organizer required' using errcode='42501';
 end if;
 if draft_start is null or not isfinite(draft_start) or draft_start<=now()
 then raise exception 'Future start required';end if;
 insert into public.hub_dota_cup_drafts(organizer_id,title,rules,starts_at)
 values(actor,trim(draft_title),trim(draft_rules),draft_start) returning id into draft;
 return draft;
end $$;

create function public.hub_publish_dota_cup_draft(draft_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); draft public.hub_dota_cup_drafts; cup uuid;
begin
 if not hub_internal.can_manage_game(actor,'dota2') then
  raise exception 'Dota organizer required' using errcode='42501';
 end if;
 select * into draft from public.hub_dota_cup_drafts where id=draft_id and organizer_id=actor for update;
 if not found then raise exception 'Draft unavailable' using errcode='42501';end if;
 if draft.tournament_id is not null then return draft.tournament_id;end if;
 if draft.starts_at<=now() then raise exception 'Future start required';end if;
 insert into public.hub_tournaments(title,game,organizer_id,starts_at,rules,roster_size)
 values(draft.title,'dota2',actor,draft.starts_at,draft.rules,5) returning id into cup;
 update public.hub_dota_cup_drafts set tournament_id=cup where id=draft.id;
 insert into public.hub_ops_audit(tournament_id,actor_id,action,details)
 values(cup,actor,'publish_dota_draft',jsonb_build_object('draft_id',draft.id));
 return cup;
end $$;
revoke all on function public.hub_save_dota_cup_draft(text,text,timestamptz),public.hub_publish_dota_cup_draft(uuid) from public,anon;
grant execute on function public.hub_save_dota_cup_draft(text,text,timestamptz),public.hub_publish_dota_cup_draft(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
