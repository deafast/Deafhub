const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={},globals={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},Error,URL,Headers,Response,AbortController,FormData:class{constructor(values){this.values=values;}get(key){return this.values[key]??null;}},setTimeout,clearTimeout,fetch:(...args)=>global.fetch(...args),...globals,require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const openDisputes=load('lib/tournament/open-disputes.ts');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');let user={id:uuid(1)},calls=[],failure=null;
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:{saved:true},error:failure};}};
const route=load('app/api/tournament-results/route.ts',{'next/server':{NextResponse:{json:(v,init)=>Response.json(v,init)}},'@/lib/supabase/server':{createClient:async()=>client}});
const body={action:'submit',tournament_id:uuid(2),match_id:'U1.0',entry_id:uuid(3),result:{kind:'played',a:1,b:0},evidence:'Recording link supplied by captain'};
const request=(value=body,origin='https://preview.example')=>({headers:new Headers({origin}),nextUrl:new URL('https://preview.example/api/tournament-results'),body:Response.json(value).body});
test('result report API uses authenticated RPC and strips forged actor fields',async()=>{calls=[];const r=await route.POST(request({...body,actor_id:uuid(99),decided_by:uuid(99)}));assert.equal(r.status,200);assert.equal(calls[0].name,'hub_result_action');assert.equal(calls[0].args.p.actor_id,undefined);assert.equal(calls[0].args.p.decided_by,undefined);assert.match(r.headers.get('cache-control'),/no-store/);});
test('result API rejects guest, cross-origin, fractional score and oversized evidence',async()=>{calls=[];user=null;assert.equal((await route.POST(request())).status,401);user={id:uuid(1)};assert.equal((await route.POST(request(body,'https://foreign.example'))).status,403);for(const value of [{...body,result:{kind:'played',a:1.5,b:0}},{...body,evidence:'x'.repeat(2001)},{...body,action:'decide',report_id:uuid(4),reason:'x'}])assert.equal((await route.POST(request(value))).status,400);assert.equal(calls.length,0);});
test('result API returns scoped-role denial and hides database internals',async()=>{failure={message:'Referee required'};assert.equal((await route.POST(request())).status,403);failure={message:'private SQL diagnostic'};assert.equal((await (await route.POST(request())).json()).error,'Could not save match report');failure=null;});
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
for(const ru of [true,false])test(`captain sees report forms; unrelated player cannot submit or adjudicate RU=${ru}`,async t=>{const original=global.fetch;t.after(()=>{global.fetch=original;});let captain=true;const data=()=>({rules:{require_confirmation:true},referees:[],reports:[],confirmations:[],captainEntries:captain?[uuid(3)]:[],userId:uuid(1)});global.fetch=async url=>Response.json(url.includes('tournament-engine')?{state:{game:'cs2',matches:[{id:'U1.0',a:uuid(3),b:uuid(4),status:'ready'}]}}:data());const component=load('components/hub/TournamentResults.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;let view;const props={id:uuid(2),owner:false,ru,locked:true,name:id=>id,players:[]};await Renderer.act(async()=>{view=Renderer.create(React.createElement(component,props));});assert.equal(view.root.findAllByType('form').length,1);captain=false;await Renderer.act(async()=>{view.unmount();view=Renderer.create(React.createElement(component,props));});assert.equal(view.root.findAllByType('form').length,0);await Renderer.act(async()=>view.unmount());});

test('referee queue links a disputed BO3 report to its written decision form',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});
 const a=uuid(3),b=uuid(4),id=uuid(2),referee=uuid(7),report=uuid(8);
 global.fetch=async url=>Response.json(url.includes('tournament-engine')
  ?{state:{game:'dota2',matches:[{id:'U1.0',a,b,status:'ready',scheduledAt:'2026-12-15T10:00:00Z'}]}}
  :{rules:{require_confirmation:true},referees:[{user_id:referee}],reports:[{id:report,match_id:'U1.0',is_current:true,result:{kind:'played',a:2,b:1},evidence:'Fixture screenshot',decided_by:null}],confirmations:[{report_id:report,entry_id:b,accepted:false,reason:'Fixture dispute'}],captainEntries:[],userId:referee});
 const Component=load('components/hub/TournamentResults.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;
 const players=[a,b].flatMap((entry_id,side)=>Array.from({length:5},(_,i)=>({entry_id,user_id:uuid(20+side*5+i),nickname:'Fixture'})));
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{id,owner:false,ru:true,locked:true,name:String,players}));});
 const link=view.root.findByType('a');
 assert.equal(link.props.href,'#'+view.root.findByType('article').props.id);
 const serialized=JSON.stringify(view.toJSON());
 assert.match(serialized,/На проверке у судьи/);
 assert.match(serialized,/Принять счёт как судья/);
 await Renderer.act(async()=>view.unmount());
});

test('compact disputes reuse the match card and exclude resolved and own-match reports',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});
 const self=uuid(1),a=uuid(2),b=uuid(3),c=uuid(4);
 const matches=[{id:'open',a,b,status:'ready'},{id:'resolved',a,b,status:'finished'},{id:'own',a:c,b,status:'ready'}];
 const reports=matches.map(m=>({id:m.id,match_id:m.id,is_current:true,result:{kind:'played',a:2,b:1},evidence:'Fixture '+m.id,decided_by:m.id==='resolved'?self:null}));
 global.fetch=async url=>Response.json(url.includes('tournament-engine')?{state:{game:'cs2',matches}}:{
  rules:{require_confirmation:true},referees:[],reports,captainEntries:[],userId:self,
  confirmations:reports.map(r=>({report_id:r.id,entry_id:b,accepted:false,reason:'Fixture reason'})),
 });
 const Component=load('components/hub/TournamentResults.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{
  id:uuid(20),owner:true,ru:false,locked:true,name:String,players:[{entry_id:c,user_id:self,nickname:'QA'}],disputesOnly:true,
 }));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const choices=view.root.findAllByProps({'aria-pressed':false});
 assert.equal(choices.length,1);
 assert.match(JSON.stringify(choices[0].children.map(child=>typeof child==='string'?child:child.children)),/open/);
 assert.equal(view.root.findAllByType('article').length,0);
 await Renderer.act(async()=>choices[0].props.onClick());
 assert.equal(view.root.findAllByType('article').length,1);
 assert.equal(view.root.findAllByType('form').length,1);
 const rendered=JSON.stringify(view.toJSON());
 assert.match(rendered,/Fixture open|Accept score as referee/);
 assert.doesNotMatch(rendered,/Fixture own|Fixture resolved|Assign referee/);
});

test('organizer attention keeps failed and empty reads distinct and opens only the top task',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const Attention=load('components/hub/OrganizerAttention.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;
 const opened=[];
 let fail=true,view;
 global.fetch=async()=>fail?Response.json({}, {status:503}):Response.json({window:null,roster:[]});
 const props={event:{id:'qa',status:'open'},ru:false,launched:false,pending:0,onOpen:task=>opened.push(task)};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Attention,props));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 assert.equal(view.root.findByProps({role:'alert'}).children.join(''),'Could not check tournament tasks.');
 fail=false;
 await Renderer.act(async()=>view.root.findByType('button').props.onClick());
 assert.equal(view.root.findByProps({role:'status'}).children.join(''),'No tasks.');
 await Renderer.act(async()=>view.update(React.createElement(Attention,{...props,pending:2})));
 const action=view.root.findByType('button');
 assert.equal(action.children.join(''),'Go to entries');
 action.props.onClick();
 assert.deepEqual(opened,['entries']);
});

for(const game of ['cs2','fc'])test(`report sync after a failed refresh for ${game}`,async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const ru=game==='cs2',a=uuid(3),b=uuid(4);
 const values=ru?{a:'2',b:'1'}:{a:'1',b:'1',pa:'3',pb:'4'};
 values.evidence='QA evidence draft';
 const expected=ru?{kind:'played',a:2,b:1}:{kind:'played',a:1,b:1,penalties:{a:3,b:4}};
 const posts=[];
 let reads=0,mode='initial',release,view;
 global.fetch=async (url,options)=>{
  if(options?.method==='POST'){
   posts.push(JSON.parse(options.body));
   mode='failed';
   return Response.json({saved:true});
  }
  reads++;
  if(mode==='retry')await new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve();};});
  const engine=url.includes('tournament-engine');
  if(mode==='failed'&&!engine)return Response.json({error:'Unavailable'},{status:503});
  return Response.json(engine?{state:{game,matches:[{id:'U1.0',a,b,status:'ready'}]}}:{
   rules:{},referees:[],confirmations:[],captainEntries:[a],userId:uuid(1),
   reports:mode==='retry'?[{id:'qa-report',match_id:'U1.0',is_current:true,result:expected,evidence:values.evidence}]:[],
  });
 };
 const Component=load('components/hub/TournamentResults.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{id:uuid(2),owner:false,ru,locked:true,name:String,players:[]}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const submitForm=()=>view.root.findAllByType('form').find(form=>form.findAllByProps({name:'evidence'}).length);
 const submitButton=()=>submitForm().findByType('button');
 const submit=()=>submitForm().props.onSubmit({preventDefault(){},currentTarget:values});
 await Renderer.act(async()=>submit());
 assert.equal(submitButton().props.disabled,true);
 const evidence=submitForm().findByProps({name:'evidence'});
 assert.match(JSON.stringify(view.toJSON()),ru?/Сохранено, но протоколы/:/Saved, but reports/);

 mode='retry';
 await Renderer.act(async()=>{
  submit();
  const retry=view.root.findByProps({children:ru?'Повторить обновление':'Retry refresh'});
  retry.props.onClick();
  retry.props.onClick();
 });
 assert.equal(reads,6,'one GET per endpoint on mount, after POST and on retry');
 assert.equal(posts.length,1);
 assert.deepEqual(posts[0].result,expected);
 assert.equal(posts[0].evidence,values.evidence);
 assert.equal(submitForm().findByProps({name:'evidence'}),evidence);
 assert.equal(submitButton().props.disabled,true);
 await Renderer.act(async()=>release());
 assert.equal(submitButton().props.disabled,false);
 assert.equal(submitForm().findByProps({name:'evidence'}),evidence);
 assert.match(JSON.stringify(view.toJSON()),ru?/Предложенный счёт.*2.*1/:/Reported score.*1.*1.*penalties.*3:4/);
});

test('ambiguous CS2 referee save never reports success and retry clears private data on 401',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const a=uuid(3),b=uuid(4);
 let posts=0,mode='initial',view;
 global.fetch=async (url,options)=>{
  if(options?.method==='POST'){
   posts++;
   if(posts===1)throw new TypeError('Connection lost after request');
   return Response.json({saved:true});
  }
  if(mode==='expired'&&url.includes('tournament-engine'))return new Response(null,{status:401});
  if(url.includes('tournament-engine'))return Response.json({state:{game:'cs2',matches:[{id:'U1.0',a,b,status:'ready'}]}});
  return Response.json({
   rules:{},referees:[{user_id:uuid(1)}],confirmations:[],captainEntries:[],userId:uuid(1),
   reports:[{id:'qa-report',match_id:'U1.0',is_current:true,result:{kind:'played',a:2,b:1},evidence:'QA private evidence'}],
  });
 };
 const Component=load('components/hub/TournamentResults.tsx',{'@/lib/tournament/open-disputes':openDisputes}).default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{
  id:uuid(2),owner:false,ru:false,locked:true,name:String,players:[],
 }));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const decide=()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{reason:'QA referee decision'}});
 const screen=()=>JSON.stringify(view.toJSON());
 await Renderer.act(async()=>decide());
 assert.match(screen(),/Saving could not be confirmed/);
 assert.doesNotMatch(screen(),/Saved\./);
 assert.equal(view.root.findByProps({children:'Accept score as referee'}).props.disabled,true);
 const retry=()=>view.root.findByProps({children:'Retry refresh'}).props.onClick();
 await Renderer.act(async()=>{decide();retry();});
 assert.equal(posts,1);
 assert.doesNotMatch(screen(),/Saving could not be confirmed|Saved\./);
 assert.equal(view.root.findByProps({children:'Accept score as referee'}).props.disabled,false);
 mode='expired';
 await Renderer.act(async()=>decide());
 assert.equal(posts,2);
 assert.match(screen(),/Sign in to continue/);
 assert.doesNotMatch(screen(),/QA private evidence|Accept score as referee|Saved\./);
});

function attentionClock(start=1000){
 const timers=new Map(), listeners=new Set();
 let now=start;
 const document={
  visibilityState:'visible',
  addEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.add(fn);},
  removeEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.delete(fn);},
 };
 const globals={
  Date:{now:()=>now,parse:Date.parse},document,
  setTimeout(fn,delay){const key=Symbol();timers.set(key,{fn,at:now+delay});return key;},
  clearTimeout(key){timers.delete(key);},
 };
 return {globals,timers,listeners,advance(to){
  now=to;
  for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}
 },visibility(value){document.visibilityState=value;listeners.forEach(listener=>listener());}};
}

for(const ru of [true,false])test(`organizer attention rereads check-in at opening and closing RU=${ru}`,async t=>{
 const clock=attentionClock(),requests=[];
 const checkin={window:{enabled:true,opens_at:new Date(2000).toISOString(),closes_at:new Date(3000).toISOString()},
  roster:[{admission:'approved',checkin_enabled:true,checked_in:false}]};
 let view,unavailable=false;
 const Attention=load('components/hub/OrganizerAttention.tsx',{'@/lib/tournament/open-disputes':openDisputes},{
  ...clock.globals,fetch:async(url)=>{requests.push(url);return unavailable?new Response(null,{status:503}):Response.json(checkin);},
 }).default;
 const props={event:{id:'qa',status:'open'},ru,launched:false,pending:0,onOpen:()=>{}};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Attention,props));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const screen=()=>JSON.stringify(view.toJSON());
 assert.match(screen(),ru?/Нет задач/:/No tasks/);
 await Renderer.act(async()=>clock.advance(2000));
 assert.equal(requests.length,2);
 assert.match(screen(),ru?/Ждут check-in.*1/:/Players yet to check in.*1/);
 unavailable=true;
 await Renderer.act(async()=>clock.advance(3000));
 assert.equal(requests.length,3);
 assert.match(screen(),ru?/Не удалось проверить задачи/:/Could not check tournament tasks/);
 assert.doesNotMatch(screen(),/Нет задач|No tasks|Ждут check-in|Players yet to check in/);
 unavailable=false;
 await Renderer.act(async()=>view.root.findByType('button').props.onClick());
 assert.equal(requests.length,4);
 assert.match(screen(),ru?/Нет задач/:/No tasks/);
});

test('organizer attention refreshes when visible without parallel batches and discards obsolete context',async t=>{
 const clock=attentionClock(),requests=[];
 let view;
 const Attention=load('components/hub/OrganizerAttention.tsx',{'@/lib/tournament/open-disputes':openDisputes},{
  ...clock.globals,fetch:(url,{signal})=>new Promise(resolve=>requests.push({url,signal,resolve})),
 }).default;
 const props={event:{id:'qa-old',status:'open'},ru:false,launched:false,pending:0,onOpen:()=>{}};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Attention,props));});
 t.after(async()=>{if(view)await Renderer.act(async()=>view.unmount());});
 const data={window:{enabled:true,opens_at:new Date(2000).toISOString(),closes_at:new Date(3000).toISOString()},
  roster:[{admission:'approved',checkin_enabled:true,checked_in:false}]};
 await Renderer.act(async()=>requests[0].resolve(Response.json(data)));
 await Renderer.act(async()=>{clock.visibility('hidden');clock.advance(2100);});
 assert.equal(requests.length,1);
 await Renderer.act(async()=>{clock.visibility('visible');clock.visibility('visible');});
 assert.equal(requests.length,2);
 await Renderer.act(async()=>view.update(React.createElement(Attention,{...props,event:{id:'qa-new',status:'open'}})));
 assert.equal(requests[1].signal.aborted,true);
 assert.match(requests[2].url,/qa-new$/);
 await Renderer.act(async()=>requests[2].resolve(new Response(null,{status:401})));
 await Renderer.act(async()=>requests[1].resolve(Response.json(data)));
 const screen=()=>JSON.stringify(view.toJSON());
 assert.match(screen(),/Sign in again/);
 assert.doesNotMatch(screen(),/Players yet to check in|No tasks/);
 await Renderer.act(async()=>{clock.visibility('hidden');clock.visibility('visible');});
 assert.equal(requests.length,4);
 await Renderer.act(async()=>view.unmount());
 view=null;
 assert.equal(requests[3].signal.aborted,true);
 assert.equal(clock.listeners.size,0);
 assert.equal(clock.timers.size,0);
 await Renderer.act(async()=>requests[3].resolve(Response.json(data)));
});

test('organizer attention updates launched disputes on visibility and cancels pending siblings on 401',async t=>{
 const clock=attentionClock(),requests=[];
 let view;
 const Attention=load('components/hub/OrganizerAttention.tsx',{'@/lib/tournament/open-disputes':openDisputes},{
  ...clock.globals,fetch:(url,{signal})=>new Promise(resolve=>requests.push({url,signal,resolve})),
 }).default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Attention,{event:{id:'qa',status:'closed'},ru:true,launched:true,pending:0,onOpen:()=>{}}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const reports={userId:'owner',referees:[],reports:[{id:'one',match_id:'U1.0',is_current:true,decided_by:null}],
  confirmations:[{report_id:'one',accepted:false}]};
 const engine={state:{matches:[{id:'U1.0',a:'team-a',b:'team-b',status:'ready'}]}};
 assert.equal(requests.length,3);
 await Renderer.act(async()=>{
  for(const entry of requests)entry.resolve(Response.json(entry.url.includes('results')?reports:entry.url.includes('engine')?engine:{players:[]}));
 });
 assert.match(JSON.stringify(view.toJSON()),/Открытые споры.*1/);
 await Renderer.act(async()=>{clock.visibility('hidden');clock.visibility('visible');clock.visibility('visible');});
 assert.equal(requests.length,6);
 await Renderer.act(async()=>requests[4].resolve(new Response(null,{status:401})));
 assert.ok(requests.slice(3).every(entry=>entry.signal.aborted));
 await Renderer.act(async()=>{requests[3].resolve(Response.json(reports));requests[5].resolve(Response.json({players:[]}));});
 assert.match(JSON.stringify(view.toJSON()),/Войдите снова/);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/Открытые споры|Нет задач/);
});
