const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},Error,URL,Headers,Response,AbortController,fetch:(...args)=>global.fetch(...args),FormData:class{constructor(values){this.values=values}get(key){return key in this.values?this.values[key]:null}},require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const id='00000000-0000-4000-8000-000000000001';let user={id},calls=[],failure=null;
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:{saved:true,admitted:0},error:failure};}};
const route=load('app/api/tournament-admission/route.ts',{'next/server':{NextResponse:{json:(v,init)=>Response.json(v,init)}},'@/lib/supabase/server':{createClient:async()=>client}});
const body={tournament_id:id,enabled:true,reason:'Published admission rules'};
const req=(value=body,origin='https://preview.example')=>({headers:new Headers({origin}),nextUrl:new URL('https://preview.example/api/tournament-admission'),body:Response.json(value).body});
test('admission route uses auth RPC and strips forged identity',async()=>{calls=[];const r=await route.POST(req({...body,actor_id:'forged'}));assert.equal(r.status,200);assert.equal(calls[0].name,'hub_set_auto_admission');assert.equal(calls[0].args.tid,id);assert.equal(calls[0].args.actor_id,undefined);assert.match(r.headers.get('cache-control'),/no-store/);});
test('admission route rejects guest, foreign origin and invalid data before RPC',async()=>{calls=[];user=null;assert.equal((await route.POST(req())).status,401);user={id};assert.equal((await route.POST(req(body,'https://foreign.example'))).status,403);for(const p of [{...body,enabled:'true'},{...body,reason:'x'},{...body,tournament_id:'bad'}])assert.equal((await route.POST(req(p))).status,400);assert.equal(calls.length,0);});
test('admission route maps owner and launch denials without leaking SQL diagnostics',async()=>{failure={message:'Organizer required'};assert.equal((await route.POST(req())).status,403);failure={message:'Admission rules are locked after launch'};assert.equal((await route.POST(req())).status,400);failure={message:'private internal diagnostic'};assert.equal((await (await route.POST(req())).json()).error,'Could not save admission rules');failure=null;});
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
for(const ru of [true,false])test(`admission form owner-only prelaunch and refresh clears expired session RU=${ru}`,async t=>{const before=global.fetch;t.after(()=>{global.fetch=before;});let expired=false;const posts=[];global.fetch=async(url,init={})=>{if(expired)return Response.json({error:'Sign in required'},{status:401});if(init.method==='POST'){posts.push(JSON.parse(init.body));return Response.json({saved:true,admitted:2});}return Response.json({enabled:false});};const component=load('components/hub/TournamentAutoAdmission.tsx').default;let view,saved=0;const props={id,owner:true,ru,locked:false,onSaved:async()=>{saved++;}};await Renderer.act(async()=>{view=Renderer.create(React.createElement(component,props));});assert.equal(view.root.findAllByType('form').length,1);await Renderer.act(async()=>{await view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{enabled:'on',reason:'Reviewed rules'}});});assert.equal(posts.length,1);assert.equal(posts[0].enabled,true);assert.equal(saved,1);await Renderer.act(async()=>view.update(React.createElement(component,{...props,locked:true})));assert.equal(view.root.findAllByType('form').length,0);await Renderer.act(async()=>view.update(React.createElement(component,{...props,owner:false})));assert.equal(view.root.findAllByType('form').length,0);expired=true;const label=ru?'Обновить настройку допуска':'Refresh admission setting';await Renderer.act(async()=>{await view.root.findAllByType('button').find(b=>b.children.join('')===label).props.onClick();});assert.equal(view.root.findAll(n=>n.props.role==='alert').length,1);assert.equal(view.root.findAll(n=>n.props.role==='status').length,0);await Renderer.act(async()=>view.unmount());});

for(const confirmed of [true,false])test(`admission sync protects ${confirmed?'confirmed':'uncertain'} saves from a second POST`,async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const calls=[];
 let posts=0,reads=0,parent=0,finish,release,view;
 global.fetch=async (url,options)=>{
  calls.push({url,options});
  if(options.method==='POST'){
   posts++;
   if(posts===1)return new Promise((resolve,reject)=>{finish=()=>confirmed?resolve(Response.json({saved:true,admitted:2})):reject(new Error('Connection lost'));});
   return new Promise(()=>{});
  }
  if(++reads===1)return Response.json({enabled:false});
  if(reads===2&&confirmed)return Response.json({enabled:true});
  if(!confirmed&&reads===2)return Response.json({}, {status:503});
  return new Promise(resolve=>{const earlier=release;release=()=>{earlier?.();resolve(Response.json({enabled:true}));};});
 };
 const Component=load('components/hub/TournamentAutoAdmission.tsx').default;
 const props={id,owner:true,ru:confirmed,locked:false,onSaved:async()=>{
  parent++;
  if(confirmed&&parent===1)throw Error('Competition service unavailable');
 }};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const controls=()=>view.root.findByType('form');
 const reason=controls().findByProps({name:'reason'});
 const fields={enabled:'on',reason:'QA admission reason'};
 const click=()=>controls().props.onSubmit({preventDefault(){},currentTarget:fields});
 await Renderer.act(async()=>{click();click();});
 assert.equal(posts,1);
 assert.equal(calls.find(call=>call.options.method==='POST').options.signal.aborted,false);
 await Renderer.act(async()=>finish());
 const save=()=>controls().findByType('button');
 const screen=()=>JSON.stringify(view.toJSON());
 assert.equal(save().props.disabled,true);
 assert.equal(controls().findByProps({name:'reason'}),reason);
 assert.match(screen(),confirmed?/Сохранено, но настройку/:/Saving could not be confirmed/);
 assert.doesNotMatch(screen(),/Reviewed entries admitted:|Допущено проверенных заявок:/);
 const retry=button(confirmed?'Повторить обновление':'Retry refresh').props.onClick;
 await Renderer.act(async()=>{click();retry();retry();});
 assert.equal(posts,1);
 assert.equal(reads,3);
 assert.deepEqual(JSON.parse(calls.find(call=>call.options.method==='POST').options.body),{tournament_id:id,enabled:true,reason:fields.reason});
 await Renderer.act(async()=>release());
 assert.equal(save().props.disabled,false);
 assert.equal(parent,confirmed?2:1);
 assert.match(screen(),confirmed?/Допущено проверенных заявок: 2/:/Automatic admission is enabled/);
});
