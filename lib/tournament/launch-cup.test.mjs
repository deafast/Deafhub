import test from 'node:test';
import assert from 'node:assert/strict';
import {createTournament,transition} from './engine.ts';

for (const game of ['dota2','cs2']) test(game+' single elimination closes a BO3 2:1',()=>{
 const state=createTournament(game,['team-a','team-b'],{
  format:'single',grandFinal:'single',bestOf:3,groups:[],qualify:2,
  points:{win:3,draw:1,loss:0},
 });
 const match=state.matches.find(m=>m.status==='ready');
 assert.ok(match);
 const finished=transition(state,{type:'result',match:match.id,result:{kind:'played',a:2,b:1},invalidate:false,reason:'Local fixture'});
 assert.equal(finished.champion,match.a);
 assert.equal(finished.phase,'finished');
});
