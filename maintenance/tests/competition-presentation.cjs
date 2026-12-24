const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{create,act}=require('react-test-renderer'),test=require('node:test'),assert=require('node:assert/strict');
global.IS_REACT_ACT_ENVIRONMENT=true;
const css={default:new Proxy({},{get:(_,key)=>key})};
const link={default:({children,...props})=>React.createElement('a',props,children)};
function load(file,imports={},fetch=async()=>new Response(null,{status:503})){const scope={exports:{},AbortController,fetch,require:name=>imports[name]||(name.endsWith('.css')?css:require(name))};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,scope);return scope.exports;}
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
 test(`profile shows one organizer action and the correct local Dota medal RU=${ru}`,async()=>{
  const none={default:()=>null};const C=load('components/auth/PlayerDashboard.tsx',{'@/lib/provider-window':{openProviderWindow:()=>{}},'next/link':link,'next/image':{default:({unoptimized,...props})=>React.createElement('img',props)},'@/components/hub/SeasonRankingStatus':none,'@/components/hub/TournamentOperations':{ProfileAwards:none.default},'./SteamProfile':none,'./AuthPanel':none,'@/components/hub/HubPanel':{default:p=>React.createElement('hub-test',p)},'@/components/hub/MatchHistory':none,'@/store/useLanguageStore':{useLanguageStore:f=>f({language:ru?'ru':'en'})}},async url=>Response.json(url==='/api/hub'?{userId:'fixture',organizer:true,teams:[],entries:[],tournaments:[],matches:[]}: {items:[]})).default;
  let view;
  const props={profile:{nickname:'QA',region:'europe'},googleConnected:false,steamId:null};
  await act(async()=>{view=create(React.createElement(C,props));});
  try{
   assert.equal(view.root.findAllByProps({'aria-label':'Dota 2'}).length,0);
   assert.equal(view.root.findAllByProps({className:'manage'}).length,1);
   await act(async()=>view.update(React.createElement(C,{...props,dotaMedal:{tier:6,stars:3,observedAt:'2026-12-22T10:00:00.000Z'}})));
   const dota=view.root.findByProps({'aria-label':'Dota 2'});
   assert.equal(dota.findByType('img').props.src,'/branding/game-logos/dota2-steam-icon.jpg');
   await act(async()=>dota.props.onClick());
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/OpenDota/);
   await act(async()=>dota.props.onClick());
   const markup=JSON.stringify(view.toJSON());
   assert.match(markup,ru?/Властелин/:/Ancient/);
   assert.match(markup,/rank_icon_6\.webp/);
   assert.match(markup,/rank_star_3\.webp/);
   assert.match(markup,/OpenDota/);
   assert.equal(view.root.findByProps({'aria-label':ru?'Звёзды':'Stars'}).children.join(''),'3 ★');
   assert.match(markup,/2026-12-22T10:00:00.000Z/);
   assert.equal(view.root.findAllByProps({'aria-label':'Counter-Strike 2'}).length,0);
   assert.equal(view.root.findByProps({className:'organizerBadge'}).children.join(''),ru?'Организатор':'Organizer');
   await act(async()=>view.update(React.createElement(C,{...props,games:[{id:'dota2',name:'Dota 2'}]})));
   assert.match(JSON.stringify(view.toJSON()),ru?/Ранг недоступен/:/Rank unavailable/);
   assert.doesNotMatch(JSON.stringify(view.toJSON()),/rank_icon_|rank_star_/);
   await act(async()=>view.root.findByProps({className:'manage'}).props.onClick());
   assert.equal(view.root.findByType('hub-test').props.own,true);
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

for(const ru of [true,false])test(`catalog renders semantic UTC dates and status for desktop styling RU=${ru}`,()=>{
 const events=[{id:'a',title:'Long tournament name without abbreviation',game:'dota2',status:'open',starts_at:'2027-01-01T10:00:00Z'},{id:'b',title:'Another tournament',game:'dota2',status:'finished',starts_at:'invalid'}];
 const html=renderToStaticMarkup(React.createElement(Overview,{game:'dota2',data:{tournaments:events,entries:[],matches:[]},tournaments:events,ru}));
 assert.ok(html.includes('Long tournament name without abbreviation'));
 assert.match(html,/<time dateTime="2027-01-01T10:00:00Z">/i);
 assert.match(html,/data-event-status="open"/);
 assert.match(html,/data-event-status="finished"/);
 assert.match(html,ru?/Дата не указана/:/Date unavailable/);
 assert.doesNotMatch(html,/Invalid Date/);
});
