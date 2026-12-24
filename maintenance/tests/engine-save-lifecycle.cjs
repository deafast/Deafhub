const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
function load(file,imports={},globals={}){
 const scope={exports:{},Error,AbortController,crypto,structuredClone,document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}},FormData:class{constructor(values){this.values=values;}get(key){return this.values[key]??null;}},require:name=>imports[name]??require(name),...globals};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,scope);return scope.exports;
}
const engine=load('lib/tournament/engine.ts'),resultForm=load('lib/tournament/result-form.ts'),Schedule=load('components/hub/MatchSchedule.tsx').default;
const entries=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
async function mount(t,{ru=true,game='cs2',fetch,onSaved=async()=>{},unlaunched=false}){
 const state=engine.createTournament(game,entries,{format:'single',grandFinal:'single',bestOf:1,groups:[],qualify:2,points:{win:3,draw:1,loss:0}});
 const Component=load('components/hub/TournamentEngine.tsx',{
  './DotaImportedMatch':{default:()=>null},'./TournamentBracket':{default:()=>null},'./MatchSchedule':{default:Schedule},'@/lib/tournament/engine':engine,'@/lib/tournament/result-form':resultForm,
  '@/lib/supabase/client':{createClient:()=>game==='dota2'?null:{}},'@/lib/tournament/updates':{startTournamentUpdates:()=>({stop(){},refresh(){}})},
 },{fetch:(url,options={})=>fetch(options,{revision:1,state})}).default;
 const props={id:'event',game,owner:true,ru,approved:entries,name:id=>'PRIVATE ENTRY '+id,onSaved,initial:unlaunched?null:{revision:1,state}};
 let view;await act(async()=>{view=create(React.createElement(Component,props));});
 const change=next=>view.update(React.createElement(Component,{...props,...next}));
 t.after(async()=>{await act(async()=>view.unmount());});
 const submit=kind=>view.root.findAllByType('form').find(form=>form.findAllByType('input').some(input=>input.props.name===(kind==='schedule'?'scheduledAt':'a'))).props.onSubmit;
 const event=kind=>({preventDefault(){},currentTarget:kind==='schedule'?{scheduledAt:'2026-11-01T18:30',reason:'Checked schedule'}:{a:'0',b:'1',reason:'Checked result'}});
 return {view,submit,event,change};
}
for(const ru of [true,false])test(`engine names each FC player in goals and penalty labels RU=${ru}`,async t=>{
 const writes=[];
 const {view}=await mount(t,{ru,game:'fc',fetch:async(options,current)=>{
  if(options.method==='POST')writes.push(JSON.parse(options.body));
  return Response.json(current);
 }});
 const scoreLabels=view.root.findAllByType('label').filter(label=>
  label.findAllByType('input').some(input=>['a','b','penalties_a','penalties_b'].includes(input.props.name)));
 assert.equal(scoreLabels.length,4);
 for(const [index,field] of ['a','b','penalties_a','penalties_b'].entries()){
  const label=scoreLabels.find(item=>item.findByType('input').props.name===field);
  const metric=index<2?(ru?'Голы':'Goals'):(ru?'Пенальти':'Penalties');
  assert.equal(label.children.filter(child=>typeof child==='string').join(''),`${metric} · PRIVATE ENTRY ${entries[index%2]}`);
 }
 assert.equal(writes.length,0);
});
for(const ru of [true,false])for(const game of ['dota2','cs2'])test(`engine serializes result/schedule actions and retries after failure ${game} RU=${ru}`,async t=>{
 const posts=[];let finish,saved=0;
 const f=await mount(t,{ru,game,onSaved:async()=>{saved++;},fetch:async(options,current)=>{
  if(options.method!=='POST')return Response.json(current);
  posts.push(JSON.parse(options.body));return posts.length===1?new Promise(resolve=>{finish=resolve;}):Response.json({...current,revision:2});
 }});
 await act(async()=>{const result=f.submit('result'),schedule=f.submit('schedule');result(f.event('result'));schedule(f.event('schedule'));});
 assert.equal(posts.length,1,'a second command was sent before React updated busy');
 await act(async()=>{finish(Response.json({error:'Revision conflict; reload tournament'},{status:409}));await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(saved,0);
 await act(async()=>{f.submit('result')(f.event('result'));await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(posts.length,2);assert.equal(saved,1);assert.equal(posts[1].revision,1);
 assert.equal(f.view.root.findAll(node=>node.props.role==='alert').length,0);
});
for(const ru of [true,false])for(const phase of ['response','json','http-error','network-error'])test(`closed engine ignores late save ${phase} RU=${ru}`,async t=>{
 let finish,saved=0,gets=0;
 const f=await mount(t,{ru,onSaved:async()=>{saved++;},fetch:async(options,current)=>{
  if(options.method!=='POST'){gets++;return Response.json(current);}
  if(phase==='json')return {ok:true,status:200,json:()=>new Promise(resolve=>{finish=()=>resolve({...current,revision:2});})};
  return new Promise((resolve,reject)=>{finish=()=>phase==='network-error'?reject(new Error('Connection lost')):resolve(phase==='http-error'?Response.json({error:'Unavailable'},{status:503}):Response.json({...current,revision:2}));});
 }});
 await act(async()=>{f.submit('result')(f.event('result'));});
 await act(async()=>f.view.unmount());
 await act(async()=>{finish();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(saved,0,'save refreshed the parent after its page closed');
 assert.equal(gets,0,'failed save reloaded a closed engine');
});
for(const ru of [true,false])test(`engine save HTTP401 clears private state before another response RU=${ru}`,async t=>{
 let saved=0,finishParent,finishGet;
 const f=await mount(t,{ru,onSaved:()=>{saved++;return new Promise(resolve=>{finishParent=resolve;});},fetch:async options=>options.method==='POST'?new Response('Session expired',{status:401}):new Promise(resolve=>{finishGet=resolve;})});
 await act(async()=>{f.submit('result')(f.event('result'));await new Promise(resolve=>setImmediate(resolve));});
 assert.doesNotMatch(JSON.stringify(f.view.toJSON()),/PRIVATE ENTRY/,'POST401 kept the private bracket until a later GET');
 assert.equal(f.view.root.findAllByType('form').length,0);
 assert.equal(saved,1,'parent catalog did not recheck the expired session');
 await act(async()=>{finishParent?.();finishGet?.(new Response('Session expired',{status:401}));await new Promise(resolve=>setImmediate(resolve));});
});
for(const ru of [true,false])test(`engine POST401 invalidates an older successful GET RU=${ru}`,async t=>{
 let finishGet,signal,current;
 const f=await mount(t,{ru,fetch:async(options,snapshot)=>{
  current=snapshot;if(options.method==='POST')return new Response('Session expired',{status:401});
  signal=options.signal;return new Promise(resolve=>{finishGet=resolve;});
 }});
 await act(async()=>{f.view.root.findAllByType('button').find(node=>node.children.join('')===(ru?'Обновить этапы':'Refresh stages')).props.onClick();});
 await act(async()=>{f.submit('result')(f.event('result'));});
 await act(async()=>{finishGet(Response.json(current));});
 assert.equal(signal.aborted,true,'expired session did not cancel an older engine read');
 assert.doesNotMatch(JSON.stringify(f.view.toJSON()),/PRIVATE ENTRY/);
 assert.equal(f.view.root.findAllByType('form').length,0);
});
for(const ru of [true,false])for(const phase of ['response','json'])test(`engine GET401 invalidates an older successful POST ${phase} RU=${ru}`,async t=>{
 let finishPost,saved=0;
 const f=await mount(t,{ru,onSaved:async()=>{saved++;},fetch:async(options,current)=>{
  if(options.method!=='POST')return new Response('Session expired',{status:401});
  return phase==='response'?new Promise(resolve=>{finishPost=()=>resolve(Response.json({...current,revision:2}));}):{ok:true,status:200,json:()=>new Promise(resolve=>{finishPost=()=>resolve({...current,revision:2});})};
 }});
 await act(async()=>{f.submit('result')(f.event('result'));});
 await act(async()=>{f.view.root.findAllByType('button').find(node=>node.children.join('')===(ru?'Обновить этапы':'Refresh stages')).props.onClick();});
 assert.equal(saved,1);
 await act(async()=>{finishPost();await new Promise(resolve=>setImmediate(resolve));});
 assert.doesNotMatch(JSON.stringify(f.view.toJSON()),/PRIVATE ENTRY/,'late save restored a signed-out bracket');
 assert.equal(f.view.root.findAllByType('form').length,0);assert.equal(saved,1);
});

for(const kind of ['launch','schedule','result'])test(`engine sync preserves the ${kind} action until fresh revision and catalog`,async t=>{
 const ru=kind!=='result',launch=kind==='launch',known=kind!=='result';
 const posts=[];
 let reads=0,parent=0,recover=false,release;
 const f=await mount(t,{ru,unlaunched:launch,onSaved:async()=>{
  parent++;
  if(known&&parent===1)throw Error('Competition service unavailable');
 },fetch:async(options,current)=>{
  const updated={...current,revision:launch?1:2};
  if(options.method==='POST'){
   posts.push(JSON.parse(options.body));
   if(!known&&posts.length===1)throw Error('Connection lost');
   return Response.json({...updated,revision:posts.length===1?updated.revision:3});
  }
  reads++;
  if(!recover)return Response.json({}, {status:503});
  return new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve(Response.json(updated));};});
 }});
 const button=label=>f.view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const label=launch?'Запустить этапы':kind==='schedule'?'Сохранить время':'Save decision';
 const form=launch?()=>f.view.root.findByType('form'):()=>button(label).parent;
 const fields={format:'single',grandFinal:'single',bestOf:'1',groups:'0',qualify:'2',win:'3',draw:'1',loss:'0'};
 const submit=launch?()=>form().props.onSubmit({preventDefault(){},currentTarget:fields}):()=>f.submit(kind)(f.event(kind));
 await act(async()=>submit());
 assert.equal(button(label)?.props.disabled,true);
 const value=form().findByProps({name:launch?'format':'reason'});
 const screen=()=>JSON.stringify(f.view.toJSON());
 assert.match(screen(),known?/Сохранено, но данные турнира/:/Saving could not be confirmed/);
 const earlierReads=reads;
 recover=true;
 const retry=button(ru?'Повторить обновление':'Retry refresh').props.onClick;
 await act(async()=>{submit();retry();retry();});
 assert.equal(posts.length,1);
 assert.equal(reads,earlierReads+1);
 assert.equal(form().findByProps({name:launch?'format':'reason'}),value);
 await act(async()=>release());
 assert.equal(button(ru?'Повторить обновление':'Retry refresh'),undefined);
 assert.ok(parent>=1);
 if(launch)assert.equal(button(label),undefined);
 else{
  assert.equal(button(label).props.disabled,false);
  await act(async()=>submit());
  assert.equal(posts[1].revision,2);
  assert.notEqual(posts[0].request_id,posts[1].request_id);
 }
});

test('engine retry ignores older revisions and clears pending data on 401',async t=>{
 let reads=0,posts=0,parent=0;
 const f=await mount(t,{ru:false,onSaved:async()=>{parent++;throw Error('Competition service unavailable');},fetch:async(options,current)=>{
  if(options.method==='POST'){posts++;return Response.json({...current,revision:2});}
  return ++reads===1?Response.json(current):new Response(null,{status:401});
 }});
 const screen=()=>JSON.stringify(f.view.toJSON());
 const retry=()=>f.view.root.findByProps({children:'Retry refresh'}).props.onClick();
 await act(async()=>f.submit('schedule')(f.event('schedule')));
 await act(async()=>retry());
 assert.match(screen(),/Saved, but tournament data/);
 assert.equal(parent,1,'an older GET must not reconcile the catalog');
 await act(async()=>retry());
 assert.equal(posts,1);
 assert.equal(f.view.root.findAllByType('form').length,0);
 assert.match(screen(),/Sign in to continue|Sign in required/);
 assert.doesNotMatch(screen(),/PRIVATE ENTRY|Saved, but tournament data/);
});

test('engine context change discards an outstanding action from the former tournament',async t=>{
 let finish,reads=0,parent=0,current;
 const f=await mount(t,{onSaved:async()=>{parent++;},fetch:async(options,snapshot)=>{
  if(options.method==='POST')return new Promise(resolve=>{finish=resolve;current=snapshot;});
  reads++;
  return Response.json(snapshot);
 }});
 await act(async()=>f.submit('schedule')(f.event('schedule')));
 await act(async()=>f.change({id:'other',owner:false,initial:null}));
 await act(async()=>finish(Response.json({...current,revision:2})));
 assert.equal(reads,0);
 assert.equal(parent,0);
 assert.equal(f.view.root.findAllByType('form').length,0);
 assert.doesNotMatch(JSON.stringify(f.view.toJSON()),/PRIVATE ENTRY|Сохранено/);
});
