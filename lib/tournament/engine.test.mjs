import test from 'node:test';
import assert from 'node:assert/strict';
import { createTournament, transition, standings } from './engine.ts';
const rules=(extra={})=>({format:'double',grandFinal:'reset',bestOf:1,groups:[],qualify:2,points:{win:3,draw:1,loss:0},...extra});
const result=(s,id,a=1,b=0,invalidate=false)=>transition(s,{type:'result',match:id,result:{kind:'played',a,b},invalidate,reason:'Organizer verified'});
for(const count of [2,3,4,5,7,8,9,12,16,31,32,63,64]) for(const side of [0,1]) test(`DE ${count} entries, winner side ${side}`,()=>{
 let s=createTournament('cs2',Array.from({length:count},(_,i)=>`e${i}`),rules());
 let played=0;
 while(!s.champion) {
  const m=s.matches.find(m=>m.status==='ready'); assert.ok(m,'unfinished bracket has a ready match');
  s=result(s,m.id,side===0?1:0,side===0?0:1); assert.ok(++played<=2*count-1);
 }
 const losses=new Map(s.entries.map(e=>[e,0]));
 for(const m of s.matches.filter(m=>m.status==='finished')) if(m.loser) losses.set(m.loser,losses.get(m.loser)+1);
 for(const e of s.entries) assert.equal(losses.get(e),e===s.champion?(side===0?0:1):2,`losses of ${e}`);
 assert.ok([2*count-2,2*count-1].includes(played));
});
test('SE BYE is not a played match and no phantom entrant',()=>{
 let s=createTournament('dota2',['a','b','c'],rules({format:'single'}));
 assert.equal(s.matches.filter(m=>m.status==='bye').length,1);
 while(!s.champion) s=result(s,s.matches.find(m=>m.status==='ready').id);
 assert.equal(s.matches.filter(m=>m.status==='finished').length,2);
});
test('grand final policy is explicit; single final can end with one loss',()=>{
 let s=createTournament('cs2',['a','b'],rules({grandFinal:'single'}));
 s=result(s,'U1.0');s=result(s,'GF1',0,1);assert.equal(s.champion,'b');assert.equal(s.matches.length,2);
});
test('forfeit advances a real opponent without invented scores',()=>{
 let s=createTournament('cs2',['a','b'],rules({format:'single'}));
 s=transition(s,{type:'result',match:'U1.0',result:{kind:'forfeit',loser:'a'},invalidate:false,reason:'No show'});
 assert.equal(s.champion,'b');assert.equal(s.matches[0].result.a,undefined);
});
test('reject foreign forfeit, tied playoffs, invalid BO3, waiting result',()=>{
 const s=createTournament('cs2',['a','b','c','d'],rules({bestOf:3}));
 assert.throws(()=>result(s,'U1.0',1,0),/best-of/);
 assert.throws(()=>result(s,'U1.0',2,2),/Draw/);
 assert.throws(()=>result(s,'U2.0',2,1),/not ready/);
 assert.throws(()=>transition(s,{type:'result',match:'U1.0',result:{kind:'forfeit',loser:'x'},invalidate:false,reason:'test'}),/participant/);
});
test('correction blocks dependent result or atomically invalidates it',()=>{
 let s=createTournament('cs2',['a','b','c','d'],rules({format:'single'}));
 s=result(s,'U1.0');s=result(s,'U1.1');s=result(s,'U2.0');
 assert.throws(()=>result(s,'U1.0',0,1),/Dependent/);
 const corrected=result(s,'U1.0',0,1,true);
 assert.equal(corrected.champion,null);assert.equal(corrected.matches.at(-1).status,'ready');
 assert.equal(corrected.matches.at(-1).result,undefined);assert.ok(s.champion,'input immutable');
});
test('round robin, FC draw, qualification and cross group seeding',()=>{
 let s=createTournament('fc',['a','b','c','d'],rules({format:'single',groups:[{id:'A',entries:['a','b']},{id:'B',entries:['c','d']}]}));
 assert.throws(()=>transition(s,{type:'qualify',ties:{}}),/Finish/);
 s=result(s,'GA.0.1',4,1);s=result(s,'GB.0.1',2,0);
 s=transition(s,{type:'qualify',ties:{}});
 const semis=s.matches.filter(m=>m.id.startsWith('U1'));
 assert.deepEqual(semis.map(m=>[m.a,m.b]),[['a','d'],['c','b']]);
 assert.equal(standings(s,'A')[0].points,3);
 assert.throws(()=>result(s,'GA.0.1',0,1),/Qualification/);
 const reset=result(s,'GA.0.1',0,1,true);assert.equal(reset.phase,'groups');assert.equal(reset.seeds.length,0);
});
test('tie resolution required even when both qualify; only tied ranks can move',()=>{
 let s=createTournament('fc',['a','b'],rules({format:'single',groups:[{id:'A',entries:['a','b']}]}));
 s=result(s,'GA.0.1',0,0);assert.equal(standings(s,'A')[0].draws,1);
 assert.throws(()=>transition(s,{type:'qualify',ties:{}}),/tied/);
 assert.throws(()=>transition(s,{type:'qualify',ties:{A:['b','b']}}),/every entry/);
 // A single group would immediately rematch, and requires a different configuration.
 assert.throws(()=>transition(s,{type:'qualify',ties:{A:['b','a']}}),/rematch/);
});
test('reject duplicate/missing group entries and unsupported configs',()=>{
 assert.throws(()=>createTournament('cs2',['a','a'],rules()),/unique/);
 assert.throws(()=>createTournament('cs2',['a','b','c'],rules({groups:[{id:'A',entries:['a','b']}]})),/exactly one/);
 assert.throws(()=>createTournament('cs2',['a','b'],rules({bestOf:7})),/rules/);
});
test('mixed wins and forfeits across every bracket size 2–64',()=>{
 let random=19321;
 for(let count=2;count<=64;count++) {
  let s=createTournament('dota2',Array.from({length:count},(_,i)=>`e${i}`),rules());
  let played=0;
  while(!s.champion) {
   const ready=s.matches.filter(m=>m.status==='ready');assert.ok(ready.length);
   random=(random*1664525+1013904223)>>>0;
   const m=ready[random%ready.length], side=(random>>>8)%2;assert.notEqual(m.a,m.b);
   s=transition(s,{type:'result',match:m.id,result:random%5===0?{kind:'forfeit',loser:side===0?m.b:m.a}:{kind:'played',a:side===0?1:0,b:side===0?0:1},invalidate:false,reason:'Seeded test'});
   assert.ok(++played<=2*count-1);
  }
  for(const e of s.entries) {
   const losses=s.matches.filter(m=>m.status==='finished'&&m.loser===e).length;
   assert.ok(e===s.champion?losses<2:losses===2);
  }
 }
});


test('FC playoff score is goals, not BO victories',()=>{
 const s=createTournament('fc',['a','b'],rules({format:'single'}));
 const finished=result(s,'U1.0',4,3);
 assert.equal(finished.champion,'a');
 assert.equal(finished.config.fcScore,'goals');
 assert.equal(finished.matches[0].result.a,4);
 assert.throws(()=>createTournament('fc',['a','b'],rules({bestOf:3})),/single match/);
});
test('FC tied playoff needs a valid separate penalty shootout',()=>{
 const s=createTournament('fc',['a','b'],rules({format:'single'}));
 assert.throws(()=>result(s,'U1.0',2,2),/Draw not allowed/);
 const decided=transition(s,{type:'result',match:'U1.0',result:{kind:'played',a:2,b:2,penalties:{a:3,b:5}},invalidate:false,reason:'Verified shootout'});
 assert.equal(decided.champion,'b');
 assert.deepEqual(decided.matches[0].result,{kind:'played',a:2,b:2,penalties:{a:3,b:5}});
 for(const penalties of [{a:4,b:4},{a:-1,b:5},{a:4.5,b:5}]) assert.throws(()=>transition(s,{type:'result',match:'U1.0',result:{kind:'played',a:0,b:0,penalties},invalidate:false,reason:'Invalid shootout'}),/penalty/);
 assert.throws(()=>transition(s,{type:'result',match:'U1.0',result:{kind:'played',a:2,b:1,penalties:{a:4,b:5}},invalidate:false,reason:'Invalid shootout'}),/tied FC/);
});
test('penalty shootouts cannot be submitted to groups or non-FC matches',()=>{
 for(const game of ['cs2','fc']) {
  const s=createTournament(game,['a','b','c','d'],rules({groups:[{id:'A',entries:['a','b']},{id:'B',entries:['c','d']}]}));
  assert.throws(()=>transition(s,{type:'result',match:'GA.0.1',result:{kind:'played',a:0,b:0,penalties:{a:5,b:4}},invalidate:false,reason:'Invalid group shootout'}),/tied FC/);
 }
});
test('penalties do not inflate goal totals in group standings',()=>{
 let s=createTournament('fc',['a','b','c','d'],rules({groups:[{id:'A',entries:['a','b']},{id:'B',entries:['c','d']}]}));
 s=result(s,'GA.0.1',3,2);s=result(s,'GB.0.1',4,2);
 s=transition(s,{type:'qualify',ties:{}});
 const m=s.matches.find(m=>m.status==='ready');
 s=transition(s,{type:'result',match:m.id,result:{kind:'played',a:2,b:2,penalties:{a:4,b:5}},invalidate:false,reason:'Verified shootout'});
 assert.equal(standings(s,'A').find(r=>r.entry==='a').scored,3);
});
test('legacy FC state retains series scoring and cannot be silently reinterpreted',()=>{
 let s=createTournament('fc',['a','b'],rules({format:'single'}));
 delete s.config.fcScore; // Persisted schema before goal scoring was introduced.
 assert.throws(()=>result(s,'U1.0',4,3),/best-of/);
 s=result(s,'U1.0',1,0);
 assert.equal(s.champion,'a');assert.equal(s.config.fcScore,undefined);
});
for(const count of [8,12,32]) test(`Single ${count}: exact match count and no fictional third-place match`,()=>{
 let s=createTournament('dota2',Array.from({length:count},(_,i)=>`s${i}`),rules({format:'single'}));
 while(!s.champion)s=result(s,s.matches.find(m=>m.status==='ready').id);
 assert.equal(s.matches.filter(m=>m.status==='finished').length,count-1);
 assert.ok(s.matches.every(m=>m.stage==='upper'));
});
test('FC capacity rejects 101 players, duplicate players and 65 team entries',()=>{
 const entries=Array.from({length:101},(_,i)=>`f${i}`);
 assert.throws(()=>createTournament('fc',entries,rules()),/2–100/);
 assert.throws(()=>createTournament('fc',[...entries.slice(0,99),entries[0]],rules()),/unique/);
 for(const game of ['cs2','dota2'])assert.throws(()=>createTournament(game,entries.slice(0,65),rules()),/2–64/);
});
test('FC 100-player single elimination advances only real players and resolves a tied final on penalties',()=>{
 const players=Array.from({length:100},(_,i)=>`f${i}`);
 let state=createTournament('fc',players,rules({format:'single'}));
 let played=0;
 while(!state.champion){
  const match=state.matches.find(m=>m.status==='ready');
  assert.ok(match);
  assert.ok(players.includes(match.a)&&players.includes(match.b)&&match.a!==match.b);
  if(match.id==='U7.0'){
   state=transition(state,{type:'result',match:match.id,result:{kind:'played',a:1,b:1,penalties:{a:3,b:4}},invalidate:false,reason:'Synthetic final'});
   assert.equal(state.champion,match.b);
  }else state=result(state,match.id,2,0);
  assert.ok(++played<=99);
 }
 assert.equal(played,99);
 assert.equal(state.phase,'finished');
 assert.equal(state.config.fcScore,'goals');
});

for(const count of [4,5,8,12,32]) test(`optional Single bronze ${count}: real semifinal losers and complete placements`,()=>{
 let s=createTournament('cs2',Array.from({length:count},(_,i)=>`b${i}`),rules({format:'single',bronzeMatch:true}));
 while(s.matches.filter(m=>m.stage==='upper').some(m=>m.status==='ready')) s=result(s,s.matches.find(m=>m.stage==='upper'&&m.status==='ready').id);
 const final=s.matches.findLast(m=>m.stage==='upper'),bronze=s.matches.find(m=>m.id==='BR1');
 assert.equal(s.champion,null);assert.equal(s.phase,'playoffs');assert.equal(bronze.status,'ready');
 assert.deepEqual([bronze.a,bronze.b],bronze.sources.map(source=>s.matches.find(m=>m.id===source.match).loser));
 assert.ok(![final.a,final.b].includes(bronze.a));assert.ok(![final.a,final.b].includes(bronze.b));
 s=result(s,'BR1');assert.equal(s.phase,'finished');assert.equal(s.champion,final.winner);
 assert.equal(s.matches.findLast(m=>m.stage==='upper').loser,final.loser);
 assert.equal(s.matches.filter(m=>m.status==='finished').length,count);
});
test('bronze can finish before final without crowning the bronze winner',()=>{
 let s=createTournament('dota2',['a','b','c','d'],rules({format:'single',bronzeMatch:true}));
 s=result(s,'U1.0');s=result(s,'U1.1');s=result(s,'BR1');
 assert.equal(s.phase,'playoffs');assert.equal(s.champion,null);
 s=result(s,'U2.0');assert.equal(s.champion,'a');assert.equal(s.phase,'finished');
});
test('bronze is opt-in, cannot be Double or have fewer than four qualifiers',()=>{
 assert.equal(createTournament('cs2',['a','b','c','d'],rules({format:'single'})).matches.some(m=>m.id==='BR1'),false);
 assert.throws(()=>createTournament('cs2',['a','b','c','d'],rules({bronzeMatch:true})),/Bronze match/);
 assert.throws(()=>createTournament('cs2',['a','b','c'],rules({format:'single',bronzeMatch:true})),/Bronze match/);
 assert.throws(()=>createTournament('cs2',['a','b','c','d'],rules({format:'single',bronzeMatch:true,groups:[{id:'A',entries:['a','b']},{id:'B',entries:['c','d']}],qualify:1})),/Bronze match/);
});
test('upstream correction cannot silently erase a played bronze match',()=>{
 let s=createTournament('cs2',['a','b','c','d'],rules({format:'single',bronzeMatch:true}));
 s=result(s,'U1.0');s=result(s,'U1.1');s=result(s,'BR1');s=result(s,'U2.0');
 assert.throws(()=>result(s,'U1.0',0,1),/Dependent/);
 const next=result(s,'U1.0',0,1,true);
 assert.equal(next.matches.find(m=>m.id==='BR1').result,undefined);
 assert.equal(next.matches.find(m=>m.id==='U2.0').result,undefined);
 assert.equal(next.champion,null);
});
test('FC bronze supports a real tied score decided by separate penalties',()=>{
 let s=createTournament('fc',['a','b','c','d'],rules({format:'single',bronzeMatch:true}));
 s=result(s,'U1.0',3,2);s=result(s,'U1.1',4,1);s=result(s,'U2.0',2,1);
 s=transition(s,{type:'result',match:'BR1',result:{kind:'played',a:1,b:1,penalties:{a:3,b:4}},invalidate:false,reason:'Verified bronze shootout'});
 assert.equal(s.phase,'finished');assert.equal(s.champion,'a');assert.equal(s.matches.find(m=>m.id==='BR1').winner,'c');
});
test('bronze is generated after qualification, not in round-robin groups',()=>{
 let s=createTournament('fc',['a','b','c','d'],rules({format:'single',bronzeMatch:true,groups:[{id:'A',entries:['a','b']},{id:'B',entries:['c','d']}]}));
 assert.equal(s.matches.some(m=>m.id==='BR1'),false);
 s=result(s,'GA.0.1',3,1);s=result(s,'GB.0.1',2,0);
 s=transition(s,{type:'qualify',ties:{}});
 assert.equal(s.matches.find(m=>m.id==='BR1').status,'waiting');
 while(s.phase!=='finished')s=result(s,s.matches.find(m=>m.status==='ready').id);
 assert.ok(s.champion);assert.equal(s.matches.find(m=>m.id==='BR1').status,'finished');
});
