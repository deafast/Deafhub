-- Isolated candidate. Requires organizer-scope-foundation.sql.
-- No real accounts are provisioned by this file.
begin;

-- Exact match. Fail closed if normalized email is ambiguous, including when
-- one of the matching addresses is unconfirmed or belongs to a non-organizer.
create function hub_organizer_scope.existing_owner_candidate(confirmed_email text)
returns uuid language sql stable set search_path = '' as $$
 with candidates as (
  select u.id, u.email_confirmed_at, u.is_anonymous
  from auth.users u
  where pg_catalog.lower(u.email) = pg_catalog.lower(pg_catalog.btrim(confirmed_email))
   and pg_catalog.strpos(pg_catalog.btrim(confirmed_email), '@') > 1
   and pg_catalog.lower(pg_catalog.btrim(confirmed_email)) not like '%.invalid'
 ), unique_candidate as (
  select c.* from candidates c where (select count(*) from candidates) = 1
 )
 select c.id
 from unique_candidate c
 join public.hub_organizers o on o.user_id = c.id
 where c.email_confirmed_at is not null and c.is_anonymous is false;
$$;

revoke all on function hub_organizer_scope.existing_owner_candidate(text)
 from public, anon, authenticated, service_role;

commit;
