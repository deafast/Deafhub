begin;
-- Return the status of registered players without exposing their Steam IDs.
create function public.hub_roster_readiness(tid uuid)
returns table(entry_id uuid,user_id uuid,nickname text,steam_linked boolean,admission text,checked_in boolean,checkin_enabled boolean)
language sql stable security definer set search_path='' as $$
 select e.id,ep.user_id,ep.nickname,
  case when t.game in ('dota2','cs2') then sa.user_id is not null end,
  e.status,
  coalesce(w.enabled and c.ready and c.window_version=w.version
   and c.rules_version=t.rules_version and c.policy_version is not distinct from policy.version,false),
  coalesce(w.enabled,false)
 from public.hub_entries e
 join public.hub_tournaments t on t.id=e.tournament_id
 join public.hub_entry_players ep on ep.entry_id=e.id
 left join public.hub_teams team on team.id=e.team_id
 left join public.steam_accounts sa on sa.user_id=ep.user_id
 left join public.hub_checkin_windows w on w.tournament_id=t.id
 left join public.hub_participation_policies policy on policy.tournament_id=t.id
 left join public.hub_player_checkins c on c.entry_id=e.id and c.user_id=ep.user_id
 where t.id=tid and auth.uid() is not null and (
  ep.user_id=auth.uid()
  or (team.captain_id=auth.uid() and exists(select 1 from public.hub_entry_players captain where captain.entry_id=e.id and captain.user_id=auth.uid()))
  or (t.organizer_id=auth.uid() and hub_internal.can_manage_game(auth.uid(),t.game))
  or exists(select 1 from hub_internal.site_owners where user_id=auth.uid())
  or public.hub_tournament_staff(t.id)
  or exists(select 1 from public.hub_referees r where r.tournament_id=t.id and r.user_id=auth.uid())
 )
 order by e.id,ep.nickname,ep.user_id
$$;
revoke all on function public.hub_roster_readiness(uuid) from public,anon;
grant execute on function public.hub_roster_readiness(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
