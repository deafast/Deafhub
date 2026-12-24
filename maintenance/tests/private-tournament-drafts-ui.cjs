const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;

for(const [game,ru] of [['cs2',false],['fc',true]])test(`${game} draft saves and edits privately before explicit publication RU=${ru}`,async t=>{
 const calls=[];
 const callsBeforeRefresh=[];
 const fields={title:'FC Cup',rules:'Rules for individual players',starts_at:'2099-01-01T10:00',roster_size:'5'};
 let interrupted=false;
 const scope={exports:{},
  FormData:class{get(key){return fields[key]??null;}},
  crypto:{randomUUID:()=>String(calls.length)},
  require:name=>name==='@/lib/supabase/client'?{createClient:()=>({rpc:async(name,args)=>{
   calls.push({name,args:structuredClone(args)});
   if(name==='hub_save_private_tournament_draft'&&args.draft_id&&!interrupted){
    interrupted=true;
    throw Error('Response interrupted');
   }
   return {data:'fc-draft'};
  }})}:require(name),
 };
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/hub/PrivateTournamentDrafts.tsx','utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
 }).outputText,scope);
 let view;
 await act(async()=>{view=create(React.createElement(scope.exports.default,{
  game,ru,onPublished:async()=>{callsBeforeRefresh.push(calls.length);},
 }));});
 t.after(async()=>act(async()=>view.unmount()));
 const button=(r,e)=>view.root.findAllByType('button').find(node=>node.children.join('')===(ru?r:e));
 const save=()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{}});
 assert.equal(view.root.findAllByProps({name:'roster_size'}).length,game==='fc'?0:1);
 await act(async()=>{save();save();});
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'hub_save_private_tournament_draft');
 assert.equal(calls[0].args.draft_id,null);
 assert.equal(calls[0].args.expected_revision,null);
 assert.equal(calls[0].args.draft_roster,game==='fc'?1:5);
 assert.equal(calls[0].args.draft_game,game);
 await act(async()=>button('Редактировать черновик','Edit draft').props.onClick());
 assert.equal(view.root.findByProps({name:'title'}).props.defaultValue,'FC Cup');
 assert.equal(button('Открыть регистрацию','Open registration').props.disabled,true);
 fields.title='Updated FC Cup';
 await act(async()=>save());
 await act(async()=>button('Повторить запрос','Retry request').props.onClick());
 assert.deepEqual(calls[1],calls[2]);
 assert.equal(calls[2].args.expected_revision,1);
 assert.deepEqual(callsBeforeRefresh,[]);
 await act(async()=>button('Открыть регистрацию','Open registration').props.onClick());
 assert.deepEqual(calls[3],{name:'hub_publish_private_tournament_draft',args:{draft_game:game,draft_id:'fc-draft',expected_revision:2}});
 assert.deepEqual(callsBeforeRefresh,[4]);
 assert.equal(button('Открыть регистрацию','Open registration'),undefined);
});
