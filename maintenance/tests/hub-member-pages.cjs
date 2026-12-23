const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),test=require('node:test'),assert=require('node:assert/strict');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),tid=uuid(1),team=uuid(2);
function fixture(count,{cap=1000,guest=false,failAt=Infinity,repeat=false,selected=false,emptySelected=false,ownerInData=false,ownTeamFails=false,organizerAccess=null,selectedId=null,events=[],rows={},now=0,viewerOverride=null}={}){
 const members=Array.from({length:count},(_,i)=>({team_id:uuid(2+Math.floor(i/10)),user_id:uuid(10000+i),nickname:'Player '+i}));
 const calls=[];let memberQueries=0;
 const client={rpc:async()=>({data:organizerAccess||{games:[]},error:null}),auth:{getUser:async()=>({data:{user:guest?null:{id:uuid(ownerInData?10000:9000)}},error:null})},from:table=>{
  const f={table,orders:[],offset:0,size:1000,filters:{}};calls.push(f);
  const q={select(){return q;},order(key){f.orders.push(key);return q;},eq(key,value){f.eq=[key,value];f.filters[key]=value;return q;},in(key,value){f.in=[key,value];return q;},limit(value){f.size=value;return q;},range(a,b){f.offset=a;f.size=b-a+1;return q;},maybeSingle:async()=>({data:null,error:null}),then(resolve,reject){
   return Promise.resolve().then(()=>{
    if(table==='hub_members'){
     if(++memberQueries>=failAt)return {data:null,error:{message:'PRIVATE DATABASE DETAIL'}};
     const rows=f.in?members.filter(m=>f.in[1].includes(m.team_id)):members;
     const offset=repeat?0:f.offset;return {data:rows.slice(offset,offset+Math.min(f.size,cap)),error:null};
    }
    if(rows[table])return {data:rows[table].filter(row=>Object.entries(f.filters).every(([key,value])=>row[key]===value)),error:null};
    if(table==='hub_tournaments')return {data:events.filter(event=>Object.entries(f.filters).every(([key,value])=>event[key]===value)&&(!f.in||f.in[1].includes(event[f.in[0]]))),error:null};
    if(table==='hub_teams'&&(f.in||f.eq?.[0]==='captain_id')&&ownerInData)return ownTeamFails?{data:null,error:{message:'PRIVATE TEAM ERROR'}}:{data:[{id:team,name:'Own team',game:'cs2',captain_id:uuid(10000)}],error:null};
    return {data:table==='hub_entries'&&selected&&!emptySelected?[{id:uuid(3),team_id:team,tournament_id:tid}]:[],error:null};
   }).then(resolve,reject);
  }};return q;
 }};
 const scope={exports:{},Date:{now:()=>now},require:name=>name==="@/lib/steam/onboarding.server"?{previewParticipationBlock:async()=>null}:name==="@/components/auth/SteamParticipationNotice"?{default:()=>null}:name==="@/lib/steam/onboarding-path"?require("../test-support/steam-onboarding-path.cjs"):name==='@/lib/tournament/site-match-notices'?require('../test-support/site-match-notices.cjs'):name==='@/lib/request-body'?require('../test-support/request-body.cjs'):name==='next/server'?{NextResponse:{json:(value,init)=>Response.json(value,init)}}:name==='@/lib/supabase/server'?{createClient:async()=>client}:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/hub/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
 return {calls,get:()=>scope.exports.GET({nextUrl:new URL('https://preview.example/api/hub'+(organizerAccess?'?view=organizer'+(selectedId?'&tournament='+selectedId:''):selected?'?tournament='+tid:viewerOverride?'?viewer='+viewerOverride:''))})};
}
test('catalog reads 2000 roster memberships beyond a server response cap with stable ordering',async()=>{
 const f=fixture(2000),response=await f.get();assert.equal(response.status,200);const body=await response.json();assert.equal(body.members.length,2000);assert.equal(new Set(body.members.map(m=>m.team_id+'/'+m.user_id)).size,2000);assert.ok(f.calls.filter(c=>c.table==='hub_members').every(c=>c.orders.join(',')==='team_id,user_id'));assert.match(response.headers.get('cache-control'),/no-store/);
});
test('short membership pages do not truncate remaining rosters',async()=>{const response=await fixture(223,{cap:37}).get();assert.equal(response.status,200);assert.equal((await response.json()).members.length,223);});
test('selected history tournament keeps its team filter on every membership page',async()=>{const f=fixture(200,{cap:3,selected:true});const response=await f.get();assert.equal(response.status,200);const rows=(await response.json()).members;assert.equal(rows.length,10);assert.ok(rows.every(m=>m.team_id===team));assert.ok(f.calls.filter(c=>c.table==='hub_members').every(c=>c.in?.[0]==='team_id'&&c.in[1].length===1&&c.in[1][0]===team));});
test('empty selected tournament does not request global memberships',async()=>{const f=fixture(200,{selected:true,emptySelected:true}),response=await f.get();assert.equal(response.status,200);assert.deepEqual((await response.json()).members,[]);assert.equal(f.calls.filter(c=>c.table==='hub_members').length,0);});
test('later membership read failure never returns a partial successful catalog',async()=>{const response=await fixture(250,{cap:100,failAt:2}).get();assert.equal(response.status,503);const body=await response.json();assert.equal(body.members,undefined);assert.ok(!JSON.stringify(body).includes('PRIVATE DATABASE DETAIL'));});
test('repeated membership pages fail rather than looping or duplicating rosters',async()=>{const f=fixture(10,{repeat:true}),response=await f.get();assert.equal(response.status,503);assert.ok(f.calls.filter(c=>c.table==='hub_members').length<5);});
test('more than the catalog membership bound is an explicit error instead of silent truncation',async()=>{assert.equal((await fixture(5001).get()).status,503);});
test('guest has no data queries and an empty authorized catalog has no memberships',async()=>{const guest=fixture(200,{guest:true});assert.equal((await guest.get()).status,401);assert.equal(guest.calls.length,0);const response=await fixture(0).get();assert.equal(response.status,200);assert.deepEqual((await response.json()).members,[]);});
test('a member still sees their older team when it is outside the global catalog page',async()=>{const f=fixture(30,{ownerInData:true}),response=await f.get(),body=await response.json();assert.equal(response.status,200);assert.equal(body.teams.length,1);assert.equal(body.teams[0].id,team);assert.equal(f.calls.filter(c=>c.table==='hub_teams').length,2);});
test('a failed missing-own-team lookup returns an error instead of a misleading partial catalog',async()=>{const f=fixture(30,{ownerInData:true,ownTeamFails:true}),response=await f.get();assert.equal(response.status,503);assert.doesNotMatch(JSON.stringify(await response.json()),/PRIVATE TEAM ERROR/);});

 test('direct tournament registration includes the captains unregistered team without global rosters',async()=>{const f=fixture(30,{selected:true,emptySelected:true,ownerInData:true}),response=await f.get(),body=await response.json();assert.equal(response.status,200);assert.ok(body.teams.some(t=>t.id===team));assert.ok(body.members.some(m=>m.team_id===team&&m.user_id===uuid(10000)));assert.ok(body.members.every(m=>m.team_id===team));assert.ok(f.calls.some(c=>c.table==='hub_teams'&&c.eq?.[0]==='captain_id'));assert.ok(f.calls.filter(c=>c.table==='hub_members').every(c=>c.in?.[1].includes(team)));});
 test('failed captain team lookup on direct tournament is an explicit safe error',async()=>{const response=await fixture(30,{selected:true,emptySelected:true,ownerInData:true,ownTeamFails:true}).get();assert.equal(response.status,503);assert.doesNotMatch(JSON.stringify(await response.json()),/PRIVATE TEAM ERROR/);});

test('organizer workspace scopes direct and catalog reads before fetching tournament data',async()=>{
 const events=[
  {id:tid,game:'cs2',organizer_id:uuid(9000)},
  {id:uuid(10),game:'dota2',organizer_id:uuid(9000)},
  {id:uuid(11),game:'cs2',organizer_id:uuid(8000)},
 ];
 for(const item of [{games:[],siteOwner:false},{games:['cs2'],siteOwner:false}]){
  for(const event of events){
   const f=fixture(0,{organizerAccess:item,selectedId:event.id,events});
   const response=await f.get();
   const allowed=item.games.length>0&&event.id===tid;
   assert.equal(response.status,allowed?200:403);
   if(!allowed)assert.ok(f.calls.every(c=>c.table==='hub_tournaments'));
  }
 }
 const catalog=fixture(0,{organizerAccess:{games:['cs2'],siteOwner:false},events});
 const catalogResponse=await catalog.get();
 assert.equal(catalogResponse.status,200);
 assert.deepEqual((await catalogResponse.json()).tournaments.map(row=>row.id),[tid]);
 for(const table of ['hub_entries','hub_matches','hub_engines']){
  assert.deepEqual(Array.from(catalog.calls.find(c=>c.table===table).in[1]),[tid]);
 }
 const owner=fixture(0,{organizerAccess:{siteOwner:true,games:[]},selectedId:events[2].id,events});
 assert.equal((await owner.get()).status,200);
});

test('hub returns a 30-minute reminder only for the verified viewer’s approved stored entry',async()=>{
 const now=Date.parse('2027-01-03T18:00:00Z');
 const event={id:tid,game:'cs2',title:'QA bracket',status:'closed',starts_at:'2027-01-03T18:10:00Z'};
 const a={id:uuid(20),tournament_id:tid,team_id:uuid(30),status:'approved'};
 const b={id:uuid(21),tournament_id:tid,team_id:uuid(31),status:'approved'};
 const match={id:'U1.0',a:a.id,b:b.id,status:'ready',scheduledAt:'2027-01-03T18:30:00Z'};
 const registrations=[{entry_id:a.id,user_id:uuid(9000)}];
 const roster={team_id:a.team_id,user_id:uuid(9001),nickname:'Replacement'};
 async function get({time=now,tournaments=[event],entries=[a,b],slots=[match],own=registrations,legacy=[],viewerOverride=null}={}){
  const f=fixture(0,{events:tournaments,now:time,viewerOverride,rows:{
   hub_entries:entries,hub_entry_players:own,hub_members:[roster],hub_matches:legacy,
   hub_teams:[{id:a.team_id,game:'cs2',name:'QA A'},{id:b.team_id,game:'cs2',name:'QA B'}],
   hub_engines:[{tournament_id:tid,revision:1,state:{matches:slots}}],
  }});
  const response=await f.get();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal(f.calls.filter(call=>call.table==='hub_entry_players').length,1);
  assert.deepEqual(f.calls.find(call=>call.table==='hub_entry_players').eq,['user_id',uuid(9000)]);
  return (await response.json()).siteMatchNotices;
 }
 const [notice]=await get();
 assert.equal(notice.event,'reminder');
 assert.equal(notice.opponent,'QA B');
 assert.equal(notice.time,match.scheduledAt);
 assert.doesNotMatch(JSON.stringify(notice),/Replacement|playerId/);
 for(const invalid of [
  {time:now-1},{time:Date.parse(match.scheduledAt)},{own:[]},{own:[{entry_id:a.id,user_id:uuid(9001)}],viewerOverride:uuid(9001)},
  {own:[...registrations,{entry_id:b.id,user_id:uuid(9000)}]},
  {entries:[a,{...b,tournament_id:uuid(2)}]},{entries:[a,{...b,status:'pending'}]},{entries:[a]},
  {tournaments:[]},{tournaments:[{...event,status:'finished'}]},{tournaments:[{...event,game:'dota2',title:'1x1 solo mid',starts_at:'2026-10-25T14:00:00Z'}]},
  {slots:[{...match,status:'finished'}]},{slots:[{...match,scheduledAt:null}]},{slots:[{...match,scheduledAt:'invalid'}]},
  {slots:[match,match]},{slots:[],legacy:[{id:'legacy',status:'scheduled',starts_at:match.scheduledAt,entry_a:a.id,entry_b:b.id,tournament_id:tid}]},
 ])assert.deepEqual(await get(invalid),[]);
});
