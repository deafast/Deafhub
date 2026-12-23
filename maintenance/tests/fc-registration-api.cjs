const {readFileSync}=require('node:fs');const {resolve}=require('node:path');const test=require('node:test');const assert=require('node:assert/strict');const ts=require('typescript');const vm=require('node:vm');
function load(file,imports={}){const compiled=ts.transpileModule(readFileSync(resolve(__dirname,'../..',file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;const scope={exports:{},URL,Response,structuredClone,require:name=>name==="@/lib/steam/onboarding.server"?{previewParticipationBlock:async()=>null}:name==="@/components/auth/SteamParticipationNotice"?{default:()=>null}:name==="@/lib/steam/onboarding-path"?require("../test-support/steam-onboarding-path.cjs"):name==='@/lib/tournament/site-match-notices'?require('../test-support/site-match-notices.cjs'):name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(compiled,scope);return scope.exports;}
let user={id:'owner'},calls=[];const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:{id:'entry'},error:null}}};
const hub=load('app/api/hub/route.ts',{'next/server':{NextResponse:{json:(value,init)=>Response.json(value,init)}},'@/lib/supabase/server':{createClient:async()=>client}});
const body={action:'register_fc',tournament_id:'00000000-0000-4000-8000-000000000001',rules_version:'00000000-0000-4000-8000-000000000002',skill_level:'strong',accepted:true};
const request=(value=body,origin='https://preview.example')=>({headers:new Headers({origin}),nextUrl:new URL('https://preview.example/api/hub'),body:Response.json(value).body});
test('FC registration dispatches dedicated own-user RPC, never team or client identity',async()=>{calls=[];const response=await hub.POST(request({...body,player_id:'someone-else',nickname:'forged',team_id:'fake'}));assert.equal(response.status,200);assert.equal(calls.length,1);assert.equal(calls[0].name,'hub_register_fc');assert.equal(JSON.stringify(calls[0].args),JSON.stringify({tid:body.tournament_id,accepted_rules:body.rules_version,level:'strong'}));});
test('FC registration rejects unknown level missing consent and invalid tournament',async()=>{for(const value of [{...body,skill_level:'professional-9999'},{...body,accepted:false},{...body,accepted:undefined},{...body,tournament_id:'foreign-url'}]){calls=[];assert.equal((await hub.POST(request(value))).status,400);assert.equal(calls.length,0);}});
test('FC registration rejects guest and foreign origin before mutation',async()=>{calls=[];user=null;assert.equal((await hub.POST(request())).status,401);user={id:'owner'};assert.equal((await hub.POST(request(body,'https://evil.example'))).status,403);assert.equal(calls.length,0);});
const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');const levels=load('lib/tournament/fc-levels.ts');const Form=load('components/hub/FcRegistrationForm.tsx',{'@/lib/tournament/fc-levels':levels}).default;
for(const ru of [true,false])test(`individual FC entry screen RU=${ru}`,()=>{const html=renderToStaticMarkup(React.createElement(Form,{ru,busy:false,tournamentId:body.tournament_id,rulesVersion:body.rules_version,onSubmit:()=>{}}));for(const level of ['strong','intermediate','amateur'])assert.ok(html.includes(level));assert.match(html,/name="skill_level" required/);assert.match(html,/type="checkbox".*required/);assert.ok(!html.includes('name="team_id"'));assert.match(html,ru?/не официальный рейтинг/:/not an official rating/);});
test('unknown skill labels remain unknown instead of inventing a rating',()=>{assert.equal(levels.fcLevelLabel(null,true),'Уровень не указан');for(const value of ['unknown','toString','constructor','__proto__'])assert.equal(levels.fcLevelLabel(value,false),'Level not specified');});
const engine=load('lib/tournament/engine.ts');
const draw=load('lib/tournament/fc-groups.ts');
const entrants=Array.from({length:8},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+10).padStart(12,'0')}`,skill_level:i<2?'strong':i<6?'intermediate':'amateur'}));
let siteOwner=false,tournamentOwner='owner',savedState=null,savedActor=null,engineCalls=0;
const engineClient={rpc:async()=>({data:siteOwner||tournamentOwner===user?.id,error:null}),auth:client.auth,from:table=>({select:()=>({eq(){return this},maybeSingle:async()=>({data:table==='hub_tournaments'?{game:'fc',organizer_id:tournamentOwner}:table==='hub_organizers'?{user_id:'owner'}:null,error:null}),then(resolve){return Promise.resolve({data:entrants,error:null}).then(resolve)}})})};
const engineRoute=load('app/api/tournament-engine/route.ts',{'next/server':{NextResponse:{json:(value,init)=>Response.json(value,init)}},'@/lib/supabase/server':{createClient:async()=>engineClient},'@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(_,args)=>{engineCalls++;savedState=args.next_state;savedActor=args.actor;return {data:{revision:1,state:savedState},error:null}}})},'@/lib/tournament/engine':engine,'@/lib/tournament/fc-groups':draw});
const launch={tournament_id:body.tournament_id,revision:0,request_id:body.rules_version,command:{type:'launch',entries:entrants.map(e=>e.id),config:{format:'double',grandFinal:'reset',bestOf:1,groups:[{id:'A',entries:entrants.slice(0,4).map(e=>e.id)},{id:'B',entries:entrants.slice(4).map(e=>e.id)}],qualify:2,points:{win:3,draw:1,loss:0}}}};
test('FC engine draws from approved database levels instead of client group assignments',async()=>{user={id:'owner'};engineCalls=0;const response=await engineRoute.POST(request(launch));assert.equal(response.status,200);assert.equal(engineCalls,1);for(const group of savedState.config.groups){assert.equal(group.entries.filter(id=>entrants.find(e=>e.id===id).skill_level==='strong').length,1);assert.equal(group.entries.filter(id=>entrants.find(e=>e.id===id).skill_level==='intermediate').length,2);}});
test('FC engine rejects non-owner and changed approved participants before persistence',async()=>{engineCalls=0;tournamentOwner='someone-else';assert.equal((await engineRoute.POST(request(launch))).status,403);tournamentOwner='owner';const changed=JSON.parse(JSON.stringify(launch));changed.command.entries[0]='00000000-0000-4000-8000-000000009999';assert.equal((await engineRoute.POST(request(changed))).status,409);assert.equal(engineCalls,0);});

test('site owner can launch another organizer’s EA FC bracket with their own actor ID',async()=>{
 tournamentOwner='another-organizer';siteOwner=true;user={id:'site-owner'};engineCalls=0;
 try{
  const response=await engineRoute.POST(request({...launch,actor:'forged'}));
  assert.equal(response.status,200);
  assert.equal(engineCalls,1);
  assert.equal(savedActor,'site-owner');
 }finally{siteOwner=false;tournamentOwner='owner';user={id:'owner'};}
});

test('FC 100-player launch remains blocked at the organizer API until persistence supports it',async()=>{
 user={id:'owner'};
 engineCalls=0;
 const entries=Array.from({length:100},(_,i)=>`00000000-0000-4000-8000-${String(i+10).padStart(12,'0')}`);
 const response=await engineRoute.POST(request({...launch,command:{...launch.command,entries,config:{...launch.command.config,groups:[]}}}));
 assert.equal(response.status,400);
 assert.equal(engineCalls,0);
});
