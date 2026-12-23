const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const draftId='qa-draft', tournamentId='qa-tournament';
const fields={title:'  QA CS2 cup  ',rules:'QA rules for this isolated tournament',starts_at:'2099-01-01T10:00',roster_size:'5'};
function component(rpc){
 const scope={exports:{},FormData:class{get(key){return fields[key]??null;}},crypto:{randomUUID:()=> 'qa-request'},
  require:name=>name==='@/lib/supabase/client'?{createClient:()=>({rpc})}:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/hub/Cs2TournamentDrafts.tsx','utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
 }).outputText,scope);
 return scope.exports.default;
}
for(const ru of [true,false])test(`CS2 save is private and a separate explicit publish recovers catalog failure RU=${ru}`,async t=>{
 let view,finish,refreshes=0;
 const calls=[];
 const Component=component(async(name,args)=>{
  calls.push({name,args});
  if(name==='hub_save_cs2_draft')return new Promise(resolve=>{finish=()=>resolve({data:draftId});});
  return {data:tournamentId};
 });
 await act(async()=>{view=create(React.createElement(Component,{ru,onPublished:async()=>{
  refreshes++;
  if(refreshes===1)throw Error('catalog unavailable');
 }}));});
 t.after(async()=>act(async()=>view.unmount()));
 const button=label=>view.root.findAllByType('button').find(node=>node.children.join('')===label);
 const publishLabel=ru?'Открыть регистрацию':'Open registration';
 const form=view.root.findByType('form');
 const submit=()=>form.props.onSubmit({preventDefault(){},currentTarget:{}});
 assert.equal(button(publishLabel),undefined);
 await act(async()=>{submit();submit();});
 assert.equal(calls.length,1);
 assert.deepEqual(structuredClone(calls[0]),{name:'hub_save_cs2_draft',args:{
  draft_request:'qa-request',draft_title:'QA CS2 cup',draft_rules:fields.rules,
  draft_start:new Date(fields.starts_at).toISOString(),draft_roster:5,
 }});
 await act(async()=>finish());
 assert.equal(refreshes,0);
 assert.match(JSON.stringify(view.toJSON()),ru?/Регистрация пока не открыта/:/Registration is still closed/);
 const publish=button(publishLabel).props.onClick;
 await act(async()=>{publish();publish();});
 assert.deepEqual(structuredClone(calls[1]),{name:'hub_publish_cs2_draft',args:{draft_id:draftId}});
 assert.equal(calls.length,2);
 assert.match(JSON.stringify(view.toJSON()),ru?/каталог ещё не обновился/:/catalog could not be refreshed/);
 const retry=button(ru?'Обновить каталог':'Refresh catalog').props.onClick;
 await act(async()=>{retry();retry();});
 assert.equal(refreshes,2);
 assert.equal(calls.length,2);
 assert.equal(button(publishLabel),undefined);
});

test('retry after an unconfirmed CS2 draft uses the exact original request and payload',async t=>{
 let view;
 const calls=[];
 const Component=component(async(name,args)=>{
  calls.push({name,args});
  if(calls.length===1)throw Error('response lost');
  return {data:draftId};
 });
 await act(async()=>{view=create(React.createElement(Component,{ru:false,onPublished:async()=>assert.fail('save published')}));});
 t.after(async()=>act(async()=>view.unmount()));
 await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{}}));
 assert.match(JSON.stringify(view.toJSON()),/result could not be confirmed/);
 const previous=fields.title;
 fields.title='Later input';
 try{await act(async()=>view.root.findByProps({children:'Retry request'}).props.onClick());}
 finally{fields.title=previous;}
 assert.equal(calls.length,2);
 assert.deepEqual(calls[0],calls[1]);
 assert.match(JSON.stringify(view.toJSON()),/Draft saved/);
});

test('CS2 SQL source isolates drafts, scopes all operations and serializes publication',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261223135010_cs2_tournament_drafts.sql','utf8');
 assert.match(sql,/create table hub_internal\.cs2_tournament_drafts/);
 assert.match(sql,/alter table hub_internal\.cs2_tournament_drafts enable row level security/);
 assert.match(sql,/revoke all on hub_internal\.cs2_tournament_drafts from public, anon, authenticated/);
 const parts=sql.split('create function public.hub_').slice(1);
 assert.equal(parts.length,3);
 for(const part of parts){
  assert.match(part,/actor is null or not hub_internal\.can_manage_game\(actor,'cs2'\)/);
  assert.match(part,/security definer set search_path=''/);
  assert.match(part,/organizer_id=actor|values\(actor,draft_request/);
 }
 assert.match(parts[0],/d\.organizer_id=actor and d\.tournament_id is null/);
 assert.doesNotMatch(parts[1],/insert into public\.hub_tournaments/);
 assert.match(parts[1],/on conflict \(organizer_id,request_id\) do nothing/);
 assert.match(parts[2],/d\.id=draft_id and d\.organizer_id=actor for update/);
 assert.ok(parts[2].indexOf('return draft.tournament_id')<parts[2].indexOf('insert into public.hub_tournaments'));
 assert.match(parts[2],/values\(draft\.title,'cs2',actor,draft\.starts_at,draft\.rules,draft\.roster_size,'open'\)/);
 assert.doesNotMatch(sql,/insert into public\.hub_entries|alter table public\.hub_tournaments/);
});
