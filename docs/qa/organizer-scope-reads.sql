-- Isolated candidate. Requires the foundation and organizer-scope-writes.sql.
begin;

-- Policies run as the querying role. They may check only its own game scope.
create function public.hub_organizer_game_permitted(target_game text)
returns boolean
language sql stable security definer set search_path = '' as $$
 select hub_organizer_scope.permits_game(auth.uid(), target_game);
$$;
revoke all on function public.hub_organizer_game_permitted(text) from public, anon, authenticated, service_role;
grant execute on function public.hub_organizer_game_permitted(text) to authenticated;

do $guard$
declare
 expected record;
 definition text;
begin
 for expected in select * from (values
  ('hub_eligibility_reviews', 'reviews_private', 'e4cfea690b36c1b87e58ab86a3a06b69'),
  ('hub_engine_audit', 'engine_audit_owner', '2c98f1fae4522bde428b8e92cc0a6895'),
  ('hub_entry_attestations', 'attestations_private', '006d7f2a4fd6286f0f05bb6f20181f93'),
  ('hub_ops_audit', 'ops_audit_owner', '1100805dd43f857cdcfd87c3bf1469be'),
  ('hub_player_checkins', 'checkin_private', 'a25ff512410d9d6b84f504a00474d9c5'),
  ('hub_referees', 'referee_read', '751ec63741997a7dd29e8b23079b4cfb')
 ) as policies(table_name, policy_name, fingerprint)
 loop
  select qual into definition from pg_catalog.pg_policies
  where schemaname = 'public' and tablename = expected.table_name
   and policyname = expected.policy_name and cmd = 'SELECT'
   and permissive = 'PERMISSIVE' and roles = array['authenticated'::name];
  if md5(definition) is distinct from expected.fingerprint then
   raise exception 'Unexpected organizer read policy: %', expected.policy_name;
  end if;
 end loop;
end
$guard$;

alter policy reviews_private on public.hub_eligibility_reviews using (
 (EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_eligibility_reviews.entry_id) AND ((t.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(t.game)) OR (EXISTS ( SELECT 1
           FROM hub_entry_players ep
          WHERE ((ep.entry_id = e.id) AND (ep.user_id = ( SELECT auth.uid() AS uid)))))))))
);

alter policy engine_audit_owner on public.hub_engine_audit using (
 (EXISTS ( SELECT 1
   FROM hub_tournaments t
  WHERE ((t.id = hub_engine_audit.tournament_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(t.game)))))
);

alter policy attestations_private on public.hub_entry_attestations using (
 ((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_entry_attestations.entry_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(t.game))))))
);

alter policy ops_audit_owner on public.hub_ops_audit using (
 (EXISTS ( SELECT 1
   FROM hub_tournaments t
  WHERE ((t.id = hub_ops_audit.tournament_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(t.game)))))
);

alter policy checkin_private on public.hub_player_checkins using (
 ((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM (hub_entries e
     JOIN hub_tournaments t ON ((t.id = e.tournament_id)))
  WHERE ((e.id = hub_player_checkins.entry_id) AND (t.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(t.game))))))
);

alter policy referee_read on public.hub_referees using (
 ((user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM hub_tournaments
  WHERE ((hub_tournaments.id = hub_referees.tournament_id) AND (hub_tournaments.organizer_id = ( SELECT auth.uid() AS uid) AND public.hub_organizer_game_permitted(hub_tournaments.game))))))
);

commit;
