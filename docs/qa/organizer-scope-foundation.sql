-- Candidate for isolated verification. Do not apply to a hosted database.
begin;

create schema hub_organizer_scope;
revoke all on schema hub_organizer_scope from public, anon, authenticated, service_role;

create table hub_organizer_scope.owners (
 user_id uuid primary key references public.hub_organizers(user_id) on delete cascade
);
create table hub_organizer_scope.scoped_organizers (
 user_id uuid primary key references public.hub_organizers(user_id) on delete cascade
);
create table hub_organizer_scope.games (
 user_id uuid not null references hub_organizer_scope.scoped_organizers(user_id) on delete cascade,
 game text not null check (game in ('dota2','cs2','fc')),
 primary key (user_id, game)
);

alter table hub_organizer_scope.owners enable row level security;
alter table hub_organizer_scope.scoped_organizers enable row level security;
alter table hub_organizer_scope.games enable row level security;
revoke all on all tables in schema hub_organizer_scope from public, anon, authenticated, service_role;

-- A scoped marker survives removal of the last game so access fails closed.
-- Reads follow the caller's current identity. Only trusted SQL may use this helper.
create function hub_organizer_scope.current_access()
returns table(access_kind text, games text[])
language sql stable set search_path = '' as $$
 with actor as (
  select o.user_id
  from public.hub_organizers o
  where o.user_id = auth.uid()
 ), grants as (
  select a.user_id,
   exists(select 1 from hub_organizer_scope.owners o where o.user_id = a.user_id) as owner,
   exists(select 1 from hub_organizer_scope.scoped_organizers s where s.user_id = a.user_id) as scoped
  from actor a
 )
 select case when g.owner then 'owner' when g.scoped then 'scoped' else 'legacy' end,
  case when g.scoped and not g.owner then
   array(select s.game from hub_organizer_scope.games s where s.user_id = g.user_id order by s.game)
  else array['dota2','cs2','fc']::text[] end
 from grants g;
$$;
revoke all on function hub_organizer_scope.current_access() from public, anon, authenticated, service_role;

commit;
