const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{create,act}=require('react-test-renderer'),test=require('node:test'),assert=require('node:assert/strict');
global.IS_REACT_ACT_ENVIRONMENT=true;
const css={default:new Proxy({},{get:(_,key)=>key})};
const link={default:({children,...props})=>React.createElement('a',props,children)};
function load(file,imports={},other={}){const scope={exports:{},AbortController,...other,fetch:async()=>new Response(null,{status:503}),require:name=>imports[name]||(name.endsWith('.css')?css:require(name))};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,scope);return scope.exports;}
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
 test(`profile overview keeps history and role boundaries RU=${ru}`,async()=>{
  const none={default:()=>null};const C=load('components/auth/PlayerDashboard.tsx',{'@/lib/provider-window':{openProviderWindow:()=>{}},'next/link':link,'next/image':{default:p=>React.createElement('img',p)},'@/components/r3f/AvatarView':none,'@/components/hub/SeasonRankingStatus':none,'@/components/hub/TournamentOperations':{ProfileAwards:none.default},'./SteamProfile':none,'./OrganizerAssignment':none,'./AuthPanel':none,'@/components/hub/HubPanel':{default:p=>React.createElement('hub-test',p)},'@/components/hub/MatchHistory':{default:()=>React.createElement('history-test')},'@/store/useLanguageStore':{useLanguageStore:f=>f({language:ru?'ru':'en'})}}).default;
  let view;await act(async()=>{view=create(React.createElement(C,{profile:{nickname:'<Owner>',region:'europe'},googleConnected:false,steamId:null}));});
  try{
   assert.equal(view.root.findAllByType('hub-test').length,0);
   const buttons=view.root.findByType('nav').findAllByType('button');
   assert.equal(buttons.length,2);
   assert.equal(view.root.findAllByProps({'aria-current':'page'}).length,1);
   const links=view.root.findAllByType('a');
   assert.ok(links.some(n=>n.props.href==='/team'));
   assert.equal(links.find(n=>n.props.href==='/profile/settings').props['aria-label'],ru?'Редактировать профиль':'Edit profile');
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/Организация|Organization|Deposit|Withdraw/);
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
  '@/lib/supabase/client':{createClient:()=>({rpc:async(name,payload)=>{calls.push({name,payload});return {data:'qa-draft'};}})},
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
