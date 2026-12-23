import test from 'node:test';import assert from 'node:assert/strict';
import {drawFcGroups} from './fc-groups.ts';
import {createTournament,transition} from './engine.ts';
const players=(strong,medium,amateur)=>[...Array.from({length:strong},(_,i)=>({id:`s${i}`,level:'strong'})),...Array.from({length:medium},(_,i)=>({id:`m${i}`,level:'intermediate'})),...Array.from({length:amateur},(_,i)=>({id:`a${i}`,level:'amateur'}))];
const ids=n=>Array.from({length:n},(_,i)=>String.fromCharCode(65+i));
for(const count of [2,4,8,16])test(`FC ${count} groups: one strong, two medium, rest random`,()=>{
 const input=players(count,count*2,count*2),before=JSON.stringify(input);
 for(let draw=0;draw<20;draw++){
  const groups=drawFcGroups(input,ids(count));assert.equal(groups.length,count);
  for(const group of groups){assert.equal(group.entries.length,5);assert.equal(group.entries.filter(x=>x.startsWith('s')).length,1);assert.equal(group.entries.filter(x=>x.startsWith('m')).length,2);}
  assert.equal(new Set(groups.flatMap(g=>g.entries)).size,input.length);
 }
 assert.equal(JSON.stringify(input),before);
});
for(const [strong,medium,amateur,count]of [[0,0,17,4],[2,3,18,4],[12,8,4,4],[0,20,1,4],[4,0,8,4],[3,4,0,3]])test(`imbalanced levels ${strong}/${medium}/${amateur} into ${count}`,()=>{
 const input=players(strong,medium,amateur),groups=drawFcGroups(input,ids(count));
 assert.equal(new Set(groups.flatMap(g=>g.entries)).size,input.length);assert.ok(Math.max(...groups.map(g=>g.entries.length))-Math.min(...groups.map(g=>g.entries.length))<=1);assert.ok(groups.every(g=>g.entries.length>=2));
});
test('draw rejects duplicates, unfillable groups and invalid random source',()=>{
 for(const [input,groups]of [[players(1,2,0),ids(2)],[[{id:'a',level:null},{id:'a',level:null},{id:'b',level:null},{id:'c',level:null}],ids(2)],[players(2,4,2),['A','A']],[players(1,2,1),ids(3)]])assert.throws(()=>drawFcGroups(input,groups));
 assert.throws(()=>drawFcGroups(players(2,4,2),ids(2),n=>n),/source/);
});
test('legacy entries with unknown level are random without inventing a rating',()=>{
 const input=Array.from({length:8},(_,i)=>({id:`legacy${i}`,level:null}));const groups=drawFcGroups(input,ids(2));assert.equal(groups.flatMap(g=>g.entries).length,8);assert.equal(input.every(e=>e.level===null),true);
});
test('seeded groups integrate with existing FC engine without changing capacity',()=>{
 const input=players(4,8,4),groups=drawFcGroups(input,ids(4));const state=createTournament('fc',input.map(p=>p.id),{format:'double',grandFinal:'reset',bestOf:1,groups,qualify:2,points:{win:3,draw:1,loss:0}});
 assert.equal(state.phase,'groups');assert.equal(state.matches.length,24);assert.deepEqual(state.config.groups,groups);
 assert.throws(()=>createTournament('fc',Array.from({length:65},(_,i)=>`p${i}`),state.config),/2–64/);
});

test('FC draw for 100 players qualifies 32 unique players without a first-round group rematch',()=>{
 const input=players(16,32,52);
 const groups=drawFcGroups(input,ids(16),()=>0);
 const entrants=input.map(player=>player.id);
 const assigned=groups.flatMap(group=>group.entries);
 assert.equal(assigned.length,100);
 assert.deepEqual(new Set(assigned),new Set(entrants));
 assert.ok(groups.every(group=>[6,7].includes(group.entries.length)));

 let state=createTournament('fc',entrants,{format:'double',grandFinal:'reset',bestOf:1,groups,qualify:2,points:{win:3,draw:1,loss:0}});
 assert.equal(state.phase,'groups');
 assert.equal(state.matches.length,264);
 const record=(match)=>{state=transition(state,{type:'result',match:match.id,result:{kind:'played',a:2,b:0},invalidate:false,reason:'Synthetic result'});};
 for(const match of state.matches)record(match);
 state=transition(state,{type:'qualify',ties:{}});
 assert.equal(state.phase,'playoffs');
 assert.equal(state.seeds.length,32);
 assert.equal(new Set(state.seeds).size,32);
 assert.deepEqual(new Set(state.seeds),new Set(groups.flatMap(group=>group.entries.slice(0,2))));
 const firstRound=state.matches.filter(match=>match.id.startsWith('U1.'));
 assert.equal(firstRound.length,16);
 for(const match of firstRound){
  assert.ok(state.seeds.includes(match.a)&&state.seeds.includes(match.b));
  assert.ok(!groups.some(group=>group.entries.includes(match.a)&&group.entries.includes(match.b)));
 }
 let played=0;
 while(state.phase!=='finished'){
  const ready=state.matches.find(match=>match.status==='ready');
  assert.ok(ready);
  record(ready);
  assert.ok(++played<=63);
 }
 assert.ok(state.seeds.includes(state.champion));
 assert.ok(Buffer.byteLength(JSON.stringify(state))<2_000_000);
});
