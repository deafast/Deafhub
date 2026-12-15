import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {createTestDatabase} from './lib/local-postgres.mjs';
const db=await createTestDatabase();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try {
 for(const path of [
   '20261022062526_tournament_checkin.sql',
   '20261022062542_match_confirmations.sql',
   '20261022104233_auto_admission.sql',
   '20261215033536_organizer_game_scope.sql',
 ]) await db.exec(await readFile('supabase/migrations/'+path,'utf8'));
 await db.exec(`insert into auth.users(id) values ('${id(1)}'),('${id(2)}'),('${id(3)}');
 insert into hub_internal.site_owners values ('${id(1)}');`);
 const as=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
 const assign=async(n,game,enabled=true)=>db.query('select public.hub_set_organizer_game($1,$2,$3)',[id(n),game,enabled]);
 await db.exec('set role authenticated');
 await as(1);
 await assign(2,'dota2'); await assign(3,'cs2');
 await as(3);
 await assert.rejects(assign(3,'dota2'),{code:'42501'});
 const action=(name,p)=>db.query('select public.hub_action($1,$2::jsonb)',[name,JSON.stringify(p)]);
 const fixture={title:'Local QA Cup',game:'dota2',starts_at:'2099-12-15T10:00:00Z',rules:'Fixture-only rules for local testing',roster_size:5};
 await assert.rejects(action('create_tournament',fixture),{code:'42501'});
 await as(2);
 await action('create_tournament',fixture);
 const {rows:[t]}=await db.query("select id from public.hub_tournaments where game='dota2'");
 await as(3);
 await assert.rejects(action('close_tournament',{tournament_id:t.id}),{code:'42501'});
 await as(1);
 await assign(2,'dota2',false);
 await as(2);
 await assert.rejects(action('close_tournament',{tournament_id:t.id}),{code:'42501'});
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int as n from hub_internal.organizer_game_audit')).rows[0].n,3);
 console.log('Game assignment, cross-game denial, revocation and assignment audit passed');
}finally{await db.close();}
