-- Apply only to a separate, populated-schema Preview database after its isolation is verified.
-- Requires the tournament schema and the contact-email migrations. No app-role grants.
begin;

create function hub_contact_verification.require_contact_for_participation()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if exists (
  select 1 from auth.users u
  where u.id=actor and pg_catalog.lower(u.email) like '%@steam.deafhub.invalid'
   and not exists (
    select 1 from hub_contact_verification.steam_contact_emails proof where proof.user_id=u.id
   )
 ) then
  raise exception 'Steam contact email required' using errcode='42501';
 end if;
 return new;
end $$;

revoke all on function hub_contact_verification.require_contact_for_participation() from public, anon, authenticated;

create trigger require_steam_contact_for_team_join before insert on public.hub_members
for each row execute function hub_contact_verification.require_contact_for_participation();

create trigger require_steam_contact_for_tournament_entry before insert on public.hub_entries
for each row execute function hub_contact_verification.require_contact_for_participation();

commit;
