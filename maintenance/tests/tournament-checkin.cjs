const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},URL,Headers,Response,AbortController,setTimeout,clearTimeout,fetch:(...args)=>global.fetch(...args),require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');let user={id:uuid(1)},calls=[],failure=null;
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:{saved:true},error:failure};}};
const route=load('app/api/tournament-checkin/route.ts',{'next/server':{NextResponse:{json:(v,init)=>Response.json(v,init)}},'@/lib/supabase/server':{createClient:async()=>client}});
const body={action:'check_in',entry_id:uuid(2),window_version:uuid(3),ready:true};
const request=(value=body,origin='https://preview.example')=>({headers:new Headers({origin}),nextUrl:new URL('https://preview.example/api/tournament-checkin'),body:Response.json(value).body});
test('check-in API does not forward forged user identity to authenticated RPC',async()=>{calls=[];const r=await route.POST(request({...body,user_id:uuid(99)}));assert.equal(r.status,200);assert.equal(calls.length,1);assert.equal(calls[0].name,'hub_checkin_action');assert.equal(calls[0].args.p.user_id,undefined);assert.match(r.headers.get('cache-control'),/no-store/);});
test('check-in API rejects guests, foreign origins and invalid values before write',async()=>{calls=[];user=null;assert.equal((await route.POST(request())).status,401);user={id:uuid(1)};assert.equal((await route.POST(request(body,'https://foreign.example'))).status,403);for(const value of [{...body,ready:'yes'},{...body,entry_id:'bad'},{action:'configure',tournament_id:uuid(1),enabled:true,opens_at:'bad',closes_at:null,reason:'long enough'}])assert.equal((await route.POST(request(value))).status,400);assert.equal(calls.length,0);});
test('check-in API maps permission failure and does not disclose unexpected database details',async()=>{failure={message:'Organizer required'};assert.equal((await route.POST(request())).status,403);failure={message:'secret connection string'};assert.equal((await (await route.POST(request())).json()).error,'Could not save check-in');failure=null;});
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
test('check-in explains closed windows and offers only the current personal action', async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const now = Date.now();
  const data = {
    window: {
      version: uuid(3), enabled: true,
      opens_at: new Date(now + 60_000).toISOString(),
      closes_at: new Date(now + 120_000).toISOString(),
    },
    checkins: [],
    rulesVersion: uuid(4),
  };
  global.fetch = async () => Response.json(data);
  const Component = load('components/hub/TournamentCheckin.tsx').default;
  const props = {
    id: uuid(5), owner: false, ru: false, locked: false, userId: uuid(1),
    players: [{entry_id: uuid(2), user_id: uuid(1), nickname: 'Player'}],
    entries: [{id: uuid(2), status: 'approved'}],
    policyVersion: null, name: () => 'Team',
  };
  let view;
  await Renderer.act(async () => { view = Renderer.create(React.createElement(Component, props)); });
  t.after(async () => Renderer.act(async () => view.unmount()));
  const page = () => JSON.stringify(view.toJSON());
  const findButton = label => view.root.findAllByType('button').find(node => node.children.join('') === label);
  const refresh = () => Renderer.act(async () => findButton('Refresh check-in').props.onClick());

  assert.match(page(), /Check-in has not opened yet/);
  assert.equal(findButton('Check in'), undefined);
  data.window.opens_at = new Date(now - 120_000).toISOString();
  await refresh();
  assert.match(page(), /Select “Check in” before the window closes/);
  assert.ok(findButton('Check in'));
  data.checkins.push({
    entry_id: uuid(2), user_id: uuid(1), ready: true, window_version: uuid(3),
    rules_version: uuid(4), policy_version: null,
  });
  await refresh();
  assert.ok(findButton('Withdraw check-in'));
  assert.equal(findButton('Check in'), undefined);
  data.window.closes_at = new Date(now - 60_000).toISOString();
  await refresh();
  assert.match(page(), /The check-in window is closed/);
  assert.equal(findButton('Withdraw check-in'), undefined);
});
test('check-in participant screen posts only own entry; locked screen has no mutation buttons',async t=>{const original=global.fetch;t.after(()=>{global.fetch=original;});let posts=[];const data={window:{version:uuid(3),enabled:true,opens_at:new Date(Date.now()-60_000).toISOString(),closes_at:new Date(Date.now()+60_000).toISOString()},checkins:[],rulesVersion:uuid(4)};global.fetch=async(url,init={})=>{if(init.method==='POST')posts.push(JSON.parse(init.body));return Response.json(init.method==='POST'?{saved:true}:data);};const component=load('components/hub/TournamentCheckin.tsx').default;const props={id:uuid(5),owner:false,ru:true,locked:false,userId:uuid(1),players:[{entry_id:uuid(2),user_id:uuid(1),nickname:'Own'},{entry_id:uuid(6),user_id:uuid(7),nickname:'Other'}],entries:[{id:uuid(2),status:'approved'},{id:uuid(6),status:'approved'}],policyVersion:null,name:id=>id===uuid(2)?'Own entry':'Other entry'};let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(component,props));});const caption=node=>node.children.join('');assert.ok(!JSON.stringify(view.toJSON()).includes('Other entry'));const ready=view.root.findAllByType('button').find(n=>caption(n)==='Я готов к турниру');assert.ok(ready);await Renderer.act(async()=>{await ready.props.onClick();});assert.equal(posts.length,1);assert.equal(posts[0].entry_id,uuid(2));await Renderer.act(async()=>view.update(React.createElement(component,{...props,locked:true})));assert.ok(!view.root.findAllByType('button').some(n=>caption(n)==='Я готов к турниру'));await Renderer.act(async()=>view.unmount());});
