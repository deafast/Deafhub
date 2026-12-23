const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const uid='00000000-0000-4000-8000-000000000001';
const data={userId:uid,policy:{version:uid,body:'CURRENT PARTICIPATION RULES',require_acceptance:true,bronze:'none'},players:[],attestations:[],reviews:[],batches:[],awards:[],audit:[],engineAudit:[]};
async function mount(ru,fetch,onSaved=async()=>{},extra={}){
 const child={__esModule:true,default:()=>null},scope={exports:{},Error,AbortController,fetch,FormData:class{constructor(values){this.values=values;}get(key){return this.values[key]??null;}},require:name=>['./TournamentCheckin','./TournamentResults','./TournamentAutoAdmission'].includes(name)?child:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/hub/TournamentOperations.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,scope);
 const props={id:uid,owner:true,ru,status:'finished',locked:true,entries:[],name:()=> 'Team',onSaved,...extra};
 let view;await act(async()=>{view=create(React.createElement(scope.exports.default,props));});
 const change=next=>view.update(React.createElement(scope.exports.default,{...props,...next}));
 return {view,change,refresh:()=>view.root.findAllByType('button').find(n=>n.children.join('')===(ru?'Обновить':'Refresh')).props.onClick(),save:()=>view.root.findAllByType('button').find(n=>n.children.join('')===(ru?'Выдать награды по результатам':'Issue result-based awards')).props.onClick()};
}
for(const ru of [true,false])for(const phase of ['response','json'])test(`operations cancels pending read ${phase} when its page closes RU=${ru}`,async()=>{
 let signal,finish;
 const f=await mount(ru,async(_url,options)=>{
  signal=options.signal;
  return phase==='response'?new Promise(resolve=>{finish=()=>resolve(Response.json(data));}):{ok:true,status:200,json:()=>new Promise(resolve=>{finish=()=>resolve(data);})};
 });
 await act(async()=>f.refresh());await act(async()=>f.view.unmount());
 assert.equal(signal?.aborted,true,'GET remains active after its panel unmounts');
 await act(async()=>{finish();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.view.toJSON(),null);
});
for(const ru of [true,false])test(`operations replaces an obsolete GET after save and keeps the current snapshot RU=${ru}`,async()=>{
 let gets=0,signal,finish,postSignal,saved=0;
 const f=await mount(ru,async(_url,options={})=>{
  if(options.method==='POST'){postSignal=options.signal;return Response.json({saved:true});}
  if(++gets===2){signal=options.signal;return new Promise(resolve=>{finish=resolve;});}
  return Response.json(gets===1?data:{...data,policy:{...data.policy,body:'UPDATED PARTICIPATION RULES'}});
 },async()=>{saved++;});
 await act(async()=>f.refresh());await act(async()=>f.refresh());await act(async()=>f.save());
 assert.equal(signal?.aborted,true,'superseded GET continued after a save-triggered refresh');
 assert.equal(postSignal,undefined,'server mutation must not be cancelled with a read');assert.equal(saved,1);
 await act(async()=>{finish(Response.json({error:'Obsolete request failure'},{status:503}));});
 assert.match(JSON.stringify(f.view.toJSON()),/UPDATED PARTICIPATION RULES/);
 assert.doesNotMatch(JSON.stringify(f.view.toJSON()),/Obsolete request failure|CURRENT PARTICIPATION RULES/);
 await act(async()=>f.view.unmount());
});
for(const ru of [true,false])test(`operations ignores an actual AbortError while replacing a GET RU=${ru}`,async()=>{
 let gets=0;
 const f=await mount(ru,async(_url,options={})=>{
  if(options.method==='POST')return Response.json({saved:true});
  if(++gets===2)return new Promise((_resolve,reject)=>options.signal?.addEventListener('abort',()=>reject(new DOMException('Superseded read','AbortError')),{once:true}));
  return Response.json(gets===1?data:{...data,policy:{...data.policy,body:'UPDATED PARTICIPATION RULES'}});
 });
 await act(async()=>f.refresh());await act(async()=>f.refresh());await act(async()=>f.save());
 assert.equal(gets,3);assert.match(JSON.stringify(f.view.toJSON()),/UPDATED PARTICIPATION RULES/);
 assert.equal(f.view.root.findAll(node=>node.props.role==='alert').length,0,'a cancelled GET became a visible save failure');
 await act(async()=>f.view.unmount());
});
for(const ru of [true,false])test(`operations distinguishes unavailable awards from empty results RU=${ru}`,async t=>{
 let requests=0;
 const f=await mount(ru,async()=>++requests===1?Response.json({error:'Service unavailable'},{status:503}):Response.json(data));
 t.after(()=>act(async()=>f.view.unmount()));
 await act(async()=>f.refresh());
 const empty=ru?'Награды ещё не выдавались.':'No awards issued yet.';
 assert.equal(f.view.root.findByProps({role:'alert'}).children.join(''),ru?'Не удалось загрузить условия и награды.':'Could not load rules and awards.');
 assert.ok(!JSON.stringify(f.view.toJSON()).includes(empty));
 await act(async()=>f.view.root.findAllByType('button').find(n=>n.children.join('')===(ru?'Повторить':'Retry')).props.onClick());
 assert.equal(requests,2);
 assert.equal(f.view.root.findAllByProps({role:'alert'}).length,0);
 assert.ok(JSON.stringify(f.view.toJSON()).includes(empty));
});

for(const action of ['issue_awards','revoke_awards','review_eligibility'])test(`operations blocks a repeat of ${action} until both reads recover`,async t=>{
 const issuing=action==='issue_awards',revoking=action==='revoke_awards',ru=issuing;
 const batch={id:'batch',status:'issued',created_at:'2027-01-01T00:00:00Z',revoke_reason:null};
 const original=revoking?{...data,batches:[batch]}:data;
 const updated=issuing?{...data,batches:[batch]}:revoking?{...data,batches:[{...batch,status:'revoked',revoke_reason:'QA reason'}]}:
  {...data,reviews:[{entry_id:'entry',approved:true,policy_version:uid,reason:'QA reason'}]};
 const posts=[];
 let reads=0,parentReads=0,release;
 const f=await mount(ru,async(_url,options)=>{
  if(options.method==='POST'){posts.push(JSON.parse(options.body));return Response.json(issuing?{batch_id:'batch'}:{saved:true});}
  reads++;
  if(reads===1)return Response.json(original);
  if(issuing&&reads===2)return Response.json({}, {status:503});
  if(reads===3)await new Promise(resolve=>{release=resolve;});
  return Response.json(updated);
 },async()=>{parentReads++;if(!issuing&&parentReads===1)throw Error('Competition service unavailable');},
 {entries:[{id:'entry',status:'pending'}],status:revoking||issuing?'finished':'open',locked:issuing||revoking});
 t.after(async()=>act(async()=>f.view.unmount()));
 await act(async()=>f.refresh());
 const button=label=>f.view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const label=issuing?'Выдать награды по результатам':revoking?'Revoke awards and keep history':'Save review';
 const form=()=>button(label).parent;
 const reason=issuing?null:form().findByProps({name:'reason'});
 const submit=issuing?()=>f.save():()=>form().props.onSubmit({preventDefault(){},currentTarget:{reason:'QA reason',approved:'yes'}});
 await act(async()=>submit());
 assert.equal(button(label)?.props.disabled,true);
 const screen=()=>JSON.stringify(f.view.toJSON());
 assert.match(screen(),ru?/Сохранено, но данные турнира/:/Saved, but tournament data/);
 const retry=button(ru?'Повторить обновление':'Retry refresh').props.onClick;
 await act(async()=>{submit();retry();retry();});
 assert.equal(posts.length,1);
 assert.equal(reads,3);
 if(reason)assert.equal(form().findByProps({name:'reason'}),reason);
 await act(async()=>release());
 assert.equal(parentReads,issuing?1:2);
 assert.equal(posts[0].action,action);
 if(!issuing)assert.equal(posts[0].reason,'QA reason');
 if(issuing)assert.match(screen(),/Выданы/);
 else if(revoking)assert.match(screen(),/Revoked.*QA reason/);
 else assert.match(screen(),/Criteria checked/);
 assert.equal(button(ru?'Повторить обновление':'Retry refresh'),undefined);
});

test('uncertain operations save keeps the action locked and expires on the parent catalog 401',async t=>{
 let reads=0,posts=0,parentReads=0;
 const f=await mount(false,async(_url,options)=>{
  if(options.method==='POST'){posts++;return Response.json({}, {status:503});}
  reads++;
  return Response.json(data);
 },async()=>{parentReads++;throw Error('Sign in required');});
 t.after(async()=>act(async()=>f.view.unmount()));
 await act(async()=>f.refresh());
 await act(async()=>f.save());
 const screen=()=>JSON.stringify(f.view.toJSON());
 assert.match(screen(),/Saving could not be confirmed/);
 assert.doesNotMatch(screen(),/Saved\./);
 const retry=f.view.root.findByProps({children:'Retry refresh'}).props.onClick;
 await act(async()=>{f.save();retry();});
 assert.equal(posts,1);
 assert.equal(reads,2);
 assert.equal(parentReads,1);
 assert.match(screen(),/Sign in again/);
 assert.doesNotMatch(screen(),/CURRENT PARTICIPATION RULES|Issue result-based awards|Saving could not be confirmed/);
});

test('changing operations context removes old actions before a pending save finishes',async t=>{
 let finish,reads=0,posts=0;
 const f=await mount(false,async(_url,options)=>{
  if(options.method==='POST'){posts++;return new Promise(resolve=>{finish=resolve;});}
  reads++;
  return Response.json(data);
 },async()=>{assert.fail('The old context refreshed the catalog');});
 t.after(async()=>act(async()=>f.view.unmount()));
 await act(async()=>f.refresh());
 await act(async()=>f.save());
 await act(async()=>f.change({id:'another-tournament',owner:false}));
 const screen=()=>JSON.stringify(f.view.toJSON());
 assert.doesNotMatch(screen(),/Issue result-based awards|CURRENT PARTICIPATION RULES/);
 await act(async()=>finish(Response.json({saved:true})));
 assert.equal(posts,1);
 assert.equal(reads,1);
 assert.doesNotMatch(screen(),/Issue result-based awards|CURRENT PARTICIPATION RULES|Saved\./);
});
