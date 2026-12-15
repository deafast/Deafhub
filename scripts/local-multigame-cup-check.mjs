import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTestDatabase} from './lib/local-postgres.mjs';
import {createTournament,transition} from '../lib/tournament/engine.ts';
const game=process.argv[2];
assert.ok(['cs2','fc'].includes(game),'Use cs2 or fc');
const db=await createTestDatabase();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

try {
 for(const path of ['20261022062526_tournament_checkin.sql','20261022062542_match_confirmations.sql','20261022104233_auto_admission.sql','20261022105700_require_engine_for_confirmed_results.sql','20261215033536_organizer_game_scope.sql','20261215034041_tournament_assistants.sql','20261215040053_roster_readiness.sql','20261215040136_confirmed_leaderboards.sql','20261215041832_cup_drafts.sql','20261215042011_dota_reserve_rosters.sql','20261215050852_site_owner_tournament_access.sql','20261021111817_player_match_history.sql'])
  await db.exec(await readFile('supabase/migrations/'+path,'utf8'));
 const rosters=game==='fc'?[[10],[20]]:[Array.from({length:5},(_,i)=>10+i),Array.from({length:5},(_,i)=>20+i)];
 for(const n of [1,2,3,4,30,...rosters.flat()])await db.query('insert into auth.users(id) values($1)',[id(n)]);
 await db.query('insert into hub_internal.site_owners values($1)',[id(1)]);
 if(game!=='fc')for(const [i,roster] of rosters.entries()){
  await db.query("insert into public.hub_teams(id,name,game,captain_id) values($1,$2,'cs2',$3)",[id(100+i),'Fixture '+i,id(roster[0])]);
  for(const n of roster)await db.query("insert into public.hub_members values($1,$2,'cs2',$3)",[id(100+i),id(n),'Player '+n]);
 }
 if(game==='fc')for(const n of rosters.flat())await db.query("insert into public.profiles(id,nickname,region) values($1,$2,'eu')",[id(n),'Player '+n]);
 const as=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
 const rpc=async(name,action,p)=>(await db.query('select public.'+name+'($1,$2::jsonb) as result',[action,JSON.stringify(p)])).rows[0].result;
 const hub=(a,p)=>rpc('hub_action',a,p),ops=(a,p)=>rpc('hub_ops_action',a,p);
 await db.exec('set role authenticated');
 await as(1);
 await db.query('select public.hub_set_organizer_game($1,$2,true)',[id(2),game]);
 await as(2);
 await hub('create_tournament',{game,title:'Local fixture cup',roster_size:rosters[0].length,starts_at:'2099-12-15T10:00:00Z',rules:'Fixture rules for this local test cup'});
 const {rows:[t]}=await db.query('select id,rules_version from public.hub_tournaments');
 const tid=t.id;
 await ops('set_policy',{tournament_id:tid,body:'Fixture-only eligibility criteria',require_acceptance:false,bronze:'none'});
 const {rows:[policy]}=await db.query('select version from public.hub_participation_policies');
 for(const [i,roster] of rosters.entries()){
  await as(roster[0]);
  if(game==='fc'){
   await db.query("select public.hub_register_fc($1,$2,'intermediate')",[tid,t.rules_version]);
  }else await hub('register',{team_id:id(100+i),tournament_id:tid,rules_version:t.rules_version,accepted:true});
 }
 await as(2);
 const {rows:entries}=await db.query('select id,team_id from public.hub_entries order by coalesce(team_id,player_id)');
 await db.query('select public.hub_set_tournament_assistant($1,$2,true)',[tid,id(4)]);
 await as(4);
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
 for(const [i,roster] of rosters.entries())for(const n of roster)if(n!==rosters[1].at(-1))await check(i,n);
 const state=createTournament(game,entries.map(e=>e.id),{format:'single',grandFinal:'single',bestOf:game==='fc'?1:3,...(game==='fc'?{fcScore:'goals'}:{}),groups:[],qualify:2,points:{win:3,draw:1,loss:0}});
 const commit=async(revision,command,next,actor=2)=>{
  await db.exec('reset role');
  await db.exec('set role service_role');
  try{return await db.query('select public.hub_engine_commit($1,$2,$3,gen_random_uuid(),$4::jsonb,$5::jsonb)',[tid,id(actor),revision,JSON.stringify(command),JSON.stringify(next)]);}
  finally{await db.exec('reset role');await db.exec('set role authenticated');}
 };
 await assert.rejects(commit(0,{type:'launch'},state),/Complete personal check-in/);
 await check(1,rosters[1].at(-1));
 await commit(0,{type:'launch'},state);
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
 await as(rosters[a][0]);
 const {rows:history}=await db.query('select * from public.hub_player_match_history()');
 assert.equal(history.length,1);
 assert.equal(history[0].game,game);
 assert.equal(history[0].score_a,2);
 assert.equal(history[0].score_b,1);
 await as(4);
 assert.equal((await db.query('select * from public.hub_player_match_history()')).rows.length,0);
 console.log(game+' complete local registration/check-in/dispute path PASS');
}finally{await db.close();}
