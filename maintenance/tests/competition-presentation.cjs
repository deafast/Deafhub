const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{create,act}=require('react-test-renderer'),test=require('node:test'),assert=require('node:assert/strict');
global.IS_REACT_ACT_ENVIRONMENT=true;
const css={default:new Proxy({},{get:(_,key)=>key})};
const link={default:({children,...props})=>React.createElement('a',props,children)};
function load(file,imports={},other={}){const scope={exports:{},AbortController,...other,fetch:async()=>new Response(null,{status:503}),require:name=>name==="@/lib/steam/onboarding.server"?{previewParticipationBlock:async()=>null}:name==="@/components/auth/SteamParticipationNotice"?{default:()=>null}:name==="@/lib/steam/onboarding-path"?require("../test-support/steam-onboarding-path.cjs"):imports[name]||(name.endsWith('.css')?css:require(name))};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,scope);return scope.exports;}
const Overview=load('components/hub/TournamentOverview.tsx',{'next/link':link}).default;
const filters=load('lib/tournament-filters.ts');
for(const ru of [true,false]){
 test(`competition summary uses only the currently filtered real records RU=${ru}`,()=>{
  const data={userId:'owner',ownEntryIds:[],tournaments:[{id:'a',title:'Test event A',game:'dota2',status:'open',starts_at:'2027-01-01T10:00:00Z'},{id:'b',title:'Test event B',game:'cs2',status:'open',starts_at:'2027-01-02T10:00:00Z'}],entries:[{tournament_id:'a',status:'approved'},{tournament_id:'a',status:'pending'},{tournament_id:'b',status:'approved'}],matches:[{tournament_id:'a',status:'scheduled'},{tournament_id:'b',status:'scheduled'}]};
  const events=filters.filterTournaments(data,'dota2','',false);const original=JSON.stringify(data);
  const html=renderToStaticMarkup(React.createElement(Overview,{game:'dota2',data,tournaments:events,ru}));
  assert.equal((html.match(/<strong>1<\/strong>/g)||[]).length,3);assert.match(html,/<table>/);assert.match(html,/href="#tournament-a"/);assert.ok(!html.includes('Test event B'));assert.equal(JSON.stringify(data),original);assert.doesNotMatch(html,/\$1,?000|AlexSkywalker|100%/);
 });
 test(`unloaded and expired competition view does not fabricate counts or events RU=${ru}`,()=>{
  const html=renderToStaticMarkup(React.createElement(Overview,{game:'fc',data:null,tournaments:[],ru}));assert.equal((html.match(/<strong>—<\/strong>/g)||[]).length,3);assert.doesNotMatch(html,/<table|href="#tournament-/);assert.match(html,/fcLogo/);
 });
 test(`empty authenticated catalog shows zero counts and no imaginary table RU=${ru}`,()=>{
  const html=renderToStaticMarkup(React.createElement(Overview,{game:'all',data:{entries:[],matches:[]},tournaments:[],ru}));assert.equal((html.match(/<strong>0<\/strong>/g)||[]).length,3);assert.doesNotMatch(html,/<table/);
 });
 test(`profile Dota medal stays inside Dota and preserves history and role boundaries RU=${ru}`,async()=>{
  const none={default:()=>null};const C=load('components/auth/PlayerDashboard.tsx',{'@/lib/provider-window':{openProviderWindow:()=>{}},'next/link':link,'next/image':{default:p=>React.createElement('img',p)},'@/components/r3f/AvatarView':none,'@/components/hub/SeasonRankingStatus':none,'@/components/hub/TournamentOperations':{ProfileAwards:none.default},'./SteamProfile':none,'./OrganizerAssignment':none,'./AuthPanel':none,'@/components/hub/HubPanel':{default:p=>React.createElement('hub-test',p)},'@/components/hub/MatchHistory':{default:()=>React.createElement('history-test')},'@/store/useLanguageStore':{useLanguageStore:f=>f({language:ru?'ru':'en'})}}).default;
  let view;await act(async()=>{view=create(React.createElement(C,{profile:{nickname:'<Owner>',region:'europe'},googleConnected:false,steamId:null,
   games:[{id:'cs2',name:'Counter-Strike 2',verifiedPremier:'Fixture Premier'},{id:'fc',name:'EA Sports FC'}],
   dotaMedal:{tier:5,stars:3,observedAt:'2026-12-22T10:00:00.000Z'},
  }));});
  try{
   assert.equal(view.root.findAllByType('hub-test').length,0);
   const buttons=view.root.findByType('nav').findAllByType('button');
   assert.equal(buttons.length,2);
   assert.equal(view.root.findAllByProps({'aria-current':'page'}).length,1);
   const links=view.root.findAllByType('a');
   assert.ok(links.some(n=>n.props.href==='/team'));
   assert.equal(links.find(n=>n.props.href==='/profile/settings').props['aria-label'],ru?'Редактировать профиль':'Edit profile');
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/Организация|Organization|Deposit|Withdraw/);
   const game=name=>view.root.findByProps({'aria-label':name});
   await act(async()=>game('Dota 2').props.onClick());
   assert.match(JSON.stringify(view.toJSON()),ru?/Легенда/:/Legend/);
   assert.match(JSON.stringify(view.toJSON()),/OpenDota/);
   assert.equal(view.root.findAllByType('time').some(n=>n.props.dateTime==='2026-12-22T10:00:00.000Z'),true);
   await act(async()=>game('Counter-Strike 2').props.onClick());
   assert.match(JSON.stringify(view.toJSON()),/Fixture Premier/);
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/OpenDota/);
   await act(async()=>game('EA Sports FC').props.onClick());
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/OpenDota|Fixture Premier/);
   await act(async()=>buttons[1].props.onClick());
   assert.equal(view.root.findAllByType('history-test').length,1);
   await act(async()=>buttons[0].props.onClick());
   assert.equal(view.root.findAllByType('history-test').length,0);
  }finally{await act(async()=>view.unmount());}
 });
}
for(const ru of [true,false])test(`Dota branded header accepts the upper-right game switch RU=${ru}`,()=>{
 const html=renderToStaticMarkup(React.createElement(Overview,{game:'dota2',data:null,tournaments:[],ru,controls:React.createElement('button',null,'CS2')}));
 assert.match(html,/data-game-banner="dota2"/);assert.doesNotMatch(html,/dota2-deafhub-header-approved.png|season-01.png/);assert.doesNotMatch(html,/Create amateur|Создать любительский/);assert.match(html,/CS2/);
 const cs=renderToStaticMarkup(React.createElement(Overview,{game:'cs2',data:null,tournaments:[],ru}));assert.doesNotMatch(cs,/dota2-deafhub-header-approved|cs2-header-approved/);
});

for(const game of ['cs2','fc'])for(const ru of [true,false])test(`game backdrop preserves controls and honest empty data ${game} RU=${ru}`,()=>{
 const html=renderToStaticMarkup(React.createElement(Overview,{game,data:null,tournaments:[],ru,controls:React.createElement('button',null,'Dota 2')}));
 assert.match(html,new RegExp('data-game-banner="'+game+'"'));assert.match(html,/gameHeader/);assert.match(html,/<button>Dota 2<\/button>/);assert.equal((html.match(/<strong>—<\/strong>/g)||[]).length,3);assert.doesNotMatch(html,/<table|season-01|dota2-deafhub-header/);
 if(game==='fc')assert.match(html,/EA Sports FC 27/);
});

test('organization route checks the current user and existing role before rendering',async()=>{
 const code=fs.readFileSync('app/profile/organization/page.tsx','utf8');
 assert.match(code,/hub_organizer_access/);
 const cases=[
  {user:null,redirect:'/sign-in'},
  {data:{games:[]},redirect:'/profile'},
  {data:{games:[],tournamentAssistant:true},redirect:'/profile'},
  {data:{games:['cs2'],tournamentAssistant:true},siteOwner:false},
  {data:{games:['unknown']},redirect:'/profile'},
  {data:{games:['cs2']},error:new Error('unavailable'),redirect:'/profile'},
  {data:{games:['dota2']},siteOwner:false},
  {data:{games:['cs2']},siteOwner:false},
  {data:{games:['fc']},siteOwner:false},
  {data:{siteOwner:true},siteOwner:true},
 ];
 const Workspace=()=>null;
 for(const item of cases){
  let requests=0;
  const page=load('app/profile/organization/page.tsx',{
   'next/navigation':{redirect:path=>{throw new Error(path);}},
   '@/components/auth/OrganizerWorkspace':{default:Workspace},
   '@/lib/supabase/server':{createClient:async()=>({
    auth:{getUser:async()=>({data:{user:item.user===null?null:{id:'qa'}}})},
    rpc:async(name)=>{requests++;assert.equal(name,'hub_organizer_access');return {data:item.data,error:item.error};},
   })},
  }).default;
  if(item.redirect)await assert.rejects(page(),{message:item.redirect});
  else{
   const component=await page();
   assert.equal(component.type,Workspace);
   assert.equal(component.props.siteOwner,item.siteOwner);
  }
  assert.equal(requests,item.user===null?0:1);
 }
});

test('Dota cup draft save keeps publishing as a separate action',async t=>{
 const calls=[];
 let refreshed=false,view;
 const Drafts=load('components/hub/DotaCupDrafts.tsx',{
  '@/lib/supabase/client':{createClient:()=>({rpc:async(name,payload)=>{calls.push({name,payload});return {data:name==='hub_save_dota_cup_draft'?'qa-draft':'qa-cup'};}})},
 },{FormData:class{get(name){return {title:'QA cup',rules:'QA rules for this isolated tournament',starts_at:'2099-01-01T10:00'}[name];}}}).default;
 await act(async()=>{view=create(React.createElement(Drafts,{ru:false,id:'draft',detailsRef:React.createRef(),onPublished:async()=>{refreshed=true;}}));});
 t.after(async()=>act(async()=>view.unmount()));
 await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{}}));
 assert.deepEqual(calls.map(x=>x.name),['hub_save_dota_cup_draft']);
 assert.equal(refreshed,false);
 const publish=view.root.findAllByType('button').find(button=>button.children.join('')==='Publish and open registration');
 assert.ok(publish);
 await act(async()=>publish.props.onClick());
 assert.deepEqual(calls.map(x=>x.name),['hub_save_dota_cup_draft','hub_publish_dota_cup_draft']);
 assert.equal(refreshed,true);
});

for(const confirmed of [true,false])test(`Dota draft recovery never repeats an ${confirmed?'acknowledged publication':'unconfirmed save'}`,async t=>{
 const draft={id:'qa-draft',title:'QA cup',rules:'QA rules for this isolated tournament',starts_at:'2099-01-01T10:00:00Z'};
 const calls=[];
 let view,reads=0,refreshes=0,finish,release;
 const client={
  rpc:async(name)=>{
   calls.push(name);
   if(confirmed&&name==='hub_save_dota_cup_draft')return {data:draft.id};
   if(calls.length>(confirmed?2:1))return new Promise(()=>{});
   return new Promise((resolve,reject)=>{finish=()=>confirmed?resolve({data:'qa-cup'}):reject(new Error('Connection lost'));});
  },
  from:table=>{
   assert.equal(table,'hub_dota_cup_drafts');
   const query={select:()=>query,is:()=>query,order:()=>query,limit:()=>{
    reads++;
    if(!confirmed&&reads===1)return Promise.resolve({data:[draft]});
    return new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve({data:[]});};});
   }};
   return query;
  },
 };
 const Drafts=load('components/hub/DotaCupDrafts.tsx',{'@/lib/supabase/client':{createClient:()=>client}},{
  Error,FormData:class{get(name){return {...draft,starts_at:'2099-01-01T10:00'}[name];}},
 }).default;
 const props={ru:confirmed,id:'draft',detailsRef:React.createRef(),onPublished:async()=>{
  refreshes++;
  if(refreshes===1)throw Error('Competition service unavailable');
 }};
 await act(async()=>{view=create(React.createElement(Drafts,props));});
 t.after(async()=>act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const save=()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{}});
 const inputs=view.root.findByProps({name:'rules'});
 const screen=()=>JSON.stringify(view.toJSON());
 if(confirmed)await act(async()=>save());
 const action=confirmed?button('Опубликовать и открыть регистрацию').props.onClick:save;
 await act(async()=>{action();action();});
 assert.equal(calls.length,confirmed?2:1);
 await act(async()=>finish());
 assert.match(screen(),confirmed?/Кубок опубликован, но каталог/:/Could not confirm that the draft was saved/);
 assert.equal(view.root.findByProps({name:'rules'}),inputs);
 assert.equal(view.root.findByType('form').findByType('button').props.disabled,confirmed);
 if(!confirmed){
  assert.match(screen(),/QA cup/);
  assert.doesNotMatch(screen(),/Draft saved\./);
  assert.equal(refreshes,0);
  return;
 }
 const retry=button('Повторить обновление').props.onClick;
 await act(async()=>{action();retry();retry();});
 assert.equal(reads,1);
 assert.equal(calls.length,2);
 await act(async()=>release());
 assert.equal(refreshes,2);
 assert.match(screen(),/Кубок опубликован/);
 assert.doesNotMatch(screen(),/catalog could not|но каталог/);
});

for(const tournamentId of ['qa-cup',null])test(`Dota draft recovery checks its exact ID after an unknown publish result (${tournamentId?'linked':'unlinked'})`,async t=>{
 const draft={id:'qa-draft',title:'QA cup',rules:'QA rules for this isolated tournament',starts_at:'2099-01-01T10:00:00Z'};
 const lookups=[],writes=[];
 let view,parentReads=0,publishStarted=false;
 const client={
  rpc:async(name,payload)=>{publishStarted=true;writes.push(payload);assert.equal(name,'hub_publish_dota_cup_draft');throw Error('Connection lost');},
  from:()=>{
   const query={select:()=>query,eq:(key,value)=>{lookups.push([key,value]);return query;},
    maybeSingle:async()=>({data:{tournament_id:tournamentId}}),
    is:()=>query,order:()=>query,limit:async()=>({data:tournamentId&&publishStarted?[]:[draft]})};
   return query;
  },
 };
 const Drafts=load('components/hub/DotaCupDrafts.tsx',{'@/lib/supabase/client':{createClient:()=>client}}).default;
 await act(async()=>{view=create(React.createElement(Drafts,{ru:false,id:'draft',detailsRef:React.createRef(),onPublished:async()=>{parentReads++;}}));});
 t.after(async()=>act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>node.children.join('')===label);
 await act(async()=>button('Load saved drafts').props.onClick());
 await act(async()=>button('Publish and open registration').props.onClick());
 assert.equal(writes.length,1);
 assert.deepEqual(lookups,[['id','qa-draft']]);
 assert.equal(parentReads,1);
 const screen=JSON.stringify(view.toJSON());
 if(tournamentId){
  assert.match(screen,/Cup published/);
  assert.equal(button('Publish and open registration'),undefined);
 }else{
  assert.doesNotMatch(screen,/Cup published/);
  assert.match(screen,/Could not confirm publication/);
  assert.ok(button('Publish and open registration'));
 }
});
