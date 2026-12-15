import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTestDatabase} from './lib/local-postgres.mjs';
import {createTournament,transition} from '../lib/tournament/engine.ts';
const db=await createTestDatabase();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

try {
 for(const path of ['20261022062526_tournament_checkin.sql','20261022062542_match_confirmations.sql','20261022104233_auto_admission.sql','20261022105700_require_engine_for_confirmed_results.sql','20261215033536_organizer_game_scope.sql','20261215034041_tournament_assistants.sql','20261215040053_roster_readiness.sql','20261215040136_confirmed_leaderboards.sql','20261215041832_cup_drafts.sql','20261215042011_dota_reserve_rosters.sql','20261215050852_site_owner_tournament_access.sql'])
  await db.exec(await readFile('supabase/migrations/'+path,'utf8'));
 const rosters=[Array.from({length:5},(_,i)=>10+i),Array.from({length:5},(_,i)=>20+i)];
 for(const n of [1,2,3,4,30,...rosters.flat()])await db.query('insert into auth.users(id) values($1)',[id(n)]);
 await db.query("insert into public.steam_accounts(steam_id,user_id) values('76561197960265758',$1)",[id(30)]);
 await db.query('insert into hub_internal.site_owners values($1)',[id(1)]);
 for(const [i,roster] of rosters.entries()){
  await db.query("insert into public.hub_teams(id,name,game,captain_id) values($1,$2,'dota2',$3)",[id(100+i),'Fixture '+i,id(roster[0])]);
  for(const n of roster)await db.query("insert into public.hub_members values($1,$2,'dota2',$3)",[id(100+i),id(n),'Player '+n]);
 }
 const as=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
 const rpc=async(name,action,p)=>(await db.query('select public.'+name+'($1,$2::jsonb) as result',[action,JSON.stringify(p)])).rows[0].result;
 const hub=(a,p)=>rpc('hub_action',a,p),ops=(a,p)=>rpc('hub_ops_action',a,p);
 await db.exec('set role authenticated');
 await as(1);
 await db.query("select public.hub_set_organizer_game($1,'dota2',true)",[id(2)]);
 await as(2);
 const {rows:[draft]}=await db.query("select public.hub_save_dota_cup_draft('Local fixture cup','Fixture rules for this local test cup','2099-12-15T10:00:00Z') as id");
 assert.equal((await db.query('select id from public.hub_tournaments')).rows.length,0);
 await as(4);
 assert.equal((await db.query('select id from public.hub_dota_cup_drafts')).rows.length,0);
 await assert.rejects(db.query('select public.hub_publish_dota_cup_draft($1)',[draft.id]),{code:'42501'});
 await as(2);
 const publish=()=>db.query('select public.hub_publish_dota_cup_draft($1) as id',[draft.id]);
 const {rows:[published]}=await publish();
 assert.equal((await publish()).rows[0].id,published.id);
 const {rows:[t]}=await db.query('select id,rules_version from public.hub_tournaments');
 const tid=t.id;
 await ops('set_policy',{tournament_id:tid,body:'Fixture-only eligibility criteria',require_acceptance:false,bronze:'none'});
 const {rows:[policy]}=await db.query('select version from public.hub_participation_policies');
 for(const [i,roster] of rosters.entries()){
  await as(roster[0]);
  await hub('register',{team_id:id(100+i),tournament_id:tid,rules_version:t.rules_version,accepted:true});
 }
 await as(2);
 const {rows:entries}=await db.query('select id,team_id from public.hub_entries order by team_id');
 await db.query('select public.hub_set_tournament_assistant($1,$2,true)',[tid,id(4)]);
 await as(4);
 await db.query('select public.hub_set_dota_reserve($1,$2,true)',[entries[0].id,id(30)]);
 await assert.rejects(db.query('select public.hub_set_dota_reserve($1,$2,true)',[entries[1].id,id(30)]),{code:'23505'});
 for(const entry of entries)await ops('review_eligibility',{entry_id:entry.id,policy_version:policy.version,approved:true,reason:'Five fixture players checked'});
 await as(2);
 for(const entry of entries) await hub('review_entry',{entry_id:entry.id,status:'approved'});
 await rpc('hub_checkin_action','configure',{tournament_id:tid,enabled:true,opens_at:new Date(Date.now()-60000).toISOString(),closes_at:new Date(Date.now()+3600000).toISOString(),reason:'Local fixture check-in'});
 await rpc('hub_result_action','configure',{tournament_id:tid,required:true});
 const {rows:[window]}=await db.query('select version from public.hub_checkin_windows');
 // Existing production RPC requires a judge to be registered elsewhere in the tournament.
 // Seed only the dedicated fixture referee assignment, outside both playing rosters.
 await db.exec('reset role');
 await db.query('insert into public.hub_referees values($1,$2)',[tid,id(3)]);
 await db.exec('set role authenticated');
 const check=async(i,n)=>{await as(n);await rpc('hub_checkin_action','check_in',{entry_id:entries[i].id,window_version:window.version,ready:true});};
 for(const [i,roster] of rosters.entries())for(const n of roster)if(n!==24)await check(i,n);
 const state=createTournament('dota2',entries.map(e=>e.id),{format:'single',grandFinal:'single',bestOf:3,groups:[],qualify:2,points:{win:3,draw:1,loss:0}});
 const commit=async(revision,command,next,actor=2)=>{
  await db.exec('reset role');
  await db.exec('set role service_role');
  try{return await db.query('select public.hub_engine_commit($1,$2,$3,gen_random_uuid(),$4::jsonb,$5::jsonb)',[tid,id(actor),revision,JSON.stringify(command),JSON.stringify(next)]);}
  finally{await db.exec('reset role');await db.exec('set role authenticated');}
 };
 await assert.rejects(commit(0,{type:'launch'},state),/Complete personal check-in/);
 await as(rosters[1][0]);
 const {rows:readiness}=await db.query('select * from public.hub_roster_readiness($1)',[tid]);
 assert.equal(readiness.length,5);
 assert.equal(readiness.filter(p=>p.checked_in).length,4);
 assert.equal(readiness.find(p=>p.user_id===id(24)).checked_in,false);
 assert.equal(readiness.every(p=>p.steam_linked===false),true);
 await as(21);
 assert.equal((await db.query('select * from public.hub_roster_readiness($1)',[tid])).rows.length,1);
 await as(1);
 assert.equal((await db.query('select * from public.hub_roster_readiness($1)',[tid])).rows.length,10);
 await check(1,24);
 await commit(0,{type:'launch'},state);
 await db.exec('reset role');
 const {rows:[snapshot]}=await db.query('select count(*)::int as all_players,count(*) filter(where reserve)::int as reserves from public.hub_dota_roster_snapshots');
 assert.deepEqual(snapshot,{all_players:11,reserves:1});
 await db.exec('set role authenticated');
 await as(4);
 await assert.rejects(db.query('select public.hub_set_dota_reserve($1,$2,false)',[entries[0].id,id(30)]),/Roster is locked/);
 const match=state.matches.find(m=>m.status==='ready');
 const a=entries.findIndex(e=>e.id===match.a),b=1-a;
 await as(rosters[a][0]);
 const result={kind:'played',a:2,b:1};
 const matchData={tournament_id:tid,match_id:match.id};
 const {report_id}=await rpc('hub_result_action','submit',{...matchData,entry_id:match.a,result,evidence:'Local fixture screenshot reference'});
 await as(rosters[b][0]);
 await rpc('hub_result_action','confirm',{...matchData,entry_id:match.b,report_id,accepted:false,reason:'Local fixture dispute'});
 const command={type:'result',match:match.id,result,invalidate:false,reason:'Publish referee ruling'};
 const next=transition(state,command);
 await assert.rejects(commit(1,command,next),/Both captains must confirm/);
 await as(3);
 await rpc('hub_result_action','decide',{...matchData,report_id,reason:'Reviewed the fixture evidence and confirmed 2:1'});
 await commit(1,command,next,1);
 const {rows:[finished]}=await db.query('select state from public.hub_engines');
 assert.equal(finished.state.phase,'finished');
 assert.equal(finished.state.champion,match.a);
 await as(1);
 assert.equal((await db.query('select actor_id from public.hub_engine_audit where revision=2')).rows[0].actor_id,id(1));
 const {rows:ranking}=await db.query('select * from public.hub_confirmed_leaderboards()');
 assert.equal(ranking.length,10);
 assert.equal(ranking.every(row=>row.game==='dota2'&&Number(row.matches)===1),true);
 assert.equal(ranking.filter(row=>Number(row.wins)===1).length,5);
 console.log('Dota 5v5 local SQL: registration, scoped review, missing check-in, BO3 dispute, referee ruling, champion PASS');
}finally{await db.close();}
