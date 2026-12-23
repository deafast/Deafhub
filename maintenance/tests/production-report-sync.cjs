const {readFileSync}=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const test=require('node:test');const assert=require('node:assert/strict');
function load(file,imports={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;const scope={exports:{},Error,URL,Headers,Response,AbortController,FormData:class{constructor(values){this.values=values;}get(key){return this.values[key]??null;}},setTimeout,clearTimeout,fetch:(...args)=>global.fetch(...args),require:name=>name==='@/lib/request-body'?require('../test-support/request-body.cjs'):imports[name]||require(name)};vm.runInNewContext(code,scope);return scope.exports;}
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const React=require('react'),Renderer=require('react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
for(const game of ['cs2','fc'])test(`report sync after a failed refresh for ${game}`,async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const ru=game==='cs2',a=uuid(3),b=uuid(4);
 const values=ru?{a:'2',b:'1'}:{a:'1',b:'1',pa:'3',pb:'4'};
 values.evidence='QA evidence draft';
 const expected=ru?{kind:'played',a:2,b:1}:{kind:'played',a:1,b:1,penalties:{a:3,b:4}};
 const posts=[];
 let reads=0,mode='initial',release,view;
 global.fetch=async (url,options)=>{
  if(options?.method==='POST'){
   posts.push(JSON.parse(options.body));
   mode='failed';
   return Response.json({saved:true});
  }
  reads++;
  if(mode==='retry')await new Promise(resolve=>{const previous=release;release=()=>{previous?.();resolve();};});
  const engine=url.includes('tournament-engine');
  if(mode==='failed'&&!engine)return Response.json({error:'Unavailable'},{status:503});
  return Response.json(engine?{state:{game,matches:[{id:'U1.0',a,b,status:'ready'}]}}:{
   rules:{},referees:[],confirmations:[],captainEntries:[a],userId:uuid(1),
   reports:mode==='retry'?[{id:'qa-report',match_id:'U1.0',is_current:true,result:expected,evidence:values.evidence}]:[],
  });
 };
 const Component=load('components/hub/TournamentResults.tsx').default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{id:uuid(2),owner:false,ru,locked:true,name:String,players:[]}));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const submitForm=()=>view.root.findAllByType('form').find(form=>form.findAllByProps({name:'evidence'}).length);
 const submitButton=()=>submitForm().findByType('button');
 const submit=()=>submitForm().props.onSubmit({preventDefault(){},currentTarget:values});
 await Renderer.act(async()=>submit());
 assert.equal(submitButton().props.disabled,true);
 const evidence=submitForm().findByProps({name:'evidence'});
 assert.match(JSON.stringify(view.toJSON()),ru?/Сохранено, но протоколы/:/Saved, but reports/);

 mode='retry';
 await Renderer.act(async()=>{
  submit();
  const retry=view.root.findByProps({children:ru?'Повторить обновление':'Retry refresh'});
  retry.props.onClick();
  retry.props.onClick();
 });
 assert.equal(reads,6,'one GET per endpoint on mount, after POST and on retry');
 assert.equal(posts.length,1);
 assert.deepEqual(posts[0].result,expected);
 assert.equal(posts[0].evidence,values.evidence);
 assert.equal(submitForm().findByProps({name:'evidence'}),evidence);
 assert.equal(submitButton().props.disabled,true);
 await Renderer.act(async()=>release());
 assert.equal(submitButton().props.disabled,false);
 assert.equal(submitForm().findByProps({name:'evidence'}),evidence);
 assert.match(JSON.stringify(view.toJSON()),ru?/Предложенный счёт.*2.*1/:/Reported score.*1.*1.*penalties.*3:4/);
});

test('ambiguous CS2 referee save never reports success and retry clears private data on 401',async t=>{
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const a=uuid(3),b=uuid(4);
 let posts=0,mode='initial',view;
 global.fetch=async (url,options)=>{
  if(options?.method==='POST'){
   posts++;
   if(posts===1)throw new TypeError('Connection lost after request');
   return Response.json({saved:true});
  }
  if(mode==='expired'&&url.includes('tournament-engine'))return new Response(null,{status:401});
  if(url.includes('tournament-engine'))return Response.json({state:{game:'cs2',matches:[{id:'U1.0',a,b,status:'ready'}]}});
  return Response.json({
   rules:{},referees:[{user_id:uuid(1)}],confirmations:[],captainEntries:[],userId:uuid(1),
   reports:[{id:'qa-report',match_id:'U1.0',is_current:true,result:{kind:'played',a:2,b:1},evidence:'QA private evidence'}],
  });
 };
 const Component=load('components/hub/TournamentResults.tsx').default;
 await Renderer.act(async()=>{view=Renderer.create(React.createElement(Component,{
  id:uuid(2),owner:false,ru:false,locked:true,name:String,players:[],
 }));});
 t.after(async()=>Renderer.act(async()=>view.unmount()));
 const decide=()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{reason:'QA referee decision'}});
 const screen=()=>JSON.stringify(view.toJSON());
 await Renderer.act(async()=>decide());
 assert.match(screen(),/Saving could not be confirmed/);
 assert.doesNotMatch(screen(),/Saved\./);
 assert.equal(view.root.findByProps({children:'Accept report as referee'}).props.disabled,true);
 const retry=()=>view.root.findByProps({children:'Retry refresh'}).props.onClick();
 await Renderer.act(async()=>{decide();retry();});
 assert.equal(posts,1);
 assert.doesNotMatch(screen(),/Saving could not be confirmed|Saved\./);
 assert.equal(view.root.findByProps({children:'Accept report as referee'}).props.disabled,false);
 mode='expired';
 await Renderer.act(async()=>decide());
 assert.equal(posts,2);
 assert.match(screen(),/Sign in to continue/);
 assert.doesNotMatch(screen(),/QA private evidence|Accept report as referee|Saved\./);
});
