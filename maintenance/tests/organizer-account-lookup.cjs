const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const uuid='00000000-0000-4000-8000-000000000001';
const origin='https://deafhub.example';
function load(file,imports,globals={}){
 const scope={exports:{},AbortController,...globals,require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
  fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
 }).outputText,scope);
 return scope.exports;
}
function fixture(role,{result=uuid,error=null}={}){
 const calls=[];
 const route=load('app/api/organizer-account-lookup/route.ts',{
  'next/server':{NextResponse:{json:(value,options)=>Response.json(value,options)}},
  '@/lib/steam/session-email':require('../../lib/steam/session-email.ts'),
  '@/lib/request-body':require('../test-support/request-body.cjs'),
  '@/lib/supabase/server':{createClient:async()=>({
   auth:{getUser:async()=>({data:{user:role==='guest'?null:{id:uuid}},error:null})},
   rpc:async(name,params)=>{
    calls.push({name,params});
    return name==='hub_is_site_owner'?{data:role==='owner'}:{data:result,error};
   },
  })},
 });
 const send=(value={email:'  qa@example.test  '},from=origin)=>{
  const request=new Request(origin+'/api/organizer-account-lookup',{method:'POST',headers:{origin:from},body:JSON.stringify(value)});
  Object.defineProperty(request,'nextUrl',{value:new URL(request.url)});
  return route.POST(request);
 };
 return {send,calls};
}

for(const role of ['guest','player','organizer','referee','assistant'])test(`lookup route denies ${role} before account lookup`,async()=>{
 const f=fixture(role),response=await f.send();
 assert.equal(response.status,role==='guest'?401:403);
 assert.deepEqual(f.calls.map(x=>x.name),role==='guest'?[]:['hub_is_site_owner']);
});
test('owner lookup returns one UUID with no cache or address in the response',async()=>{
 const f=fixture('owner'),response=await f.send();
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await response.json(),{id:uuid});
 assert.deepEqual(structuredClone(f.calls),[{name:'hub_is_site_owner',params:undefined},{name:'hub_lookup_organizer_account',params:{lookup_email:'qa@example.test'}}]);
});
test('lookup route handles empty, denied and unavailable while withholding provider details',async()=>{
 for(const [result,error,status,value] of [
  [null,null,200,{id:null}],
  [null,{code:'42501',message:'PRIVATE diagnostic'},403,{error:'Forbidden'}],
  [null,{code:'PGRST202',message:'PRIVATE diagnostic'},503,{error:'Unavailable'}],
  [[uuid],null,503,{error:'Unavailable'}],
 ]){
  const response=await fixture('owner',{result,error}).send();
  assert.equal(response.status,status);
  assert.deepEqual(await response.json(),value);
 }
 const f=fixture('owner');
 assert.equal((await f.send({email:'qa@example.test'},'https://foreign.example')).status,403);
 assert.equal((await f.send({email:'qa@example.test',actor:uuid})).status,400);
 assert.equal((await f.send({email:'x'.repeat(2200)})).status,413);
 assert.deepEqual(f.calls.map(x=>x.name),['hub_is_site_owner','hub_is_site_owner']);
});
test('SQL source checks the actual owner before Auth access and exposes only a read-only scalar',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261223133001_organizer_account_lookup.sql','utf8');
 const gate=sql.indexOf('if auth.uid() is null or not public.hub_is_site_owner()');
 const read=sql.indexOf('from auth.users');
 assert.ok(gate>=0&&read>gate);
 assert.match(sql,/count\(\*\)=1 and bool_and\(candidate.email_confirmed_at is not null\)/);
 assert.match(sql,/where pg_catalog.lower\(u.email\)=normalized\s+limit 2/);
 assert.match(sql,/public\.hub_lookup_organizer_account\(lookup_email text\)\s+returns uuid language sql stable security invoker set search_path=''/);
 assert.match(sql,/revoke all on function public\.hub_lookup_organizer_account\(text\) from public, anon, authenticated/);
 assert.doesNotMatch(sql,/\b(insert into|update auth|delete from|raise log|service_role|hub_set_organizer_game)\b/i);
});

for(const ru of [true,false])test(`owner form keeps lookup, selection and assignment separate RU=${ru}`,async t=>{
 let view,status=200;
 const lookups=[],assignments=[];
 const Form=load('components/auth/OrganizerAssignment.tsx',{
  '@/lib/supabase/client':{createClient:()=>({rpc:async(name,args)=>{assignments.push({name,args});return {};}})},
 },{
  FormData:class{get(key){return {subject:uuid,game:'dota2',enabled:'yes'}[key];}},
  fetch:async(url,options)=>{lookups.push({url,options});return Response.json(status===200?{id:uuid}:status===202?{id:null}:{error:'Unavailable'},{status});},
 }).default;
 await act(async()=>{view=create(React.createElement(Form,{ru}));});
 t.after(async()=>act(async()=>view.unmount()));
 const input=name=>view.root.findByProps({name});
 const button=label=>view.root.findAllByType('button').find(x=>x.children.join('')===label);
 const event={preventDefault(){},currentTarget:{}};
 const search=()=>view.root.findAllByType('form')[0].props.onSubmit(event);
 await act(async()=>input('email').props.onChange({target:{value:'qa@example.test'}}));
 await act(async()=>search());
 assert.equal(input('subject').props.value,'');
 assert.equal(assignments.length,0);
 assert.equal(lookups[0].url,'/api/organizer-account-lookup');
 assert.equal(lookups[0].options.method,'POST');
 assert.deepEqual(JSON.parse(lookups[0].options.body),{email:'qa@example.test'});
 await act(async()=>button(ru?'Выбрать найденный аккаунт':'Select this account').props.onClick());
 assert.equal(input('subject').props.value,uuid);
 assert.equal(assignments.length,0);
 await act(async()=>view.root.findAllByType('form')[1].props.onSubmit(event));
 assert.deepEqual(structuredClone(assignments),[{name:'hub_set_organizer_game',args:{subject:uuid,target_game:'dota2',enabled:true}}]);
 status=503;
 await act(async()=>search());
 assert.equal(button(ru?'Выбрать найденный аккаунт':'Select this account'),undefined);
 assert.match(JSON.stringify(view.toJSON()),ru?/Поиск по почте сейчас недоступен/:/Email lookup is currently unavailable/);
 assert.equal(input('subject').props.value,uuid);
 status=202;
 await act(async()=>search());
 assert.match(JSON.stringify(view.toJSON()),ru?/Совпадение по подтверждённой почте не найдено/:/No matching account with a confirmed email/);
 assert.equal(assignments.length,1);
});

test('owner lookup treats the reserved Steam domain as unavailable email proof',async()=>{
 const f=fixture('owner');
 const response=await f.send({email:'  76561198000000001@STEAM.DEAFHUB.INVALID  '});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{id:null});
 assert.deepEqual(f.calls.map(x=>x.name),['hub_is_site_owner']);
 const sql=fs.readFileSync('supabase/migrations/20261223133001_organizer_account_lookup.sql','utf8');
 const gate=sql.indexOf("normalized like '%@steam.deafhub.invalid'");
 assert.ok(gate>sql.indexOf('if auth.uid() is null')&&gate<sql.indexOf('from auth.users'));
 const normal=fixture('owner');
 assert.deepEqual(await (await normal.send({email:'player@steam.deafhub.invalid.example.test'})).json(),{id:uuid});
});
