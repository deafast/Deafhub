begin;

-- Keep this schema outside the Supabase Data API exposed schema list.
create schema hub_account_lookup;
revoke all on schema hub_account_lookup from public, anon, authenticated;
grant usage on schema hub_account_lookup to authenticated;

create function hub_account_lookup.confirmed_email_id(lookup_email text)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare
 normalized text;
 account_id uuid;
begin
 if auth.uid() is null or not public.hub_is_site_owner() then
  raise exception 'Owner required' using errcode='42501';
 end if;

 normalized := pg_catalog.lower(pg_catalog.btrim(lookup_email));
 if normalized is null or pg_catalog.char_length(normalized) not between 3 and 254
    or normalized !~ '^[^@[:space:]]+@[^@[:space:]]+$'
    or normalized like '%@steam.deafhub.invalid' then
  return null;
 end if;

 select case when count(*)=1 and bool_and(candidate.email_confirmed_at is not null)
             then (array_agg(candidate.id))[1] end
 into account_id
 from (
  select u.id,u.email_confirmed_at
  from auth.users u
  where pg_catalog.lower(u.email)=normalized
  limit 2
 ) candidate;

 return account_id;
end $$;

revoke all on function hub_account_lookup.confirmed_email_id(text) from public, anon, authenticated;
grant execute on function hub_account_lookup.confirmed_email_id(text) to authenticated;

create function public.hub_lookup_organizer_account(lookup_email text)
returns uuid language sql stable security invoker set search_path='' as $$
 select hub_account_lookup.confirmed_email_id(lookup_email)
$$;

revoke all on function public.hub_lookup_organizer_account(text) from public, anon, authenticated;
grant execute on function public.hub_lookup_organizer_account(text) to authenticated;

notify pgrst,'reload schema';
commit;
