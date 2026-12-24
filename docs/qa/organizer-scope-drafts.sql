-- Isolated candidate. Requires organizer-scope-foundation.sql and the
-- production private-tournament-drafts migration. Do not apply on its own.
begin;

-- This helper runs with the existing draft RPC's privileges. Its identity
-- is always the authenticated request, including direct PostgREST calls.
create or replace function hub_tournament_drafts.require_organizer(draft_game text)
returns uuid language plpgsql stable set search_path = '' as $$
declare
 actor uuid := auth.uid();
 allowed boolean;
begin
 if draft_game is null or draft_game not in ('cs2','fc') then
  raise exception 'Invalid draft game' using errcode = '22023';
 end if;

 select draft_game = any(access.games)
 into allowed
 from hub_organizer_scope.current_access() as access;

 if actor is null or allowed is distinct from true then
  raise exception 'Organizer access required' using errcode = '42501';
 end if;
 return actor;
end;
$$;

revoke all on function hub_tournament_drafts.require_organizer(text)
 from public, anon, authenticated, service_role;

commit;
