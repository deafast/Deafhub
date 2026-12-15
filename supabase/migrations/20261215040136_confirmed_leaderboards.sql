begin;
create function public.hub_confirmed_leaderboards()
returns table(game text,place bigint,nickname text,matches bigint,wins bigint)
language sql stable security definer set search_path='' as $$
 with results as (
  select t.game,m.entry_a,m.entry_b,
   case when m.score_a>m.score_b then m.entry_a else m.entry_b end winner
  from public.hub_matches m join public.hub_tournaments t on t.id=m.tournament_id
  where m.status='finished' and m.score_a<>m.score_b and t.game in ('dota2','cs2')
  union all
  select t.game,(m->>'a')::uuid,(m->>'b')::uuid,(m->>'winner')::uuid
  from public.hub_engines e join public.hub_tournaments t on t.id=e.tournament_id
  cross join lateral jsonb_array_elements(e.state->'matches') m
  where m->>'status'='finished' and m#>>'{result,kind}'='played'
   and m->>'a' is not null and m->>'b' is not null and t.game in ('dota2','cs2')
 ), totals as (
  select r.game,p.user_id,count(*) matches,count(*) filter(where p.entry_id=r.winner) wins,min(p.nickname) fallback
  from results r join public.hub_entry_players p on p.entry_id in (r.entry_a,r.entry_b)
  group by r.game,p.user_id
 ), ranked as (
  select x.game,row_number() over(partition by x.game order by x.wins desc,x.matches asc,x.user_id) place,
   coalesce(u.nickname,x.fallback) nickname,x.matches,x.wins
  from totals x left join public.profiles u on u.id=x.user_id
 )
 select r.game,r.place,r.nickname,r.matches,r.wins from ranked r
 where auth.uid() is not null and r.place<=10 order by r.game,r.place
$$;
revoke all on function public.hub_confirmed_leaderboards() from public,anon;
grant execute on function public.hub_confirmed_leaderboards() to authenticated;
notify pgrst,'reload schema';
commit;
