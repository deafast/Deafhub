const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),test=require('node:test'),assert=require('node:assert/strict');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),tid=uuid(1),team=uuid(2);
function fixture(count,{cap=1000,guest=false,failAt=Infinity,repeat=false,selected=false,emptySelected=false,ownerInData=false,ownTeamFails=false,viewer=false}={}){
 const members=Array.from({length:count},(_,i)=>({team_id:uuid(2+Math.floor(i/10)),user_id:uuid(10000+i),nickname:'Player '+i}));
 const calls=[];let memberQueries=0;
 const client={auth:{getUser:async()=>({data:{user:guest?null:{id:uuid(ownerInData?10000:9000)}},error:null})},from:table=>{
  const f={table,orders:[],offset:0,size:1000};calls.push(f);
  const q={select(){return q;},order(key){f.orders.push(key);return q;},eq(key,value){f.eq=[key,value];return q;},in(key,value){f.in=[key,value];return q;},limit(value){f.size=value;return q;},range(a,b){f.offset=a;f.size=b-a+1;return q;},maybeSingle:async()=>({data:null,error:null}),then(resolve,reject){
   return Promise.resolve().then(()=>{
    if(table==='hub_members'){
     if(++memberQueries>=failAt)return {data:null,error:{message:'PRIVATE DATABASE DETAIL'}};
     const rows=f.in?members.filter(m=>f.in[1].includes(m.team_id)):members;
     const offset=repeat?0:f.offset;return {data:rows.slice(offset,offset+Math.min(f.size,cap)),error:null};
    }
    if(table==='hub_teams'&&(f.in||f.eq?.[0]==='captain_id')&&ownerInData)return ownTeamFails?{data:null,error:{message:'PRIVATE TEAM ERROR'}}:{data:[{id:team,name:'Own team',game:'cs2',captain_id:uuid(10000)}],error:null};
    const a=uuid(3),b=uuid(4);
    if(table==='hub_tournaments'&&!f.in)return {data:[{id:tid,game:'cs2',title:'Fixture',starts_at:future,status:'closed'}]};
    if(table==='hub_teams')return {data:[{id:team,game:'cs2',name:'Own fixture'},{id:uuid(8),game:'cs2',name:'Opponent fixture'}]};
    if(table==='hub_entries')return {data:[{id:a,team_id:team,tournament_id:tid,status:'approved'},{id:b,team_id:uuid(8),tournament_id:tid,status:'approved'}]};
    if(table==='hub_entry_players')return {data:viewer?[{entry_id:a}]:[]};
    if(table==='hub_engines')return {data:[{tournament_id:tid,state:{matches:[{id:'m1',a,b,status:'ready',scheduledAt:future},{id:'m2',a,b,status:'ready'}]}}]};
    return {data:table==='hub_entries'&&selected&&!emptySelected?[{id:uuid(3),team_id:team,tournament_id:tid}]:[],error:null};
   }).then(resolve,reject);
  }};return q;
 }};
 const scope={exports:{},require:name=>name==='@/lib/tournament/site-match-notices'?require('../test-support/site-match-notices.cjs'):name==='@/lib/retired-dota-test'?loadLocal('lib/retired-dota-test.ts'):name==='@/lib/retired-dota-test-stats'?loadLocal('lib/retired-dota-test-stats.ts'):name==='@/lib/request-body'?require('../test-support/request-body.cjs'):name==='next/server'?{NextResponse:{json:(value,init)=>Response.json(value,init)}}:name==='@/lib/supabase/server'?{createClient:async()=>client}:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/hub/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
 return {calls,get:()=>scope.exports.GET({nextUrl:new URL('https://preview.example/api/hub'+(selected?'?tournament='+tid:''))})};
}

const future=new Date(Date.now()+15*60_000).toISOString();
function loadLocal(file){
 const scope={exports:{},require};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
 return scope.exports;
}
test('production hub displays reminders only for the authenticated saved entrant and explicit schedule',async()=>{
 for(const viewer of [true,false]){
  const response=await fixture(0,{viewer}).get();
  assert.equal(response.status,200);
  const notices=(await response.json()).siteMatchNotices;
  assert.equal(notices.length,viewer?1:0);
  if(viewer){
   assert.equal(notices[0].opponent,'Opponent fixture');
   assert.equal(notices[0].event,'reminder');
   assert.equal(notices[0].time,future);
  }
 }
});
