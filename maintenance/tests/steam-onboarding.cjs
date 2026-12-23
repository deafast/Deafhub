const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const {NextResponse}=require('next/server');
const paths=require('../test-support/steam-onboarding-path.cjs');
const id='00000000-0000-4000-8000-000000000001';
const session='00000000-0000-4000-8000-000000000002';
const steam={id,email:'76561190000000001@steam.deafhub.invalid'};
const ordinary={id,email:'regular@example.test'};
const preview={VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://ztjyrakxhlggucoygwop.supabase.co'};

function load(file,imports={},env={}){
 const context={exports:{},process:{env},URL,Response,Buffer,
  require:name=>Object.hasOwn(imports,name)?imports[name]:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},
 }).outputText,context);
 return context.exports;
}

test('Steam onboarding returns only to a supported internal path',()=>{
 assert.equal(paths.steamReturnPath('/tournaments?game=dota2#tournament-1'),'/tournaments?game=dota2#tournament-1');
 for(const path of ['//example.org','/\\example.org','https://example.org','/auth/complete','/team/../sign-in','/\t/team','/profile/complete-steam'])
  assert.equal(paths.steamReturnPath(path),'/profile');
});

test('Preview server guard checks the signed actor/session and verified contact before participation only',async()=>{
 let proof=false,sub=id,reads=0,user=steam,mutations=0;
 const client={
  auth:{getUser:async()=>({data:{user}}),getClaims:async()=>({data:{claims:{sub,session_id:session}}})},
  rpc:async()=>{mutations++;return {data:{saved:true}};},
 };
 const guard=env=>load('lib/steam/onboarding.server.ts',{
  'server-only':{},'./session-email':load('lib/steam/session-email.ts'),
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(name,p)=>{
   assert.equal(name,'hub_steam_contact_email_status');
   assert.deepEqual({...p},{actor:id,active_session:session});reads++;
   return {data:proof};
  }})},
 },env);
 const makeRoute=(path,env)=>load(path,{
  'next/server':{NextResponse},
  '@/lib/supabase/server':{createClient:async()=>client},
  '@/lib/steam/onboarding.server':guard(env),
  '@/lib/request-body':require('../test-support/request-body.cjs'),
  '@/lib/retired-dota-test':{},'@/lib/retired-dota-test-stats':{},
  '@/lib/tournament/site-match-notices':{},
 }).POST;
 const req=(data)=>({nextUrl:new URL('https://preview.example/api/hub'),headers:new Headers({origin:'https://preview.example'}),body:Response.json(data).body});
 const hub=makeRoute('app/api/hub/route.ts',preview);
 const lfp=makeRoute('app/api/lfp/route.ts',preview);
 for(const [post,body] of [[hub,{action:'join_team',code:id}],
  [hub,{action:'register',team_id:id,tournament_id:id,rules_version:id,accepted:true}],
  [hub,{action:'register_fc',tournament_id:id,rules_version:id,accepted:true,skill_level:'strong'}],
  [lfp,{action:'accept',invitation_id:id}]]){
  const response=await post(req(body));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,'Steam contact email required');
 }
 assert.equal(mutations,0);assert.equal(reads,4);
 sub=session;assert.equal((await hub(req({action:'join_team',code:id}))).status,503);
 proof=true;sub=id;assert.equal((await hub(req({action:'join_team',code:id}))).status,200);
 user=ordinary;assert.equal((await hub(req({action:'join_team',code:id}))).status,200);
 user=steam;proof=false;
 for(const env of [{...preview,VERCEL_ENV:'production'},{...preview,NEXT_PUBLIC_SUPABASE_URL:'https://other.invalid'}])
  assert.equal((await makeRoute('app/api/hub/route.ts',env)(req({action:'join_team',code:id}))).status,200);
 assert.equal(mutations,4);assert.equal(reads,5);
});

test('onboarding renders only for a linked Steam session without contact proof',async()=>{
 let user=steam,proof='required',linked=true;
 const page=load('app/profile/complete-steam/page.tsx',{
  'next/navigation':{redirect:path=>{throw Error('redirect:'+path);}},
  '@/components/auth/SteamOnboarding':{default:()=>null},
  '@/lib/supabase/server':{createClient:async()=>({
   auth:{getUser:async()=>({data:{user}})},
   from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:linked?{steam_id:'76561190000000001'}:null})})})}),
  })},
  '@/lib/steam/onboarding-path':paths,'@/lib/steam/onboarding.server':{steamContactProof:async()=>proof},
  '@/lib/steam/profile.server':{getSteamPublicProfile:async()=>({status:'unconfigured'})},
  '@/lib/steam/session-email':load('lib/steam/session-email.ts'),
 }).default;
 const open=()=>page({searchParams:Promise.resolve({next:'/team?game=cs2'})});
 assert.equal((await open()).props.profile,null);
 assert.equal((await open()).props.target,'/team?game=cs2');
 proof='verified';await assert.rejects(open,/redirect:\/team/);
 proof='required';linked=false;await assert.rejects(open,/redirect:\/team/);
 linked=true;user=ordinary;await assert.rejects(open,/redirect:\/team/);
 user=null;await assert.rejects(open,/redirect:\/team/);
});
