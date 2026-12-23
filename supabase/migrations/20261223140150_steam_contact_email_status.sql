begin;
create function public.hub_steam_contact_email_status(actor uuid, active_session uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from auth.sessions s
  join auth.users u on u.id=s.user_id
  join public.steam_accounts steam on steam.user_id=u.id
  join hub_contact_verification.steam_contact_emails proof on proof.user_id=u.id
  where s.id=active_session and u.id=actor
    and (s.not_after is null or s.not_after>now())
    and pg_catalog.lower(u.email) like '%@steam.deafhub.invalid'
 );
$$;
revoke all on function public.hub_steam_contact_email_status(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.hub_steam_contact_email_status(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
