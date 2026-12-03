import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTestDatabase } from './lib/local-postgres.mjs';

const db = await createTestDatabase();
const id = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try {
 await db.exec(await readFile('supabase/migrations/20261203185000_dota_match_import.sql','utf8'));
 const sql=`insert into auth.users(id) values ('${id(1)}'),('${id(2)}'),('${id(3)}');
 insert into public.hub_organizers(user_id) values ('${id(1)}');
 insert into public.hub_tournaments(id,title,game,organizer_id,starts_at,rules,roster_size) values
 ('${id(4)}','Fixture event','dota2','${id(1)}',now(),'Fixture tournament rules, starts and eligibility',5);
 insert into public.hub_teams(id,name,game,captain_id) values ('${id(8)}','Team A F','dota2','${id(2)}'),('${id(9)}','Team B F','dota2','${id(3)}');
 insert into public.hub_entries(id,tournament_id,team_id,status,rules_version) values
 ('${id(5)}','${id(4)}','${id(8)}','approved',(select rules_version from public.hub_tournaments limit 1)),('${id(6)}','${id(4)}','${id(9)}','approved',(select rules_version from public.hub_tournaments limit 1));`;
 await db.exec(sql);
 const base=`insert into public.hub_dota_maps(dota_id,tournament_id,match_id,map_no,entry_a,entry_b,actor_id,a,b,starts_after,starts_before)`;
 const item=(dota,slot,match='U1.0')=>`values ('${dota}','${id(4)}','${match}',${slot},'${id(5)}','${id(6)}','${id(2)}','[1,2,3,4,5]','[6,7,8,9,10]',1,2)`;
 await db.exec(base+item('100',1));
 await assert.rejects(db.exec(base+item('100',2,'U1.1')), {code:'23505'});
 await assert.rejects(db.exec(base+item('101',1)), {code:'23505'});
 await assert.rejects(db.exec("update public.hub_dota_maps set status='verified' where dota_id='100'"), {code:'23514'});
 await db.exec("update public.hub_dota_maps set status='discarded' where dota_id='100'");
 await db.exec(base+item('101',1));
 for(const role of ['anon','authenticated']){
  const result=await db.query("select has_table_privilege($1,'public.hub_dota_maps','SELECT') as can_select, has_table_privilege($1,'public.hub_dota_maps','UPDATE') as can_update",[role]);
  assert.deepEqual(result.rows[0],{can_select:false,can_update:false});
 }
 console.log('Dota migration: unique IDs and map slots, status integrity, discard, and private access verified');
} finally { await db.close(); }
