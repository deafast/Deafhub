import test from 'node:test';
import assert from 'node:assert/strict';
import { openDisputes } from '../../lib/tournament/open-disputes.ts';

const report=(id, match_id, fields={})=>({id,match_id,is_current:true,decided_by:null,...fields});
const match=(id,a='a',b='b',status='ready')=>({id,a,b,status});
const vote=(report_id,accepted=false)=>({report_id,accepted});
const data=(reports,confirmations,referees=[])=>({reports,confirmations,referees,userId:'viewer'});
const player=(entry_id,user_id='viewer')=>({entry_id,user_id});
const legacy=(d,s,owner,players)=>d&&s&&(owner||d.referees.some(r=>r.user_id===d.userId))
 ? d.reports.filter(r=>{
  const m=s.matches.find(m=>m.id===r.match_id&&m.a&&m.b&&['ready','finished'].includes(m.status));
  return m&&r.is_current&&!r.decided_by&&!players.some(p=>p.user_id===d.userId&&[m.a,m.b].includes(p.entry_id))&&d.confirmations.some(v=>v.report_id===r.id&&!v.accepted);
 }) : [];

test('queue excludes decided, old, missing, waiting and own-match reports while preserving order',()=>{
 const reports=[report('open2','second'),report('own','first'),report('old','second',{is_current:false}),report('decided','second',{decided_by:'ref'}),report('missing','missing'),report('waiting','waiting'),report('open1','second'),report('accepted','second')];
 const d=data(reports,reports.map(r=>vote(r.id,r.id==='accepted')),[{user_id:'viewer'}]);
 const s={matches:[match('first','mine','b'),match('second','a','b','finished'),match('waiting','a','b','waiting')]};
 assert.deepEqual(openDisputes(d,s,false,[player('mine')]).map(r=>r.id),['open2','open1']);
 assert.deepEqual(openDisputes({...d,referees:[]},s,false,[]),[]);
 assert.deepEqual(openDisputes(null,s,true,[]),[]);
 assert.deepEqual(openDisputes(d,null,true,[]),[]);
});
test('index is equivalent to legacy search across large queues, duplicates and role combinations',()=>{
 const matches=Array.from({length:400},(_,i)=>match('m'+i,'a'+i,'b'+i,['waiting','ready','finished','bye'][i%4]));
 matches.unshift(match('m1',null,'b','ready'),match('m2','mine','b','ready'));
 const reports=Array.from({length:1000},(_,i)=>report('r'+i,'m'+(i%410),{is_current:i%5!==0,decided_by:i%7===0?'ref':null}));
 const confirmations=reports.flatMap((r,i)=>[vote(r.id,i%3===0),vote(r.id,true)]);
 const s={matches}, players=[player('mine'),player('a3'),player('a5','other')];
 for(const owner of [true,false]){
  for(const refs of [[],[{user_id:'viewer'}]]){
   const d=data(reports,confirmations,refs);
   const before=JSON.stringify({d,s,players});
   assert.deepEqual(openDisputes(d,s,owner,players),legacy(d,s,owner,players));
   assert.equal(JSON.stringify({d,s,players}),before);
  }
 }
});
