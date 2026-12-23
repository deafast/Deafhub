const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},Error,URL,Headers,Response,AbortController,FormData:class{constructor(values){this.values=values;}get(key){return this.values[key]??null;}},setTimeout,clearTimeout,fetch:(...args)=>global.fetch(...args),require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function checkinFixture(owner) {
 const opens=new Date(Date.now()-60_000).toISOString();
 const closes=new Date(Date.now()+600_000).toISOString();
 const tournament=uuid(5), entry=uuid(2), player=uuid(1);
 const inviteWindow={version:uuid(3),enabled:true,opens_at:opens,closes_at:closes};
 const props={
  id:tournament,owner,ru:owner,locked:false,userId:player,
  players:[{entry_id:entry,user_id:player,nickname:'QA player'}],
  entries:[{id:entry,status:'approved'}],policyVersion:null,name:()=> 'QA entry',
 };
 return {props,entry,player,inviteWindow,
  settings:{enabled:'on',opens_at:opens.slice(0,16),closes_at:closes.slice(0,16),reason:'QA schedule draft'}};
}

for(const owner of [true,false])test(`check-in sync protects saved ${owner?'configuration':'readiness'} after a 503`,async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const {props,entry,player,inviteWindow,settings}=checkinFixture(owner);
 const posts=[];
 let reads=0,mode='initial',release,view;
 const rulesVersion=uuid(4);
 global.fetch=async (_url,options)=>{
  if(options?.method==='POST'){
   posts.push(JSON.parse(options.body));
   mode='stale';
   return Response.json({saved:true});
  }
  reads++;
  if(mode==='stale')return Response.json({}, {status:503});
  if(mode==='retry')await new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve();};});
  const window=mode==='retry'&&owner?{...inviteWindow,version:uuid(8)}:inviteWindow;
  const checkins=mode==='retry'&&!owner?[{entry_id:entry,user_id:player,ready:true,window_version:window.version,rules_version:rulesVersion,policy_version:null}]:[];
  return Response.json({window,checkins,rulesVersion});
 };
 const Component=load('components/hub/TournamentCheckin.tsx').default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const label=owner?'Сохранить окно check-in':'Check in';
 const submit=owner?()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:settings}):button(label).props.onClick;
 await Renderer.act(async()=>submit());
 assert.equal(button(label).props.disabled,true);
 const reason=owner?view.root.findByProps({name:'reason'}):null;
 const opens=owner?view.root.findByProps({name:'opens_at'}):null;
 assert.match(JSON.stringify(view.toJSON()),owner?/Сохранено, но данные check-in/:/Saved, but check-in/);
 mode='retry';
 await Renderer.act(async()=>{
  submit();
  const retry=button(owner?'Повторить обновление':'Retry refresh').props.onClick;
  retry();retry();
 });
 assert.equal(reads,3);
 assert.equal(posts.length,1);
 assert.equal(button(label).props.disabled,true);
 if(owner){
  assert.equal(view.root.findByProps({name:'reason'}),reason);
  assert.equal(view.root.findByProps({name:'opens_at'}),opens);
  assert.equal(posts[0].reason,settings.reason);
  assert.equal(posts[0].opens_at,new Date(settings.opens_at+'Z').toISOString());
 }else assert.deepEqual(posts[0],{action:'check_in',entry_id:entry,window_version:inviteWindow.version,ready:true});
 await Renderer.act(async()=>release());
 assert.equal(button(owner?label:'Withdraw check-in').props.disabled,false);
 assert.match(JSON.stringify(view.toJSON()),owner?/Готовность обновлена/:/You are checked in/);
});

test('unconfirmed check-in never reports success and retry clears the form on 401',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const {props,settings,inviteWindow}=checkinFixture(true);
 let reads=0,posts=0,view;
 global.fetch=async (_url,options)=>{
  if(options?.method==='POST'){
   posts++;
   if(posts===1)throw new TypeError('Connection lost');
   return new Response(null,{status:401});
  }
  reads++;
  return reads===1?Response.json({window:inviteWindow,checkins:[],rulesVersion:uuid(4)}):new Response(null,{status:401});
 };
 const Component=load('components/hub/TournamentCheckin.tsx').default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const submit=view.root.findByType('form').props.onSubmit;
 const event={preventDefault(){},currentTarget:settings};
 const screen=()=>JSON.stringify(view.toJSON());
 await Renderer.act(async()=>submit(event));
 assert.match(screen(),/Не удалось подтвердить сохранение/);
 assert.doesNotMatch(screen(),/Готовность обновлена/);
 const retry=view.root.findByProps({children:'Повторить обновление'}).props.onClick;
 await Renderer.act(async()=>{submit(event);retry();});
 assert.equal(reads,2);
 assert.equal(posts,1);
 assert.equal(view.root.findAllByType('form').length,0);
 assert.match(screen(),/Войдите в аккаунт/);
 assert.doesNotMatch(screen(),/Не удалось подтвердить сохранение|Готовность обновлена/);
});
