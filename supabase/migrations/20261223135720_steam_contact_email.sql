begin;

create schema hub_contact_verification;
revoke all on schema hub_contact_verification from public, anon, authenticated;

create table hub_contact_verification.steam_contact_emails (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique,
 verified_at timestamptz not null default now()
);
create table hub_contact_verification.steam_contact_email_challenges (
 user_id uuid primary key references auth.users(id) on delete cascade,
 session_id uuid not null,
 email text not null,
 token_digest text not null check (token_digest ~ '^[0-9a-f]{64}$'),
 sent_at timestamptz not null,
 expires_at timestamptz not null
);
create index steam_contact_email_challenges_recipient on hub_contact_verification.steam_contact_email_challenges(email,sent_at);
alter table hub_contact_verification.steam_contact_emails enable row level security;
alter table hub_contact_verification.steam_contact_email_challenges enable row level security;
revoke all on hub_contact_verification.steam_contact_emails, hub_contact_verification.steam_contact_email_challenges
 from public, anon, authenticated;

-- Called by the server only after validating the Auth user and signed session claims.
create function public.hub_prepare_steam_contact_email(
 actor uuid, active_session uuid, requested_email text, digest text
) returns boolean language plpgsql security definer set search_path='' as $$
declare normalized text := pg_catalog.lower(pg_catalog.btrim(requested_email));
begin
 if normalized is null or char_length(normalized) not between 3 and 254
    or normalized !~ '^[^@[:space:]]+@[^@[:space:]]+$'
    or normalized ~ '\.invalid$'
    or digest is null or digest !~ '^[0-9a-f]{64}$' then return false; end if;
 if not exists(
  select 1 from auth.sessions s
  join auth.users u on u.id=s.user_id
  join public.steam_accounts steam on steam.user_id=u.id
  where s.id=active_session and u.id=actor
    and (s.not_after is null or s.not_after>now())
    and pg_catalog.lower(u.email) like '%@steam.deafhub.invalid'
 ) then return false; end if;

 -- Serialize delivery reservations to the same recipient across Steam accounts.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(normalized, 42813));
 if exists(select 1 from hub_contact_verification.steam_contact_email_challenges c
           where c.email=normalized and c.sent_at>now()-interval '2 minutes')
 then return false;end if;
 -- Return the same result for a recently requested challenge or an unavailable address.
 if exists(select 1 from hub_contact_verification.steam_contact_emails c where c.user_id=actor or c.email=normalized)
    or exists(select 1 from auth.users u where pg_catalog.lower(u.email)=normalized)
 then return false; end if;

 insert into hub_contact_verification.steam_contact_email_challenges(user_id,session_id,email,token_digest,sent_at,expires_at)
 values(actor,active_session,normalized,digest,now(),now()+interval '15 minutes')
 on conflict (user_id) do update set
  session_id=excluded.session_id,email=excluded.email,token_digest=excluded.token_digest,
  sent_at=excluded.sent_at,expires_at=excluded.expires_at
 where hub_contact_verification.steam_contact_email_challenges.sent_at<=now()-interval '2 minutes';
 return found;
end $$;

create function public.hub_verify_steam_contact_email(actor uuid, active_session uuid, digest text)
returns boolean language plpgsql security definer set search_path='' as $$
declare challenge hub_contact_verification.steam_contact_email_challenges;
begin
 if not exists(
  select 1 from auth.sessions s
  join auth.users u on u.id=s.user_id
  join public.steam_accounts steam on steam.user_id=u.id
  where s.id=active_session and u.id=actor
    and (s.not_after is null or s.not_after>now())
    and pg_catalog.lower(u.email) like '%@steam.deafhub.invalid'
 ) then return false; end if;
 select * into challenge from hub_contact_verification.steam_contact_email_challenges c
 where c.user_id=actor and c.session_id=active_session
   and c.token_digest=digest and c.expires_at>now() for update;
 if not found then return false;end if;
 if exists(select 1 from auth.users u where pg_catalog.lower(u.email)=challenge.email) then
  return false;
 end if;

 insert into hub_contact_verification.steam_contact_emails(user_id,email) values(actor,challenge.email)
 on conflict do nothing;
 if not found then return false;end if;
 delete from hub_contact_verification.steam_contact_email_challenges where user_id=actor;
 return true;
end $$;

revoke all on function public.hub_prepare_steam_contact_email(uuid,uuid,text,text),
 public.hub_verify_steam_contact_email(uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hub_prepare_steam_contact_email(uuid,uuid,text,text),
 public.hub_verify_steam_contact_email(uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
