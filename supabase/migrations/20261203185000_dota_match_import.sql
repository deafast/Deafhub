begin;
-- Dota map claims, frozen rosters, retry state and curated provider data.
create table public.hub_dota_maps (
 dota_id text primary key check (dota_id ~ '^[1-9][0-9]{0,18}$'),
 tournament_id uuid not null references public.hub_tournaments(id),
 match_id text not null check(length(match_id) between 1 and 64),
 map_no smallint not null check (map_no between 1 and 5),
 entry_a uuid not null references public.hub_entries(id),
 entry_b uuid not null references public.hub_entries(id),
 actor_id uuid not null references auth.users(id),
 a jsonb not null check (jsonb_typeof(a)='array' and jsonb_array_length(a)=5),
 b jsonb not null check (jsonb_typeof(b)='array' and jsonb_array_length(b)=5),
 substitutions jsonb not null default '[]'::jsonb,
 starts_after bigint not null,
 starts_before bigint not null check (starts_before >= starts_after),
 status text not null default 'waiting' check (status in ('waiting','review','verified','discarded')),
 reason text not null default '',
 next_attempt timestamptz not null default now(),
 attempts smallint not null default 0 check(attempts between 0 and 24),
 created_at timestamptz not null default now(),
 stats jsonb,
 mvp_index smallint check (mvp_index between 0 and 9),
 mvp_actor uuid references auth.users(id),
 check (entry_a <> entry_b),
 check ((status='verified')=(stats is not null)),
 check (stats is null or (jsonb_typeof(stats)='object' and octet_length(stats::text)<=24000))
);
create unique index hub_dota_maps_live_slot on public.hub_dota_maps(tournament_id,match_id,map_no) where status<>'discarded';
create index hub_dota_maps_pending on public.hub_dota_maps(next_attempt) where status='waiting';
alter table public.hub_dota_maps enable row level security;
revoke all on public.hub_dota_maps from public, anon, authenticated;
grant select,insert,update on public.hub_dota_maps to service_role;
notify pgrst,'reload schema';
commit;
