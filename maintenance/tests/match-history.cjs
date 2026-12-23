const {readFileSync}=require('node:fs');const {resolve}=require('node:path');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const out=ts.transpileModule(readFileSync(resolve(__dirname,'../..',file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},URL,Buffer,Response,require:name=>name==="@/lib/tournament/site-match-notices"?require("../test-support/site-match-notices.cjs"):name==='./MatchResultRow'?require('../test-support/match-result-row.cjs'):name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||(name==='@/lib/retired-dota-test'?retired:name==='@/lib/retired-dota-test-stats'?retiredStats:require(name))};vm.runInNewContext(out,scope);return scope.exports;}
const retired=load('lib/retired-dota-test.ts'), retiredStats=load('lib/retired-dota-test-stats.ts');
const cursor=load('lib/match-history-cursor.ts'),helpers=load('lib/match-history.ts');
const value={at:'2026-10-21T12:30:00.123456+00:00',key:'engine:00000000-0000-4000-8000-000000000001:U1.0'};
test('history cursor preserves PostgreSQL microseconds and exact tied-date key',()=>{assert.equal(JSON.stringify(cursor.readHistoryCursor(cursor.writeHistoryCursor(value))),JSON.stringify(value));assert.equal(cursor.readHistoryCursor(null),null);});
test('history cursor rejects malformed oversized and injected data',()=>{for(const raw of ['%','A','a'.repeat(513),Buffer.from('{"at":"bad","key":"x"}').toString('base64url'),Buffer.from(JSON.stringify({...value,user_id:'foreign'})).toString('base64url')])assert.throws(()=>cursor.readHistoryCursor(raw));});
const item={match_id:'m',tournament_id:'t',tournament_title:'Registered cup',game:'fc',player_a:'A',player_b:'B',score_a:0,score_b:0,result_kind:'played',penalties:null,confirmed_at:null,tournament_starts_at:'2020-01-01T10:00:00Z',scheduled_at:null,source:'engine'};
for(const ru of [true,false])test(`history has honest date labels and zero scores RU=${ru}`,()=>{assert.match(helpers.historyDate(item,ru),ru?/Начало турнира:/:/Tournament start:/);assert.match(helpers.historyDate({...item,scheduled_at:'2020-01-02T10:00:00Z'},ru),ru?/Запланированное время:/:/Scheduled time:/);assert.match(helpers.historyDate({...item,confirmed_at:'2020-01-03T10:00:00Z'},ru),ru?/Результат подтверждён:/:/Result confirmed:/);assert.equal(helpers.historyScore(item,ru),'0 : 0');assert.equal(helpers.historyScore({...item,result_kind:'forfeit',score_a:null,score_b:null},ru),ru?'Технический результат':'Forfeit result');assert.match(helpers.historyScore({...item,score_a:null},ru),ru?/Счёт не указан/:/Score unavailable/);});
test('history links target exact tournament independently of global first-page selection',()=>{assert.equal(helpers.historyTournamentUrl('t/a'),'/tournaments?tournament=t%2Fa#tournament-t%2Fa');});
let user=null,dbError=null,rows=[],calls=[];
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:rows,error:dbError}}};
const route=load('app/api/match-history/route.ts',{'next/server':{NextResponse:{json:(data,init)=>Response.json(data,init)}},'@/lib/supabase/server':{createClient:async()=>client},'@/lib/match-history-cursor':cursor});
const req=query=>({nextUrl:new URL('https://preview.example/api/match-history'+query)});
test('history API requires verified user and never accepts a target user argument',async()=>{calls=[];assert.equal((await route.GET(req('?user_id=foreign'))).status,401);assert.equal(calls.length,0);user={id:'me'};let response=await route.GET(req('?user_id=foreign'));assert.equal(response.status,200);assert.equal(calls[0].name,'hub_player_match_history');assert.equal(JSON.stringify(calls[0].args),JSON.stringify({before_at:null,before_key:null,page_size:20}));assert.equal(response.headers.get('cache-control'),'private, no-store');});
test('history API uses lookahead and hides internal sort keys while preserving continuation',async()=>{rows=Array.from({length:21},(_,i)=>({...item,match_id:'m'+i,sort_at:value.at,sort_key:'k'+i}));const response=await route.GET(req(''));const body=await response.json();assert.equal(body.items.length,20);assert.ok(!('sort_key'in body.items[0]));assert.ok(!('sort_at'in body.items[0]));assert.equal(cursor.readHistoryCursor(body.nextCursor).key,'k19');calls=[];await route.GET(req('?cursor='+body.nextCursor));assert.equal(calls[0].args.before_key,'k19');assert.equal(calls[0].args.before_at,value.at);rows=[];assert.equal((await (await route.GET(req(''))).json()).nextCursor,null);});
test('history API rejects invalid cursors before SQL and hides database errors',async()=>{calls=[];assert.equal((await route.GET(req('?cursor=bad'))).status,400);assert.equal(calls.length,0);dbError={message:'private table or connection secret'};const response=await route.GET(req(''));assert.equal(response.status,503);assert.ok(!(await response.text()).includes('secret'));dbError=null;});
const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');
for(const ru of [true,false])test(`history loading screen is localized and refresh disabled RU=${ru}`,()=>{const Component=load('components/hub/MatchHistory.tsx',{'next/link':{__esModule:true,default:props=>React.createElement('a',props)},'@/store/useLanguageStore':{useLanguageStore:select=>select({language:ru?'ru':'en'})},'@/lib/match-history':helpers}).default;const html=renderToStaticMarkup(React.createElement(Component));assert.match(html,/role="status"/);assert.match(html,/disabled=""/);assert.match(html,ru?/Загрузка истории/:/Loading history/);});
const tournaments=Array.from({length:601},(_,i)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,title:`Tournament ${i}`,starts_at:'2020-01-01'}));let queries=[];
function query(table){let filters=[],take=Infinity;const q={select(){return q},order(){return q},eq(field,value){filters.push([field,value]);return q},in(field,values){filters.push([field,values]);return q},limit(n){take=n;return q},range(){return q},maybeSingle(){return Promise.resolve({data:null,error:null})},then(resolve){queries.push({table,filters});let data=table==='hub_tournaments'?tournaments:table==='hub_entries'?[{id:'entry',tournament_id:tournaments[550].id,team_id:null,player_nickname:'Registered player'}]:[];for(const [field,value]of filters)data=data.filter(row=>Array.isArray(value)?value.includes(row[field]):row[field]===value);return Promise.resolve({data:data.slice(0,take),error:null}).then(resolve)}};return q;}
const scopedHub=load('app/api/hub/route.ts',{'next/server':{NextResponse:{json:(data,init)=>Response.json(data,init)}},'@/lib/supabase/server':{createClient:async()=>({auth:client.auth,from:query})}});
test('exact tournament history link loads event beyond first 500 and genuine solo roster',async()=>{user={id:'me'};const global=await (await scopedHub.GET()).json();assert.equal(global.tournaments.length,500);queries=[];const selected=await (await scopedHub.GET({nextUrl:new URL('https://preview.example/api/hub?tournament='+tournaments[550].id)})).json();assert.equal(selected.tournaments.length,1);assert.equal(selected.tournaments[0].id,tournaments[550].id);assert.equal(selected.entries[0].player_nickname,'Registered player');assert.equal(selected.teams.length,0);assert.ok(queries.filter(q=>q.table==='hub_teams').every(q=>q.filters.some(([field,id])=>field==='captain_id'&&id==='me')),'only own captain roster lookup is allowed');assert.ok(queries.filter(q=>['hub_entries','hub_matches','hub_engines'].includes(q.table)).every(q=>q.filters.some(([field,id])=>field==='tournament_id'&&id===tournaments[550].id)));});
test('exact tournament query rejects invalid identifiers without competition table reads',async()=>{queries=[];assert.equal((await scopedHub.GET({nextUrl:new URL('https://preview.example/api/hub?tournament=invalid')})).status,400);assert.equal(queries.length,0);});
for(const ru of [true,false])test(`history dates identify UTC and stay stable across player time zones RU=${ru}`,()=>{
 const before=process.env.TZ;
 try{
  for(const dates of [{confirmed_at:'2026-11-01T18:30:00Z'},{scheduled_at:'2026-11-01T18:30:00Z'},{tournament_starts_at:'2026-11-01T18:30:00Z'}]){
   const labels=['Etc/UTC','America/Los_Angeles','Asia/Tokyo','Europe/Minsk'].map(zone=>{process.env.TZ=zone;return helpers.historyDate({...item,...dates},ru);});
   assert.equal(new Set(labels).size,1,'The same historical timestamp changed with the browser zone');
   assert.ok(labels[0].endsWith('18:30:00 UTC'));
  }
 }finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});

test('retired Dota test results are hidden while a same-title event in another game remains',async()=>{
 user={id:'me'};
 rows=[
  {...item,game:'dota2',tournament_title:retired.retiredDotaTestTitle,sort_at:value.at,sort_key:'qa'},
  {...item,game:'cs2',tournament_title:retired.retiredDotaTestTitle,sort_at:value.at,sort_key:'cs2'},
 ];
 const body=await (await route.GET(req(''))).json();
 assert.equal(body.items.length,1);
 assert.equal(body.items[0].game,'cs2');
 rows=[];
});
test('retired result subtraction follows roster snapshots and finished status',()=>{
 const summary=retiredStats.retiredTestStats([
  {entry_a:'me',entry_b:'opponent',status:'finished',score_a:1,score_b:0},
  {entry_a:'me',entry_b:'opponent',status:'scheduled',score_a:null,score_b:null},
  {entry_a:'someone',entry_b:'opponent',status:'finished',score_a:1,score_b:0},
 ],[{state:{matches:[{a:'opponent',b:'me',status:'finished',winner:'opponent'}]}}],['me']);
 assert.deepEqual(JSON.parse(JSON.stringify(summary)),{matches:2,wins:1,draws:0});
});
test('hub excludes retired tournament rows and subtracts only its results from totals',async()=>{
 const qa=tournaments[0].id,real=tournaments[1].id;
 const events=[{id:qa,game:'dota2',title:retired.retiredDotaTestTitle},{id:real,game:'dota2',title:'Real cup'}];
 const matches=[qa,real].map((tournament_id,i)=>({id:String(i),tournament_id,status:'finished',entry_a:'me',entry_b:'other',score_a:1,score_b:0}));
 const source={hub_tournaments:events,hub_matches:matches,hub_entry_players:[{user_id:'me',entry_id:'me'}]};
 function from(table){
  let rows=source[table]??[];
  const q={select:()=>q,order:()=>q,eq:(key,v)=>(rows=rows.filter(r=>r[key]===v),q),in:(key,vs)=>(rows=rows.filter(r=>vs.includes(r[key])),q),limit:()=>q,range:(a,b)=>(rows=rows.slice(a,b+1),q),
   maybeSingle:async()=>({data:table==='hub_all_player_stats'?{matches:2,wins:2,draws:0}:null,error:null}),
   then:(resolve,reject)=>Promise.resolve({data:rows,error:null}).then(resolve,reject)};
  return q;
 }
 const api=load('app/api/hub/route.ts',{'next/server':{NextResponse:{json:(data,init)=>Response.json(data,init)}},'@/lib/supabase/server':{createClient:async()=>({auth:client.auth,from})}});
 user={id:'me'};
 const response=await api.GET();
 assert.equal(response.status,200);
 const data=await response.json();
 assert.deepEqual(data.matches.map(m=>m.tournament_id),[real]);
 assert.deepEqual(data.tournaments.map(t=>t.id),[real]);
 assert.deepEqual(data.stats,{matches:1,wins:1,draws:0});
});
test('hide both old solo-mid events while preserving the name for other dates and games',()=>{
 const date='2026-10-25T17:00:00+03:00';
 assert.ok(retired.isRetiredDotaTest('dota2','1x1 solo mid',date));
 assert.ok(retired.isRetiredDotaTest('dota2','1x1 solo mid','2026-10-25T14:00:00Z'));
 assert.ok(!retired.isRetiredDotaTest('dota2','1x1 solo mid','2026-10-26T14:00:00Z'));
 assert.ok(!retired.isRetiredDotaTest('cs2','1x1 solo mid',date));
});
