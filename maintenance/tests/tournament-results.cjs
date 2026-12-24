const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},URL,URLSearchParams,Headers,Response,AbortController,FormData:function(form){return form??new FormData()},fetch:(...args)=>global.fetch(...args),require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');let user={id:uuid(1)},calls=[],failure=null;
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{calls.push({name,args});return {data:{saved:true},error:failure};}};
const route=load('app/api/tournament-results/route.ts',{'next/server':{NextResponse:{json:(v,init)=>Response.json(v,init)}},'@/lib/supabase/server':{createClient:async()=>client}});
const body={action:'submit',tournament_id:uuid(2),match_id:'U1.0',entry_id:uuid(3),result:{kind:'played',a:1,b:0},evidence:'Recording link supplied by captain'};
const request=(value=body,origin='https://preview.example')=>({headers:new Headers({origin}),nextUrl:new URL('https://preview.example/api/tournament-results'),body:Response.json(value).body});
test('result report API uses authenticated RPC and strips forged actor fields',async()=>{calls=[];const r=await route.POST(request({...body,actor_id:uuid(99),decided_by:uuid(99)}));assert.equal(r.status,200);assert.equal(calls[0].name,'hub_result_action');assert.equal(calls[0].args.p.actor_id,undefined);assert.equal(calls[0].args.p.decided_by,undefined);assert.match(r.headers.get('cache-control'),/no-store/);});
test('result API rejects guest, cross-origin, fractional score and oversized evidence',async()=>{calls=[];user=null;assert.equal((await route.POST(request())).status,401);user={id:uuid(1)};assert.equal((await route.POST(request(body,'https://foreign.example'))).status,403);for(const value of [{...body,result:{kind:'played',a:1.5,b:0}},{...body,evidence:'x'.repeat(2001)},{...body,action:'decide',report_id:uuid(4),reason:'x'}])assert.equal((await route.POST(request(value))).status,400);assert.equal(calls.length,0);});
test('result API returns scoped-role denial and hides database internals',async()=>{failure={message:'Referee required'};assert.equal((await route.POST(request())).status,403);failure={message:'private SQL diagnostic'};assert.equal((await (await route.POST(request())).json()).error,'Could not save match report');failure=null;});
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
test('Dota BO3 match reports load authorized cards on demand and keep the manual form',async t=>{
 const originalFetch=global.fetch;
 t.after(()=>{global.fetch=originalFetch;});
 let status=503,closedRequest,completeRead;
 const reads=[];
 global.fetch=async (url,options)=>{
  if(url.startsWith('/api/dota-match-import?')){
   assert.equal(options.method,undefined);
   reads.push(url);
   if(status==='delayed'){
    closedRequest=options.signal;
    return new Promise(resolve=>{completeRead=resolve;});
   }
   if(status==='empty')return Response.json({roster_status:'snapshot_unavailable',cards:[]});
   return status===200?Response.json({roster_status:'incomplete_roster',cards:[{map:2,matchId:'1234',status:'verified'}]}):Response.json({}, {status});
  }
  if(url.includes('tournament-engine'))return Response.json({state:{game:'dota2',config:{bestOf:3},matches:[{id:'U1.0',a:uuid(3),b:uuid(4),status:'ready'}]}});
  return Response.json({rules:null,referees:[],reports:[],confirmations:[],captainEntries:[uuid(3)],userId:uuid(1)});
 };
 const Component=load('components/hub/TournamentResults.tsx').default;
 const props={id:uuid(2),ru:false,owner:false,locked:true,rosterSize:5,name:id=>id,players:[]};
 let view;
 const go=fn=>Renderer.act(async()=>fn());
 const button=label=>view.root.findAllByType('button').find(node=>node.props.children===label);
 await go(()=>{view=Renderer.create(React.createElement(Component,props));});
 t.after(async()=>go(()=>view.unmount()));
 assert.equal(reads.length,0);
 await go(()=>button('BO3 maps').props.onClick());
 assert.match(JSON.stringify(view.toJSON()),/Could not load maps/);
 assert.equal(view.root.findAllByType('form').length,1);
 status=200;
 await go(()=>button('Retry loading maps').props.onClick());
 assert.equal(reads[1],`/api/dota-match-import?tournament=${props.id}&match=U1.0`);
 assert.match(JSON.stringify(view.toJSON()),/1234/);
 assert.match(JSON.stringify(view.toJSON()),/Verified/);
 assert.match(JSON.stringify(view.toJSON()),/Saved roster data is incomplete/);
 await go(()=>button('Hide series maps').props.onClick());
 status=403;
 await go(()=>button('BO3 maps').props.onClick());
 assert.match(JSON.stringify(view.toJSON()),/do not have access/);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/Match ID/);
 await go(()=>button('Hide series maps').props.onClick());
 status='empty';
 await go(()=>button('BO3 maps').props.onClick());
 assert.match(JSON.stringify(view.toJSON()),/No saved maps yet/);
 assert.match(JSON.stringify(view.toJSON()),/no saved rosters for this series/);
 await go(()=>button('Hide series maps').props.onClick());
 status='delayed';
 await go(()=>button('BO3 maps').props.onClick());
 await go(()=>button('Hide series maps').props.onClick());
 assert.equal(closedRequest.aborted,true);
 await go(()=>completeRead(Response.json({roster_status:'ready',cards:[{map:1,matchId:'5678',status:'waiting'}]})));
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/5678/);
 await go(()=>view.update(React.createElement(Component,{...props,rosterSize:1})));
 assert.equal(button('BO3 maps'),undefined);
});
test('organizer dispute queue shows only unresolved current objections and reuses the decision action',async t=>{
 const originalFetch=global.fetch;
 t.after(()=>{global.fetch=originalFetch;});
 const [open,closed,old,accepted]=[10,11,12,13].map((n,index)=>({
  id:uuid(n),match_id:'M'+index,is_current:n!==12,decided_by:n===11?uuid(1):null,
  result:{kind:'played',a:1,b:0},evidence:'Evidence '+n,
 }));
 const matches=[open,closed,old,accepted].map(report=>({id:report.match_id,a:uuid(3),b:uuid(4),status:'ready'}));
 const confirmations=[open,closed,old,accepted].map(report=>({report_id:report.id,entry_id:uuid(4),accepted:report===accepted,reason:'Written objection '+report.match_id}));
 const writes=[];
 let refused=false;
 global.fetch=async (url,options)=>{
  if(options?.method==='POST'){
   writes.push(JSON.parse(options.body));
   open.decided_by=uuid(1);
   return Response.json({saved:true});
  }
  if(refused)return Response.json({error:'Unavailable'},{status:503});
  return Response.json(url.includes('tournament-engine')?{state:{game:'cs2',matches}}:{
   rules:null,referees:[],reports:[open,closed,old,accepted],confirmations,captainEntries:[],userId:uuid(1),
  });
 };
 const Component=load('components/hub/TournamentResults.tsx').default;
 const props={id:uuid(2),ru:false,owner:true,showDisputeQueue:true,locked:true,name:id=>id,players:[]};
 let view;
 const go=fn=>Renderer.act(async()=>fn());
 const buttons=()=>view.root.findAllByType('button');
 const button=label=>buttons().find(node=>node.props.children===label);
 const queue=()=>buttons().filter(node=>typeof node.props['aria-pressed']==='boolean');
 await go(()=>{view=Renderer.create(React.createElement(Component,props));});
 t.after(async()=>go(()=>view.unmount()));
 await go(()=>button('Open disputes').props.onClick());
 assert.equal(queue().length,1);
 assert.match(JSON.stringify(view.toJSON()),/M0/);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/M[123]/);
 await go(()=>queue()[0].props.onClick());
 assert.match(JSON.stringify(view.toJSON()),/Written objection M0/);
 assert.equal(view.root.findAllByType('form').length,1);
 await go(()=>button('Back to disputes').props.onClick());
 assert.equal(view.root.findAllByType('form').length,0);
 await go(()=>queue()[0].props.onClick());
 await go(()=>view.update(React.createElement(Component,{...props,players:[{entry_id:uuid(3),user_id:uuid(1)}]})));
 assert.equal(view.root.findAllByType('form').length,0);
 assert.match(JSON.stringify(view.toJSON()),/cannot adjudicate your own match/);
 await go(()=>view.update(React.createElement(Component,props)));
 const form=new FormData();
 form.set('reason','Reviewed the recording');
 await go(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:form}));
 assert.deepEqual(writes,[{action:'decide',match_id:'M0',report_id:uuid(10),reason:'Reviewed the recording',tournament_id:uuid(2)}]);
 assert.equal(queue().length,0);
 assert.match(JSON.stringify(view.toJSON()),/There are no open disputes/);
 refused=true;
 await go(()=>button('Refresh reports').props.onClick());
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/There are no open disputes/);
 await go(()=>view.update(React.createElement(Component,{...props,owner:false})));
 assert.equal(button('Open disputes'),undefined);
 assert.equal(writes.length,1);
});
for(const ru of [true,false])test(`captain sees report forms; unrelated player cannot submit or adjudicate RU=${ru}`,async t=>{const original=global.fetch;t.after(()=>{global.fetch=original;});let captain=true;const data=()=>({rules:{require_confirmation:true},referees:[],reports:[],confirmations:[],captainEntries:captain?[uuid(3)]:[],userId:uuid(1)});global.fetch=async url=>Response.json(url.includes('tournament-engine')?{state:{game:'cs2',matches:[{id:'U1.0',a:uuid(3),b:uuid(4),status:'ready'}]}}:data());const component=load('components/hub/TournamentResults.tsx').default;let view;const props={id:uuid(2),owner:false,ru,locked:true,name:id=>id,players:[]};await Renderer.act(async()=>{view=Renderer.create(React.createElement(component,props));});assert.equal(view.root.findAllByType('form').length,1);captain=false;await Renderer.act(async()=>{view.unmount();view=Renderer.create(React.createElement(component,props));});assert.equal(view.root.findAllByType('form').length,0);await Renderer.act(async()=>view.unmount());});
