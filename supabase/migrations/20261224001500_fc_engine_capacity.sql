begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.hub_engine_commit(uuid,uuid,integer,uuid,jsonb,jsonb)'::regprocedure);
  previous_limit constant text := 'n>64';
  fc_limit constant text := 'n>(case when t.game=''fc'' then 100 else 64 end)';
begin
  if position(fc_limit in definition) > 0 then
    return;
  end if;
  if md5(definition) <> '2bd95549ec6c00353cf8970ccd7ffaf6'
     or length(definition) - length(replace(definition, previous_limit, '')) <> length(previous_limit) then
    raise exception 'Unexpected tournament engine function; verify the live definition before changing FC capacity';
  end if;
  execute replace(definition, previous_limit, fc_limit);
end
$migration$;

commit;
