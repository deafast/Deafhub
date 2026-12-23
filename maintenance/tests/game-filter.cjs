const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const vm=require('node:vm');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function load(file,imports={},search='',globals={}) {
 const source=readFileSync(resolve(__dirname,'../..',file),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const scope={exports:{},Error,AbortController,URLSearchParams,...globals,window:{location:{search}},fetch:(...args)=>global.fetch(...args),require:name=>name==="@/lib/steam/onboarding.server"?{previewParticipationBlock:async()=>null}:name==="@/components/auth/SteamParticipationNotice"?{default:()=>null}:name==="@/lib/steam/onboarding-path"?require("../test-support/steam-onboarding-path.cjs"):name==='./MatchResultRow'?require('../test-support/match-result-row.cjs'):imports[name]||(name.endsWith('.css')?{default:new Proxy({},{get:(_,key)=>key})}:require(name))};
 vm.runInNewContext(compiled,scope);return scope.exports;
}
const filters=load('lib/tournament-filters.ts');
const GameFilter=load('components/hub/GameFilter.tsx',{'@/lib/tournament-filters':filters}).default;
for(const ru of [true,false])test(`game controls are accessible, all games supported, locale ${ru?'RU':'EN'}`,()=>{
 const html=renderToStaticMarkup(React.createElement(GameFilter,{value:'fc',onChange:()=>{},ru}));
 assert.match(html,/role="group"/);assert.match(html,ru?/Фильтр по игре/:/Filter by game/);
 assert.equal((html.match(/type="button"/g)||[]).length,4);
 assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
 assert.match(html,/aria-pressed="true"[^>]*>.*EA Sports FC/);
 for(const name of ['Dota 2','CS2','EA Sports FC'])assert.ok(html.includes(name));
 assert.match(html,/focus-visible:outline/);assert.match(html,/flex-wrap/);assert.match(html,/min-h-11/);
});
const Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const none={default:()=>null};
function panel(ru,engine=none,teams=none,search='',globals={},fc=none){return load('components/hub/HubPanel.tsx',{
 'next/link':{default:props=>React.createElement('a',props)},'./DotaDuelBanner':none,'./ProfileHonors':none,'./TournamentOverview':none,'./TournamentEngine':engine,'./TeamsDirectory':teams,'./FcRegistrationForm':fc,'./SeasonRankingStatus':none,'./DotaCupDrafts':none,'./Cs2TournamentDrafts':{default:({game='cs2'})=>React.createElement(game+'-drafts')},'./OrganizerAttention':none,
 './MatchNotices':load('components/hub/MatchNotices.tsx',{'next/link':{default:props=>React.createElement('a',props)}}),'./DotaCupTile':none,'./LiveMatches':load('components/hub/LiveMatches.tsx',{'next/link':{default:props=>React.createElement('a',props)}}),
 './TournamentOperations':{default:props=>React.createElement('button',{onClick:()=>void props.onSaved().catch(()=>{})},'QA refresh'),ProfileAwards:()=>null},
 './GameFilter':{default:GameFilter,useGameFilter:()=>React.useState('all')},'@/lib/tournament-filters':filters,
 '@/lib/tournament/fc-levels':{fcLevelLabel:value=>value},'@/lib/hub-history':load('lib/hub-history.ts'),
 '@/store/useLanguageStore':{useLanguageStore:selector=>selector({language:(typeof ru==='function'?ru():ru)?'ru':'en'})},
 },search,globals).default;}
function hubFixture(){return {userId:'me',organizer:true,engineIds:[],engines:[],matches:[],stats:{matches:0,wins:0,draws:0},steamId:null,invites:[],ownEntryIds:['entry'],
 teams:[{id:'team',name:'PRIVATE REGISTERED TEAM',game:'cs2',captain_id:'me'}],members:[{team_id:'team',user_id:'me',nickname:'PRIVATE PLAYER'}],
 entries:[{id:'entry',team_id:'team',tournament_id:'event',status:'pending'}],
 tournaments:[{id:'event',game:'cs2',title:'PRIVATE TOURNAMENT',organizer_id:'me',starts_at:'2027-01-01T12:00:00Z',status:'open',rules:'Published tournament regulation',rules_version:'rules',roster_size:5}]};}
for(const ru of [true,false])test(`LFP session expiry clears the parent catalog and rejects late refresh RU=${ru}`,async t=>{
 const original=global.fetch;let finish,calls=0,signal;global.fetch=(_url,options)=>{calls++;if(calls===1)return Promise.resolve(Response.json(hubFixture()));signal=options.signal;return new Promise(resolve=>{finish=resolve;});};t.after(()=>{global.fetch=original;});
 const Teams={default:props=>React.createElement('team-test',props,'PRIVATE INVITE')};const Component=panel(ru,none,Teams);let view,pending;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'teams'}));});t.after(async()=>Renderer.act(async()=>view.unmount()));
 const child=view.root.findByType('team-test');await Renderer.act(async()=>{pending=child.props.onJoined().catch(()=>{});});await Renderer.act(async()=>child.props.onExpired());
 assert.equal(signal.aborted,true);assert.equal(view.root.findAllByType('team-test').length,0);assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE INVITE|PRIVATE REGISTERED TEAM/);
 await Renderer.act(async()=>{finish(Response.json(hubFixture()));await pending;});assert.equal(view.root.findAllByType('team-test').length,0);assert.match(JSON.stringify(view.toJSON()),ru?/Войдите/:/Sign in/);
});
for(const ru of [true,false])for(const [file,labels] of [
 ['app/tournaments/TournamentHub.tsx',['Турниры','Tournaments']],
 ['app/team/page.tsx',['Центр команд','Team center']],
 ['app/live/page.tsx',['Матчи и результаты','Matches and results']],
])test(`catalog page has one primary heading through loading, auth, failure and success ${file} RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});
 const Component=load(file,{'@/components/hub/HubPanel':{default:panel(ru)}}).default;
 for(const state of ['loading','auth','failure','success']){
  global.fetch=()=>state==='loading'?new Promise(()=>{}):Promise.resolve(state==='success'?Response.json({...hubFixture(),organizer:false}):Response.json({error:'Unavailable'},{status:state==='auth'?401:503}));
  let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component));});
  try{
   const headings=view.root.findAllByType('h1');assert.equal(headings.length,1,state+' lacks one primary page heading');
   assert.equal(headings[0].children.join(''),labels[ru?0:1]);
  }finally{await Renderer.act(async()=>view.unmount());}
 }
});
for(const ru of [true,false])test(`embedded profile panel retains its secondary heading RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});global.fetch=async()=>Response.json(hubFixture());
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'stats',own:true}));});
 assert.equal(view.root.findAllByType('h1').length,0);
 assert.ok(view.root.findAllByType('h2').some(n=>n.children.join('')===(ru?'Моя статистика DeafHub':'My DeafHub statistics')));
 await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])test(`catalog tournament date states UTC independent of device timezone RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});global.fetch=async()=>Response.json(hubFixture());
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 const date=view.root.findAll(n=>n.props['data-event-date']!==undefined).map(n=>n.children.join('')).find(text=>text.includes('2027'));
 assert.match(date,/12:00:00 UTC/,'tournament start must name its UTC timezone and preserve the saved instant');
 await Renderer.act(async()=>view.unmount());
});
for(const initialRu of [true,false])test(`catalog saved notice follows a language change without another save RU=${initialRu}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let requests=0,ru=initialRu;
 global.fetch=async(_url,options={})=>{requests++;return Response.json(options.method==='POST'?{saved:true}:hubFixture());};
 const Component=panel(()=>ru);let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments'}));});
 await Renderer.act(async()=>view.root.findAllByType('button').find(n=>n.children.join('')===(ru?'Допустить':'Approve')).props.onClick());
 const before=requests;ru=!ru;await Renderer.act(async()=>view.update(React.createElement(Component,{section:'tournaments'})));
 const statuses=view.root.findAll(n=>n.props.role==='status').map(n=>n.children.join(''));
 assert.ok(statuses.includes(ru?'Сохранено.':'Saved.'),'saved feedback retained the previous language');
 assert.equal(requests,before,'changing language must not repeat the save or catalog request');await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])for(const path of ['refresh','mutation'])test(`tournament catalog clears private data and actions after ${path} 401 RU=${ru}`,async t=>{
 const before=global.fetch;t.after(()=>{global.fetch=before;});let expired=false;
 global.fetch=async()=>expired?Response.json({error:'Sign in required'},{status:401}):Response.json(hubFixture());
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 assert.match(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT/);assert.ok(view.root.findAllByType('form').length);
 expired=true;const label=path==='refresh'?'QA refresh':ru?'Допустить':'Approve';
 await Renderer.act(async()=>{view.root.findAllByType('button').find(b=>b.children.join('')===label).props.onClick();await new Promise(resolve=>setImmediate(resolve));});
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT|PRIVATE REGISTERED TEAM|PRIVATE PLAYER/);
 assert.equal(view.root.findAllByType('form').length,0);assert.match(JSON.stringify(view.toJSON()),ru?/Войдите, чтобы видеть/:/Sign in to view/);
 await Renderer.act(async()=>view.unmount());
});

const caption=node=>node.children.join('');
for(const ru of [true,false])test(`rapid duplicate catalog actions send one mutation and allow retry after failure RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let posts=0,finish;
 global.fetch=async(url,init={})=>init.method==='POST'?(++posts===1?new Promise(resolve=>{finish=resolve;}):Response.json({saved:true})):Response.json(hubFixture());
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 const approve=()=>view.root.findAllByType('button').find(b=>caption(b)===(ru?'Допустить':'Approve'));
 await Renderer.act(async()=>{const click=approve().props.onClick;click();click();});
 assert.equal(posts,1,'duplicate action was sent before React disabled the button');
 await Renderer.act(async()=>{finish(Response.json({error:'Entry is already in a match'},{status:400}));await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(approve().props.disabled,false);
 await Renderer.act(async()=>{approve().props.onClick();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(posts,2);assert.equal(view.root.findAll(n=>n.props.role==='alert').length,0);assert.match(JSON.stringify(view.toJSON()),ru?/Сохранено\./:/Saved\./);
 await Renderer.act(async()=>view.unmount());
});
for(const game of ['cs2','fc'])test(`catalog blocks a second ${game} action while refreshing a saved catalog`,async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const ru=game==='cs2',base=hubFixture(),posts=[];
 base.tournaments[0].game=game;
 if(!ru){base.organizer=false;base.entries=[];}
 const after=structuredClone(base);
 if(ru)after.entries[0].status='approved';
 else after.entries.push({id:'new-entry',tournament_id:'event',player_id:'me',status:'pending',skill_level:'intermediate'});
 let gets=0,release,view;
 global.fetch=async (_url,init={})=>{
  if(init.method==='POST'){posts.push(JSON.parse(init.body));return Response.json({saved:true});}
  gets++;
  if(gets===1)return Response.json(base);
  if(gets===2)return Response.json({}, {status:503});
  return new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve(Response.json(after));};});
 };
 const fc=load('components/hub/FcRegistrationForm.tsx',{'@/lib/tournament/fc-levels':{fcLevelLabel:value=>value}});
 const FormData=class{constructor(values){this.values=values;}entries(){return Object.entries(this.values);}[Symbol.iterator](){return this.entries()[Symbol.iterator]();}};
 const Component=panel(ru,none,none,'',{FormData},fc);
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments'}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>caption(node)===label);
 const label=ru?'Допустить':'Submit entry';
 const fields={action:'register_fc',tournament_id:'event',rules_version:'rules',skill_level:'intermediate',accepted:'on'};
 const form=()=>view.root.findAllByType('form').find(node=>node.findAllByProps({name:'skill_level'}).length);
 const submit=ru?button(label).props.onClick:()=>form().props.onSubmit({preventDefault(){},currentTarget:fields});
 const level=ru?null:form().findByProps({name:'skill_level'});
 await Renderer.act(async()=>submit());
 assert.equal(button(label).props.disabled,true);
 const screen=()=>JSON.stringify(view.toJSON());
 assert.match(screen(),ru?/Действие сохранено, но каталог/:/Action saved, but the catalog/);
 const retry=button(ru?'Повторить обновление':'Retry refresh').props.onClick;
 await Renderer.act(async()=>{submit();retry();retry();});
 assert.equal(posts.length,1);
 assert.equal(gets,3);
 assert.equal(button(label).props.disabled,true);
 if(!ru)assert.equal(form().findByProps({name:'skill_level'}),level);
 await Renderer.act(async()=>release());
 assert.deepEqual(posts[0],ru?{action:'review_entry',entry_id:'entry',status:'approved'}:{...fields,accepted:true});
 assert.equal(button(label),undefined);
 assert.match(screen(),ru?/Допущено к участию/:/You have already entered on your own/);
});
function renamedFixture(title){const data=hubFixture();data.tournaments[0].title=title;return data;}
for(const ru of [true,false])for(const late of ['success','401','503','delayed JSON'])test(`catalog keeps the latest refresh after obsolete ${late} RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});const pending=[];let calls=0,finishBody;
 global.fetch=async()=>++calls===1?Response.json(hubFixture()):new Promise(resolve=>pending.push(resolve));
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 const refresh=()=>view.root.findAllByType('button').find(b=>caption(b)==='QA refresh').props.onClick();
 await Renderer.act(async()=>{refresh();});
 if(late==='delayed JSON')await Renderer.act(async()=>{pending[0]({ok:true,status:200,json:()=>new Promise(resolve=>{finishBody=resolve;})});});
 await Renderer.act(async()=>{refresh();});
 await Renderer.act(async()=>{pending[1](Response.json(renamedFixture('LATEST VERIFIED SNAPSHOT')));});
 await Renderer.act(async()=>{
  if(late==='delayed JSON')finishBody(renamedFixture('OBSOLETE SNAPSHOT'));
  else pending[0](late==='success'?Response.json(renamedFixture('OBSOLETE SNAPSHOT')):Response.json({error:'old error'},{status:Number(late)}));
 });
 const html=JSON.stringify(view.toJSON());assert.match(html,/LATEST VERIFIED SNAPSHOT/);assert.doesNotMatch(html,/OBSOLETE SNAPSHOT|Competition service unavailable/);
 assert.ok(view.root.findAllByType('form').length>0);await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])test(`latest GET 401 cannot be undone by an earlier successful response RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});const pending=[];let calls=0;
 global.fetch=async()=>++calls===1?Response.json(hubFixture()):new Promise(resolve=>pending.push(resolve));
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 const refresh=()=>view.root.findAllByType('button').find(b=>caption(b)==='QA refresh').props.onClick();
 await Renderer.act(async()=>{refresh();refresh();});
 await Renderer.act(async()=>{pending[1](Response.json({error:'Sign in required'},{status:401}));});
 await Renderer.act(async()=>{pending[0](Response.json(hubFixture()));});
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT|PRIVATE PLAYER/);
 assert.equal(view.root.findAllByType('form').length,0);assert.equal(view.root.findAllByType('a').filter(a=>a.props.href==='/sign-in').length,1);
 await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])for(const json of [true,false])test(`POST 401 clears catalog before parsing and invalidates older GET RU=${ru} JSON=${json}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let calls=0,finishGet;
 global.fetch=async(url,init={})=>init.method==='POST'?(json?Response.json({error:'Sign in required'},{status:401}):new Response('Session expired',{status:401})):++calls===1?Response.json(hubFixture()):new Promise(resolve=>{finishGet=resolve;});
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 await Renderer.act(async()=>{view.root.findAllByType('button').find(b=>caption(b)==='QA refresh').props.onClick();});
 await Renderer.act(async()=>{view.root.findAllByType('button').find(b=>caption(b)===(ru?'Допустить':'Approve')).props.onClick();});
 assert.equal(view.root.findAllByType('form').length,0);
 await Renderer.act(async()=>{finishGet(Response.json(hubFixture()));});
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT|PRIVATE PLAYER/);assert.equal(view.root.findAllByType('form').length,0);
 await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])test(`realtime catalog callback reports a refresh failure and recovers on retry RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let failed=false,onSaved;
 global.fetch=async()=>failed?Response.json({error:'Unavailable'},{status:503}):Response.json(renamedFixture('CURRENT CATALOG'));
 const engine={default:props=>{onSaved=props.onSaved;return null;}};let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru,engine),{section:'tournaments'}));});
 failed=true;await Renderer.act(async()=>{await assert.rejects(onSaved,/Competition service unavailable/);});
 failed=false;await Renderer.act(async()=>{await onSaved();});
 assert.match(JSON.stringify(view.toJSON()),/CURRENT CATALOG/);assert.doesNotMatch(JSON.stringify(view.toJSON()),/Competition service unavailable/);
 await Renderer.act(async()=>view.unmount());
});
for(const ru of [true,false])for(const phase of ['response','json'])test(`closed catalog does not reload after a late action ${phase} RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let gets=0,finish;
 global.fetch=async(url,init={})=>{
  if(init.method!=='POST'){gets++;return Response.json(hubFixture());}
  return phase==='response'?new Promise(resolve=>{finish=()=>resolve(Response.json({saved:true}));}):{ok:true,status:200,json:()=>new Promise(resolve=>{finish=()=>resolve({saved:true});})};
 };
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 await Renderer.act(async()=>{view.root.findAllByType('button').find(b=>caption(b)===(ru?'Допустить':'Approve')).props.onClick();});
 await Renderer.act(async()=>view.unmount());
 await Renderer.act(async()=>{finish();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(gets,1,'action completed on a closed page but reloaded the private catalog');
});
for(const ru of [true,false])test(`catalog cancels an in-flight action refresh on unmount RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let gets=0,finish,signal;
 global.fetch=async(url,init={})=>{
  if(init.method==='POST')return Response.json({saved:true});
  if(++gets===1)return Response.json(hubFixture());
  signal=init.signal;return new Promise(resolve=>{finish=resolve;});
 };
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 await Renderer.act(async()=>{view.root.findAllByType('button').find(b=>caption(b)===(ru?'Допустить':'Approve')).props.onClick();});
 await Renderer.act(async()=>view.unmount());
 assert.equal(signal?.aborted,true,'action refresh remained active after the catalog closed');
 await Renderer.act(async()=>{finish(Response.json(hubFixture()));await new Promise(resolve=>setImmediate(resolve));});
});
for(const ru of [true,false])for(const phase of ['response','json'])test(`catalog ignores an older saved ${phase} after current GET401 RU=${ru}`,async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});let gets=0,finishGet,finishPost;
 global.fetch=async(url,init={})=>{
  if(init.method==='POST')return phase==='response'?new Promise(resolve=>{finishPost=()=>resolve(Response.json({saved:true}));}):{ok:true,status:200,json:()=>new Promise(resolve=>{finishPost=()=>resolve({saved:true});})};
  if(++gets===2)return new Promise(resolve=>{finishGet=resolve;});
  return Response.json(hubFixture());
 };
 let view;await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(ru),{section:'tournaments'}));});
 await Renderer.act(async()=>view.root.findAllByType('button').find(b=>caption(b)==='QA refresh').props.onClick());
 await Renderer.act(async()=>view.root.findAllByType('button').find(b=>caption(b)===(ru?'Допустить':'Approve')).props.onClick());
 await Renderer.act(async()=>finishGet(new Response('Session expired',{status:401})));
 await Renderer.act(async()=>{finishPost();await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(gets,2,'old action reloaded the catalog after session expiry');
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT|PRIVATE PLAYER|Сохранено\.|Saved\./);
 assert.equal(view.root.findAllByType('form').length,0);
 await Renderer.act(async()=>view.unmount());
});
const DotaBanner=load('components/hub/DotaDuelBanner.tsx',{'next/image':{default:p=>React.createElement('img',p)}}).default;
for(const ru of [true,false])test(`Dota duel banner retains approved brand, season and Minsk date RU=${ru}`,()=>{
 const html=renderToStaticMarkup(React.createElement(DotaBanner,{title:'DEAFHUB TEST · Dota 2 1×1 · Сезон 1',startsAt:'2026-11-02T17:00:00Z',ru}));
 assert.match(html,/wordmark-tagline.png/);assert.match(html,ru?/1 сезон/:/Season 1/);assert.match(html,/20:00/);assert.match(html,/UTC\+3/);assert.match(html,/1×1/);assert.match(html,/TEST/);assert.match(html,ru?/без призовых/:/no prizes/);
});
for(const ru of [true,false])test(`banner game switch contains three games without all-games option RU=${ru}`,()=>{
 const html=renderToStaticMarkup(React.createElement(GameFilter,{value:'cs2',onChange:()=>{},ru,hideAll:true}));
 assert.equal((html.match(/type="button"/g)||[]).length,3);assert.doesNotMatch(html,/Все игры|All games/);assert.match(html,/aria-pressed="true"[^>]*>.*CS2/);
});

test('organizer rules index includes only visible tournaments with published rules',async t=>{
 const original=global.fetch;
 const data=hubFixture();
 data.organizerGames=['cs2'];
 data.tournaments.push({...data.tournaments[0],id:'blank',title:'QA blank',rules:' '});
 data.tournaments.push({...data.tournaments[0],id:'foreign',title:'QA foreign',organizer_id:'other'});
 global.fetch=async()=>Response.json(data);
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView:true}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const index=view.root.findByProps({id:'organizer-rules'});
 const titles=index.findAllByType('button').map(button=>button.children.join(''));
 assert.deepEqual(titles,['PRIVATE TOURNAMENT']);
});

test('organizer launch lists only managed tournaments and reports known launch blockers',async t=>{
 const original=global.fetch;
 const data=hubFixture();
 data.organizerGames=['cs2'];
 data.tournaments.push({...data.tournaments[0],id:'foreign',title:'QA foreign',organizer_id:'other'});
 data.matches=[{id:'m',tournament_id:'event',status:'scheduled',starts_at:'2027-01-01T10:00:00Z'}];
 global.fetch=async()=>Response.json(data);
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView:true}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const launch=view.root.findByProps({id:'organizer-launch'});
 const selector=launch.findByType('select');
 assert.deepEqual(selector.findAllByType('option').map(option=>option.props.value),['','event']);
 await Renderer.act(async()=>selector.props.onChange({target:{value:'event'}}));
 const messages=JSON.stringify(launch.findAllByType('p').map(node=>node.children));
 assert.match(messages,/Review the remaining entries before launch/);
 assert.match(messages,/2 to 64 approved entries/);
 assert.match(messages,/Manually scheduled matches block bracket launch/);
 assert.match(messages,/server verifies all requirements/);
});

test('organizer schedule distinguishes match time from the tournament start',async t=>{
 const original=global.fetch;
 const data=hubFixture();
 data.organizerGames=['cs2'];
 data.engineIds=['event'];
 data.tournaments.push({...data.tournaments[0],id:'foreign',title:'QA foreign',organizer_id:'other'});
 data.matches=[{id:'m',engine_match:'M1',tournament_id:'event',status:'scheduled',starts_at:'2027-01-01T10:00:00Z',scheduled_at:null}];
 global.fetch=async()=>Response.json(data);
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView:true}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const schedule=view.root.findByProps({id:'organizer-schedule'});
 const selector=schedule.findByType('select');
 assert.deepEqual(selector.findAllByType('option').map(option=>option.props.value),['','event']);
 await Renderer.act(async()=>selector.props.onChange({target:{value:'event'}}));
 const messages=JSON.stringify(schedule.findAllByType('p').map(node=>node.children));
 assert.match(messages,/No match times have been set/);
 assert.match(messages,/The bracket has been created/);
 assert.doesNotMatch(messages,/2027|Match times are scheduled/);
});

test('organizer entries menu lists only tournaments the current organizer manages',async t=>{
 const original=global.fetch;
 const data=hubFixture();
 data.organizerGames=['cs2'];
 data.tournaments.push({...data.tournaments[0],id:'foreign',organizer_id:'other'});
 data.tournaments.push({...data.tournaments[0],id:'wrong-game',game:'fc'});
 global.fetch=async()=>Response.json(data);
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 let view;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView:true}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const entries=view.root.findByProps({id:'organizer-entries'});
 const selector=entries.findByType('select');
 assert.deepEqual(selector.findAllByType('option').map(option=>option.props.value),['','event']);
 assert.equal(entries.findAllByType('button').length,0);
 await Renderer.act(async()=>selector.props.onChange({target:{value:'event'}}));
 assert.equal(entries.findByType('button').children.join(''),'Open entries');
});

test('the organizer cabinet shows CS2 drafts only to the owner or a CS2 organizer',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 for(const [organizerGames,siteOwner,organizerView,expected] of [
  [['cs2'],false,true,true],[['fc'],false,true,false],[[],true,true,true],
  [[],false,true,false],[['cs2'],false,false,false],
 ]){
  global.fetch=async()=>Response.json({...hubFixture(),siteOwner,organizerGames,organizer:siteOwner||organizerGames.length>0});
  let view;
  await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView}));});
  try{assert.equal(view.root.findAllByType('cs2-drafts').length,Number(expected));}
  finally{await Renderer.act(async()=>view.unmount());}
 }
});

test('EA FC drafts appear only in the organizer cabinet for the owner and FC organizers',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const Component=panel(false);
 for(const [organizerGames,siteOwner,organizerView,expected] of [
  [['fc'],false,true,true],[['cs2'],false,true,false],[[],true,true,true],
  [[],false,true,false],[['fc'],false,false,false],
 ]){
  global.fetch=async()=>Response.json({...hubFixture(),siteOwner,organizerGames,organizer:siteOwner||organizerGames.length>0});
  let view;
  await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView}));});
  try{
   assert.equal(view.root.findAllByType('fc-drafts').length,Number(expected));
   const selector=view.root.findAllByProps({name:'game'})[0];
   if(selector)assert.equal(selector.findAllByType('option').some(option=>option.props.value==='fc'),!organizerView);
  }finally{await Renderer.act(async()=>view.unmount());}
 }
});

test('organizer workspace sends the scoped read on a direct tournament link',async t=>{
 const original=global.fetch;
 const requests=[];
 global.fetch=async (url)=>{
  requests.push(url);
  return Response.json({error:'Organizer required'},{status:403});
 };
 const Component=panel(true,none,none,'?tournament=foreign-tournament');
 let view;
 t.after(async()=>{global.fetch=original;if(view)await Renderer.act(async()=>view.unmount());});
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{section:'tournaments',organizerView:true}));});
 const url=new URL(requests[0],'https://preview.example');
 assert.equal(url.pathname,'/api/hub');
 assert.equal(url.searchParams.get('view'),'organizer');
 assert.equal(url.searchParams.get('tournament'),'foreign-tournament');
 assert.equal(requests.length,1);
 assert.equal(view.root.findAllByProps({'data-tournament-card':''}).length,0);
});

for(const participant of [true,false])test(`Live refresh keeps lifecycle and data consistent, participant=${participant}`,async t=>{
 const original=global.fetch;
 const requests=[];
 let complete,listener,interval,view;
 const {fixtures,now,siteMatchNotices}=require('../test-support/site-match-notices.cjs');
 const document={
  visibilityState:'visible',
  addEventListener(name,fn){assert.equal(name,'visibilitychange');listener=fn;},
  removeEventListener(name,fn){assert.equal(fn,listener);listener=undefined;},
 };
 const globals={document,setInterval(fn,ms){assert.equal(ms,45_000);interval=fn;return 1;},clearInterval(){interval=undefined;}};
 const fixture=status=>{
  const data=hubFixture();
  data.matches=[{id:'m',entry_a:'entry',entry_b:'other',status,tournament_id:'event',starts_at:'2027-01-01T10:00:00Z',score_a:2,score_b:1}];
  if(status==='live')data.siteMatchNotices=siteMatchNotices(fixtures,now,participant?'player':'viewer');
  return Response.json(data);
 };
 global.fetch=async (url,options)=>{
  requests.push(options.signal);
  if(requests.length===1)return fixture('scheduled');
  return new Promise(resolve=>{complete=resolve;});
 };
 const Component=panel(participant,none,none,'',globals);
 const act=Renderer.act;
 t.after(async()=>{global.fetch=original;if(view)await act(async()=>view.unmount());});
 await act(async()=>{view=Renderer.create(React.createElement(Component,{section:'matches'}));});
 const rendered=()=>JSON.stringify(view.toJSON());
 assert.match(rendered(),participant?/Матч запланирован/:/Match scheduled/);
 document.visibilityState='hidden';
 await act(async()=>{listener();interval();});
 assert.equal(requests.length,1);
 document.visibilityState='visible';
 await act(async()=>{listener();interval();});
 assert.equal(requests.length,2);
 await act(async()=>complete(fixture('live')));
 assert.match(rendered(),participant?/Матч идёт/:/In progress/);
 assert.equal(rendered().includes('QA Vector'),participant);
 assert.equal(rendered().includes(participant?'Скоро ваш матч':'Your match starts soon'),participant);
 await act(async()=>interval());
 await act(async()=>complete(Response.json({}, {status:503})));
 assert.match(rendered(),participant?/Показаны последние загруженные данные/:/Showing the last loaded data/);
 assert.match(rendered(),participant?/Матч идёт/:/In progress/);
 const retry=view.root.findByProps({children:participant?'Повторить обновление':'Retry update'});
 await act(async()=>{retry.props.onClick();retry.props.onClick();interval();});
 assert.equal(requests.length,4);
 await act(async()=>complete(fixture('finished')));
 assert.match(rendered(),/2 : 1/);
 assert.doesNotMatch(rendered(),/Showing the last loaded data|Показаны последние загруженные данные|QA Vector/);
 await act(async()=>interval());
 assert.equal(requests.length,5);
 await act(async()=>view.unmount());
 view=null;
 assert.ok(requests.at(-1).aborted);
 assert.equal(listener,undefined);
 assert.equal(interval,undefined);
});

test('uncertain catalog save requires a fresh GET and clears private actions on 401',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 let reads=0,posts=0,view;
 global.fetch=async (_url,options)=>{
  if(options?.method==='POST'){posts++;return Response.json({error:'Unavailable'},{status:503});}
  return ++reads===1?Response.json(hubFixture()):new Response(null,{status:401});
 };
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(panel(false),{section:'tournaments'}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>caption(node)===label);
 const approve=button('Approve').props.onClick;
 await Renderer.act(async()=>approve());
 assert.match(JSON.stringify(view.toJSON()),/Saving could not be confirmed/);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/Action saved|Saved\./);
 assert.equal(button('Approve').props.disabled,true);
 const retry=button('Retry refresh').props.onClick;
 await Renderer.act(async()=>{approve();retry();retry();});
 assert.equal(posts,1);
 assert.equal(reads,2);
 assert.equal(button('Approve'),undefined);
 assert.doesNotMatch(JSON.stringify(view.toJSON()),/PRIVATE TOURNAMENT|PRIVATE REGISTERED TEAM|Saving could not be confirmed/);
 assert.equal(view.root.findAllByType('a').filter(a=>a.props.href==='/sign-in').length,1);
});
