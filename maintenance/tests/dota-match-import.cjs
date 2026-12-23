const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),ts=require('typescript'),fs=require('node:fs');
const {timingSafeEqual}=require('node:crypto');
const uuid=x=>'00000000-0000-4000-8000-'+String(x).padStart(12,'0');
const tournament=uuid(1),a=uuid(2),b=uuid(3),captain=uuid(4);
const parseDotaMatchId=x=>/^[1-9][0-9]{0,18}$/.test(String(x))?String(x):null;
function load(path, imports, other={}){
 const scope={exports:{},Date,Buffer,URL,Response,Error,process,...other,require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,scope);
 return scope.exports;
}
function make({status='finished',result={kind:'played',a:1,b:0},user,game='dota2',size=5,assignmentRole}={}){
 const stats={id:'12345',winner:'a',players:[{hero:1,items:[2]}],labels:['Public nickname']};
 const rows={
  hub_tournaments:[{id:tournament,game,roster_size:size,organizer_id:uuid(20)}],
  hub_engines:[{tournament_id:tournament,state:{config:{bestOf:1},matches:[{id:'U1.0',a,b,status,result}]}}],
  hub_dota_maps:[{tournament_id:tournament,match_id:'U1.0',entry_a:a,entry_b:b,a:[{id:'private'}],map_no:1,dota_id:'12345',status:'verified',stats,mvp_index:null}],
  hub_entry_players:[{entry_id:a,user_id:captain}],
  hub_entries:[{tournament_id:tournament,id:a,status:'approved',team_id:uuid(7)}],
  hub_teams:[{id:uuid(7),captain_id:captain}],
  hub_referees:assignmentRole==='referee'?[{tournament_id:tournament,user_id:user}]:[],
 };
 if(assignmentRole){
  stats.players=Array.from({length:10},()=>({hero:1,items:[2]}));
  stats.labels=Array.from({length:10},(_,i)=>'Map player '+(i+1));
  rows.hub_dota_maps.push({...rows.hub_dota_maps[0],match_id:'U1.1',dota_id:'12346'});
 }
 const db={rpc:async(name,args)=>({data:assignmentRole==='organizer'&&name==='hub_can_admin_tournament_as'&&args.actor===user&&args.tid===tournament,error:null}),from(name){let data=rows[name]??[],changes;
  const chain={select(){return chain;},eq(k,v){data=data.filter(x=>x[k]===v);return chain;},
   neq(k,v){data=data.filter(x=>x[k]!==v);return chain;},in(k,vs){data=data.filter(x=>vs.includes(x[k]));return chain;},
   order(){return chain;},maybeSingle(){return {data:data.at(0)??null};},
   then(resolve){if(changes)data.forEach(row=>Object.assign(row,changes));return Promise.resolve({data}).then(resolve);},
   insert(){assert.fail('must not insert into this fixture');},
   update(values){assert.ok(assignmentRole&&name==='hub_dota_maps','only MVP fixtures allow updates');changes=values;return chain;}
  };return chain;}};
 const validator={parseDotaMatchId};
 const series=load('lib/tournament/dota-series.ts',{'./dota-import':validator});
 const route=load('app/api/dota-match-import/route.ts',{
  'node:crypto':{timingSafeEqual},'next/server':{NextResponse:Response},
  '@/lib/supabase/admin':{createAdminClient:()=>db},
  '@/lib/supabase/server':{createClient:async()=>({auth:{getUser:async()=>({data:{user:user?{id:user}:null}})}})},
  '@/lib/request-body':{declaredBodyTooLarge:()=>false,readBoundedJson:async req=>({value:await req.json()})},
  '@/lib/tournament/dota-import':validator,'@/lib/tournament/dota-series':series,
  '@/lib/tournament/opendota-catalog.server':{dotaCatalog:async()=>({heroes:{1:'Anti-Mage'},items:{2:'blades'}})},
  '@/lib/tournament/opendota.server':{fetchOpenDotaMatch:()=>assert.fail('unexpected provider call')},
 });
 const url=new URL('https://example.com/api/dota-match-import?tournament='+tournament+'&match=U1.0&manage=1');
 const publicUrl=new URL(url);
 publicUrl.searchParams.delete('manage');
 return {route,maps:rows.hub_dota_maps,get:(manage=true)=>route.GET({nextUrl:manage?url:publicUrl}),post:payload=>route.POST({nextUrl:url,headers:new Headers({origin:url.origin}),json:async()=>({tournament,match:'U1.0',id:'12345',...payload})})};
}
test('public card requires a finished series matching the engine score and excludes claims and identity',async()=>{
 for(const fixture of [{status:'ready'},{result:{kind:'played',a:0,b:1}},{size:1},{game:'cs2'}]){
  assert.deepEqual((await (await make(fixture).get()).json()).maps,[]);
 }
 const data=await (await make().get()).json();assert.equal(data.maps.length,1);
 assert.equal(data.maps[0].players[0].heroName,'Anti-Mage');
 assert.ok(!JSON.stringify(data).includes('private'));
 assert.ok(!('claims' in data)); assert.ok(!('a' in data.maps[0]));
});
test('unrelated players cannot import; captains cannot assign MVP or approve substitutions',async()=>{
 assert.equal((await make({user:uuid(99),status:'ready'}).post({action:'retry'})).status,403);
 assert.equal((await make({user:captain}).post({action:'mvp',player:0})).status,403);
 const row=await (await make({user:captain,status:'ready'}).get()).json();
 assert.equal(row.captainEntry,a); assert.equal(row.judge,false);
 assert.equal((await make({user:captain,status:'ready'}).post({action:'claim',id:'12346',map:2,replacements:[{team:'a',outgoing:'1',incoming:'2',reason:'invalid actor'}]})).status,403);
});

test('MVP is optional and only assigned by officials to a player on the selected confirmed map',async()=>{
 const user=uuid(21);
 for(const assignmentRole of ['referee','organizer']){
  const {get,post,maps}=make({user,assignmentRole});
  const before=await (await get(false)).json();
  assert.equal(before.maps.length,1);
  assert.equal(before.maps[0].mvp,null);
  const managed=await (await get()).json();
  assert.equal(managed.claims[0].players.length,10);
  assert.equal((await post({action:'mvp',id:'12346',player:0})).status,403);
  assert.equal((await post({action:'mvp',player:10})).status,400);
  assert.equal(maps[0].mvp_index,null);
  assert.equal(maps[1].mvp_index,null);
  const stats=maps[0].stats;
  Object.assign(maps[0],{status:'review',stats:null});
  assert.equal((await post({action:'mvp',player:0})).status,403);
  Object.assign(maps[0],{status:'verified',stats});
  assert.equal((await post({action:'mvp',player:0})).status,200);
  assert.equal(maps[0].mvp_actor,user);
  assert.equal(maps[1].mvp_index,null);
  const after=await (await get(false)).json();
  assert.equal(after.maps[0].id,'12345');
  assert.equal(after.maps[0].mvp,0);
 }
 const outsider=make({user:uuid(99)});
 assert.equal((await outsider.post({action:'mvp',player:0})).status,403);
 assert.equal(outsider.maps[0].mvp_index,null);
});

test('map statistics can be reloaded after a failed read without posting a result', async t => {
 const React=require('react'), Renderer=require('react-test-renderer');
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const requests=[];
 let initialLoad;
 const loaded=new Promise(resolve=>{initialLoad=resolve;});
 const Component=load('components/hub/DotaImportedMatch.tsx',{},{
  URLSearchParams,AbortController,setTimeout,clearTimeout,
  fetch:async (url,options)=>{
   requests.push({url,method:options.method??'GET'});
   if(requests.length===1){initialLoad();return Response.json({}, {status:503});}
   return Response.json({maps:[]});
  },
 }).default;
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{
  tournament, match:'U1.0', ru:false, teamA:'A', teamB:'B',
 }));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 await Renderer.act(async()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}));
 await Renderer.act(async()=>loaded);
 const button=view.root.findByType('button');
 assert.equal(button.children.join(''),'Retry loading');
 await Renderer.act(async()=>button.props.onClick());
 assert.match(JSON.stringify(view.toJSON()),/No confirmed map statistics yet/);
 assert.deepEqual(requests.map(request=>request.method),['GET','GET']);
 assert.equal(requests[0].url,requests[1].url);
});

test('map inventory distinguishes empty, unknown and partial slots while keeping zero KDA',async t=>{
 const React=require('react'), Renderer=require('react-test-renderer');
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const players=Array.from({length:10},(_,i)=>({side:i<5?'radiant':'dire',kills:0,deaths:null,assists:1,
  items:i===0?Array(6).fill(0):i===5?[1,null,0,0,0,0]:Array(6).fill(null),itemNames:['Blink Dagger']}));
 const Component=load('components/hub/DotaImportedMatch.tsx',{},{
  URLSearchParams,AbortController,setTimeout:fn=>queueMicrotask(fn),clearTimeout,
  fetch:async()=>Response.json({closed:true,maps:[{players,id:'123',number:1,labels:[],mvp:null,duration:900}]})
 }).default;
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{tournament,match:'U1.0',ru:false,teamA:'A',teamB:'B'}))});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 await Renderer.act(async()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}));
 const rows=view.root.findByType('tbody').findAllByType('tr').map(r=>r.findAllByType('td').map(c=>c.children.join('')));
 assert.equal(rows[0][3],'0/—/1');
 assert.equal(rows[0][4],'No items');
 assert.equal(rows[1][4],'No data');
 assert.equal(rows[5][4],'Blink Dagger · incomplete data');
});

test('Dota waiting maps retry only with permission and recover after a transient POST failure',async t=>{
 const React=require('react'), Renderer=require('react-test-renderer');
 global.IS_REACT_ACT_ENVIRONMENT=true;
 let now=1_800_000_000_000, sequence=0;
 const timers=new Map();
 const requests=[];
 const pending=(next)=>({maps:[],captain:true,claims:[{id:'123',number:1,status:'waiting',next}]});
 let response=pending(new Date(now).toISOString()), failPost=false, failRead=false;
 const Component=load('components/hub/DotaImportedMatch.tsx',{},{
  URLSearchParams,AbortController,Date:{now:()=>now,parse:Date.parse},
  setTimeout:(fn,delay=0)=>{timers.set(++sequence,{fn,delay});return sequence;},
  clearTimeout:id=>timers.delete(id),
  fetch:async(url,options)=>{
   requests.push({url,method:options.method??'GET',signal:options.signal});
   if(!options.method&&failRead){failRead=false;return Response.json({}, {status:503});}
   if(options.method==='POST'&&failPost){failPost=false;throw Error('Network failed');}
   return Response.json(response);
  },
 }).default;
 const props={tournament,match:'U1.0',ru:false,teamA:'A',teamB:'B'};
 let view;
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 const toggle=async open=>Renderer.act(async()=>view.root.findByType('details').props.onToggle({currentTarget:{open}}));
 const tick=async delay=>{
  const task=[...timers].find(([,timer])=>timer.delay===delay);
  assert.ok(task,'Expected timer at '+delay);
  timers.delete(task[0]);
  now+=delay;
  await Renderer.act(async()=>task[1].fn());
 };
 const text=()=>JSON.stringify(view.toJSON());
 response={...response,captain:false};
 await toggle(true);
 await tick(0);
 assert.equal(timers.size,0);
 assert.deepEqual(requests.map(r=>r.method),['GET']);
 await toggle(false);

 response=pending('invalid');
 await toggle(true);
 await tick(0);
 assert.equal(timers.size,0);
 assert.match(text(),/next check time is unavailable/);
 response=pending(new Date(now+3_000_000_000).toISOString());
 await Renderer.act(async()=>view.root.findByProps({children:'Check statistics'}).props.onClick());
 assert.equal(requests.filter(r=>r.method==='POST').length,1);
 assert.deepEqual([...timers.values()].map(timer=>timer.delay),[2_147_483_647]);
 await tick(2_147_483_647);
 assert.equal(requests.filter(r=>r.method==='POST').length,1);
 assert.equal(timers.size,1);

 response=pending(new Date(now).toISOString());
 await Renderer.act(async()=>view.update(React.createElement(Component,{...props,match:'U1.1'})));
 assert.equal(timers.size,1);
 assert.ok(requests.at(-1).signal.aborted);
 await tick(0);
 assert.equal(requests.at(-1).method,'GET');
 assert.match(requests.at(-1).url,/match=U1.1/);
 failPost=true;
 await tick(3000);
 assert.match(text(),/Could not complete the action/);
 assert.equal(timers.size,1);
 response={maps:[],captain:true};
 failRead=true;
 await tick(30_000);
 assert.match(text(),/Could not load map statistics/);
 await tick(30_000);
 assert.equal(requests.at(-1).method,'GET');
 assert.doesNotMatch(text(),/Could not load map statistics/);
 assert.equal(requests.filter(r=>r.method==='POST').length,3);
 assert.doesNotMatch(text(),/Could not complete the action/);
 assert.equal(timers.size,0);

 response=pending(new Date(now).toISOString());
 await toggle(false);
 await toggle(true);
 await tick(0);
 assert.equal(timers.size,1);
 await toggle(false);
 assert.equal(timers.size,0);
 assert.ok(requests.at(-1).signal.aborted);
});

test('Dota economy details keep zero and show unknown values for new and legacy maps',async t=>{
 const React=require('react'), Renderer=require('react-test-renderer');
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const player={side:'radiant',kills:0,deaths:0,assists:1,items:[]};
 const maps=[{id:'100',players:[{...player,metrics:{gpm:0,xpm:null,netWorth:7512,heroDamage:null,towerDamage:0}}]},
  {id:'101',players:[player]}].map((map,i)=>({...map,number:i+1,labels:['QA'],mvp:null,duration:900}));
 const Component=load('components/hub/DotaImportedMatch.tsx',{},{
  URLSearchParams,AbortController,setTimeout:fn=>queueMicrotask(fn),clearTimeout,
  fetch:async()=>Response.json({closed:true,maps}),
 }).default;
 let view;
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const props={tournament,match:'U1.0',ru:true,teamA:'A',teamB:'B'};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 await Renderer.act(async()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}));
 const values=view.root.findAllByType('dd').map(el=>el.children.join(''));
 assert.deepEqual(values,['0','—','7512','—','0','—','—','—','—','—']);
 assert.match(JSON.stringify(view.toJSON()),/Экономика и урон/);
 await Renderer.act(async()=>view.update(React.createElement(Component,{...props,ru:false})));
 assert.match(JSON.stringify(view.toJSON()),/Economy and damage/);
 assert.equal(view.root.findAllByType('th').length,10,'the existing match tables retain five columns each');
});

test('map cards show positive Rampage counts in RU and EN only on the matching map',async t=>{
 const React = require('react'), Renderer = require('react-test-renderer');
 global.IS_REACT_ACT_ENVIRONMENT = true;
 const player = {side:'radiant',kills:5,deaths:0,assists:1,items:[]};
 const maps = [
  {id:'100',labels:['QA Two','QA Zero','QA Invalid','QA Missing'],players:[
   {...player,metrics:{rampages:2}}, {...player,metrics:{rampages:0}},
   {...player,metrics:{rampages:'3'}}, {...player,metrics:{}},
  ]},
  {id:'101',labels:['QA Legacy'],players:[player]},
 ].map((map,index)=>({...map,number:index+1,mvp:null,duration:900,winner:'a',radiant:'a'}));
 const Component = load('components/hub/DotaImportedMatch.tsx',{},{
  URLSearchParams,AbortController,setTimeout:fn=>queueMicrotask(fn),clearTimeout,
  fetch:async()=>Response.json({closed:true,maps}),
 }).default;
 let view;
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const props = {tournament,match:'U1.0',ru:true,teamA:'A',teamB:'B'};
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,props));});
 await Renderer.act(async()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}));

 function check(title) {
  const [modern,legacy] = view.root.findAllByType('section');
  assert.equal(modern.findByType('h5').children.join(''),title);
  assert.deepEqual(modern.findAllByType('li').filter(node=>node.children.includes(' · ×')).map(node=>node.children.join('')),['QA Two · ×2']);
  assert.equal(legacy.findAllByType('h5').length,0);
 }
 check('Rampage за карту');
 await Renderer.act(async()=>view.update(React.createElement(Component,{...props,ru:false})));
 check('Rampages on this map');
});
