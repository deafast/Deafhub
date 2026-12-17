import test from 'node:test';
import assert from 'node:assert/strict';
import { planMatchNotices } from './match-notices.ts';

const schedule = '2026-12-19T17:00:00Z';
const start = Date.parse(schedule);
const match = {
  tournamentId:'qa-cup', matchId:'qa-series', status:'scheduled', scheduledAt:schedule, actualStartedAt:null,
  sides:[
    {id:'a', name:'QA Aurora', admission:'approved', playerIds:['a1','a1','a2']},
    {id:'b', name:'QA Vector', admission:'approved', playerIds:['b1']},
  ],
};
const subscriptions = [
  {playerId:'a1', channel:'telegram', verified:true, optedIn:true},
  {playerId:'a1', channel:'telegram', verified:true, optedIn:true},
  {playerId:'a1', channel:'vk', verified:true, optedIn:false},
  {playerId:'a2', channel:'telegram', verified:false, optedIn:true},
  {playerId:'b1', channel:'vk', verified:true, optedIn:true},
  {playerId:'spectator', channel:'telegram', verified:true, optedIn:true},
];
const run = (snapshot,time,keys=[]) => planMatchNotices(snapshot,time,subscriptions,new Set(keys));
const recipient = ({playerId,channel,opponent})=>[playerId,channel,opponent];

test('the 30-minute reminder addresses only assigned players and verified opt-ins',()=>{
  const due = start-30*60_000;
  assert.deepEqual(run(match,due-1),[]);
  const notices = run(match,due);
  assert.deepEqual(notices.map(recipient),[
    ['a1','site','QA Vector'], ['a1','telegram','QA Vector'], ['a2','site','QA Vector'],
    ['b1','site','QA Aurora'], ['b1','vk','QA Aurora'],
  ]);
  assert.ok(notices.every(n=>n.audience==='player'&&n.event==='reminder'&&n.href.includes('tournament=qa-cup')));
  assert.deepEqual(run(match,start),[]);
  assert.deepEqual(run(match,due+1,notices.map(n=>n.key)),[]);
});

test('a confirmed start adds one general site event and stays unique after timestamp cleanup',()=>{
  assert.deepEqual(run({...match,status:'live'},start),[]);
  const live = {...match,status:'live',actualStartedAt:schedule};
  assert.deepEqual(run(live,start-1),[]);
  const notices = run(live,start);
  assert.equal(notices.length,6);
  assert.deepEqual(notices.filter(n=>n.audience==='public').map(n=>n.channel),['site']);
  assert.ok(notices.every(n=>n.event==='started'));
  assert.deepEqual(run({...live,actualStartedAt:new Date(start+1000).toISOString()},start+2000,notices.map(n=>n.key)),[]);
  assert.deepEqual(run(live,start+5*60_000),[]);
});

test('a reschedule skips the stale time, cancellation skips all, and offsets preserve identity',()=>{
  const old = run(match,start-20*60_000);
  const equivalent = {...match,scheduledAt:'2026-12-19T20:00:00+03:00'};
  assert.deepEqual(run(equivalent,start-20*60_000,old.map(n=>n.key)),[]);
  const moved = {...match,scheduledAt:'2026-12-19T18:00:00Z'};
  assert.deepEqual(run(moved,start-20*60_000),[]);
  assert.equal(run(moved,start+40*60_000,old.map(n=>n.key)).length,5);
  assert.deepEqual(run({...match,status:'cancelled'},start-20*60_000),[]);
});

test('unapproved and ambiguous entries receive no private notices',()=>{
  assert.deepEqual(run({...match,sides:[match.sides[0],{...match.sides[1],admission:'pending'}]},start-20*60_000),[]);
  const overlap = {...match,sides:[match.sides[0],{...match.sides[1],playerIds:['a1','b1']}]};
  assert.ok(run(overlap,start-20*60_000).every(n=>n.playerId!=='a1'));
});
