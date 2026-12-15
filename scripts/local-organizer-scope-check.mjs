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
   '20261215034041_tournament_assistants.sql',
   '20261215050852_site_owner_tournament_access.sql',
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
 await db.exec('reset role');
 await db.query("insert into public.hub_teams(id,name,game,captain_id) values($1,'Local fixture','dota2',$2)",[id(20),id(1)]);
 await db.query("insert into public.hub_entries(id,tournament_id,team_id,rules_version) select $1,id,$2,rules_version from public.hub_tournaments where id=$3",[id(21),id(20),t.id]);
 await db.exec('set role authenticated');
 await as(2);
 const ops=(action,p)=>db.query('select public.hub_ops_action($1,$2::jsonb)',[action,JSON.stringify(p)]);
 await ops('set_policy',{tournament_id:t.id,body:'Local fixture eligibility rules',require_acceptance:false,bronze:'none'});
 const {rows:[policy]}=await db.query('select version from public.hub_participation_policies where tournament_id=$1',[t.id]);
 const review={entry_id:id(21),policy_version:policy.version,approved:true,reason:'Roster reviewed locally'};
 await as(2);
 const staff=(subject,enabled)=>db.query('select public.hub_set_tournament_assistant($1,$2,$3)',[t.id,subject,enabled]);
 await staff(id(3),true);
 await as(3);
 assert.equal((await db.query('select public.hub_tournament_staff($1) as staff',[t.id])).rows[0].staff,true);
 await ops('review_eligibility',review);
 await assert.rejects(ops('set_policy',{tournament_id:t.id,body:'Unauthorized change'}),{code:'42501'});
 await assert.rejects(staff(id(1),true),{code:'42501'});
 await assert.rejects(action('close_tournament',{tournament_id:t.id}),{code:'42501'});
 await as(2);
 await staff(id(3),false);
 await as(3);
 assert.equal((await db.query('select public.hub_tournament_staff($1) as staff',[t.id])).rows[0].staff,false);
 await as(1);
 await assign(2,'dota2',false);
 await as(2);
 await assert.rejects(action('close_tournament',{tournament_id:t.id}),{code:'42501'});
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int as n from hub_internal.organizer_game_audit')).rows[0].n,3);
 assert.equal((await db.query("select count(*)::int as n from public.hub_ops_audit where action='assistant_review'")).rows[0].n,1);
 await db.exec('set role authenticated');
 await as(1);
 await assign(3,'dota2');
 for(const game of ['dota2','cs2','fc']){
  const organizer=game==='cs2'?3:2;
  await assign(organizer,game);
  await as(organizer);
  await action('create_tournament',{...fixture,title:'Owner access '+game,game,roster_size:game==='fc'?1:5});
  const {rows:[cup]}=await db.query('select id from public.hub_tournaments where title=$1',['Owner access '+game]);
  await as(organizer===2?3:2);
  await assert.rejects(db.query('select public.hub_can_admin_tournament_as($1,$2)',[id(1),cup.id]),{code:'42501'});
  assert.equal((await db.query('select public.hub_can_admin_tournament($1) as allowed',[cup.id])).rows[0].allowed,false);
  await assert.rejects(action('close_tournament',{tournament_id:cup.id}));
  await as(1);
  assert.equal((await db.query('select public.hub_can_admin_tournament($1) as allowed',[cup.id])).rows[0].allowed,true);
  await ops('set_policy',{tournament_id:cup.id,body:'Owner updated local rules',require_acceptance:false,bronze:'none'});
  await rpcConfig(cup.id);
  await action('close_tournament',{tournament_id:cup.id});
  const audit=await db.query("select actor_id from public.hub_ops_audit where tournament_id=$1 and action='legacy_close_tournament'",[cup.id]);
  assert.equal(audit.rows[0].actor_id,id(1));
 }
 async function rpcConfig(tid){await db.query("select public.hub_result_action('configure',$1::jsonb)",[JSON.stringify({tournament_id:tid,required:true})]);}
 console.log('Organizer, scoped assistant, and cross-game site owner checks passed');
}finally{await db.close();}
