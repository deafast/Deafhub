const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const paths=require('../test-support/steam-onboarding-path.cjs');
const id='00000000-0000-4000-8000-000000000001';
const session='00000000-0000-4000-8000-000000000002';
const steam={id,email:'76561190000000001@steam.deafhub.invalid'};
const ordinary={id,email:'regular@example.test'};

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

test('Steam onboarding uses the signed session and existing production status RPC',async()=>{
 let proof=false,sub=id,reads=0;
 const client={auth:{getClaims:async()=>({data:{claims:{sub,session_id:session}}})}};
 const {steamContactProof}=load('lib/steam/onboarding.server.ts',{
  'server-only':{},'./session-email':load('lib/steam/session-email.ts'),
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(name,p)=>{
   assert.equal(name,'hub_steam_contact_email_status');
   assert.deepEqual({...p},{actor:id,active_session:session});reads++;
   return {data:proof};
  }})},
 });
 assert.equal(await steamContactProof(client,ordinary),'not-needed');
 assert.equal(reads,0);
 assert.equal(await steamContactProof(client,steam),'required');
 proof=true;
 assert.equal(await steamContactProof(client,steam),'verified');
 sub=session;
 assert.equal(await steamContactProof(client,steam),'unavailable');
 assert.equal(reads,2);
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
 proof='unavailable';await assert.rejects(open,/redirect:\/team/);
 proof='required';linked=false;await assert.rejects(open,/redirect:\/team/);
 linked=true;user=ordinary;await assert.rejects(open,/redirect:\/team/);
 user=null;await assert.rejects(open,/redirect:\/team/);
});

for(const ru of [true,false])test(`onboarding has a working optional exit RU=${ru}`,async()=>{
 const redirects=[];
 const box=({children})=>React.createElement('div',null,children);
 const dialog=({open,children})=>open?React.createElement('div',null,children):null;
 const Form=()=>React.createElement('div',null,'QA email form');
 const Component=load('components/auth/SteamOnboarding.tsx',{
  'next/navigation':{useRouter:()=>({replace:path=>redirects.push(path),refresh(){}})},
  '@/components/ui/dialog':{Dialog:dialog,DialogContent:box,DialogTitle:box,DialogDescription:box},
  '@/store/useLanguageStore':{useLanguageStore:select=>select({language:ru?'ru':'en'})},
  './SteamContactEmail':{default:Form},
 }).default;
 let view;
 await act(async()=>{view=create(React.createElement(Component,{target:'/team',profile:{name:'Synthetic Steam',avatar:null}}));});
 try{
  const screen=JSON.stringify(view.toJSON());
  assert.match(screen,/Synthetic Steam/);
  assert.match(screen,ru?/Steam привязан/:/Steam linked/);
  assert.match(screen,ru?/вернитесь к этому позже/:/come back to it later/);
  const later=view.root.findByType('button');
  assert.equal(later.children.join(''),ru?'Позже':'Later');
  await act(async()=>later.props.onClick());
  assert.deepEqual(redirects,['/team']);
 }finally{await act(async()=>view.unmount());}
});
