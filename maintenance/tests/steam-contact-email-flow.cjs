const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer');
const {createHash}=require('node:crypto');
global.IS_REACT_ACT_ENVIRONMENT=true;
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const origin='https://deafhub.example';
function load(file,imports={},globals={}){
 const scope={exports:{},AbortController,...globals,require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
  fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
 }).outputText,scope);
 return scope.exports;
}
const sessionEmail=load('lib/steam/session-email.ts');
const contact=load('lib/steam/contact-email.server.ts',{'server-only':{},'./session-email':sessionEmail});
const {createSteamEmailMailer}=load('lib/steam/contact-mailer.server.ts',{'server-only':{}},{fetch:()=>assert.fail('unexpected live request'),AbortSignal,process});

function fixture({configured=true,providerStatus=200,onDelivery=()=>{}}={}){
 let user={id:uuid(1),email:'123@steam.deafhub.invalid'},claims={sub:uuid(1),session_id:uuid(2)};
 let challenge=null,verified=false;
 const calls=[],delivery=[];
 const mail=()=>configured?createSteamEmailMailer({apiKey:'synthetic-key',from:'qa@example.test'},async(url,options)=>{
  delivery.push({url,options,body:JSON.parse(options.body)});
  onDelivery();
  return Response.json(providerStatus===200?{id:'qa-mail'}:{detail:'PRIVATE'}, {status:providerStatus});
 }):undefined;
 const route=load('app/api/steam-contact-email/route.ts',{
  'next/server':{NextResponse:{json:(value,options)=>Response.json(value,options)}},
  '@/lib/request-body':require('../test-support/request-body.cjs'),
  '@/lib/steam/session-email':sessionEmail,
  '@/lib/steam/contact-email.server':contact,
  '@/lib/steam/contact-mailer.server':{createSteamEmailMailer:mail},
  '@/lib/supabase/server':{createClient:async()=>({auth:{
   getUser:async()=>({data:{user},error:null}),getClaims:async()=>({data:{claims},error:null}),
  }})},
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(name,parameters)=>{
   calls.push({name,parameters});
   if(name==='hub_steam_contact_email_status')return {data:verified&&parameters.actor===uuid(1)&&parameters.active_session===uuid(2)};
   if(name==='hub_prepare_steam_contact_email'){challenge=parameters;return {data:true};}
   const ok=challenge&&challenge.actor===parameters.actor&&challenge.active_session===parameters.active_session&&challenge.digest===parameters.digest;
   if(ok){verified=true;challenge=null;}
   return {data:Boolean(ok)};
  }})},
 });
 const send=(value,from=origin)=>{
  const request=new Request(origin+'/api/steam-contact-email',{method:'POST',headers:{origin:from},body:JSON.stringify(value)});
  Object.defineProperty(request,'nextUrl',{value:new URL(request.url)});
  return route.POST(request);
 };
 return {send,calls,delivery,change:(nextUser,nextClaims)=>{user=nextUser;claims=nextClaims;}};
}

test('email endpoint trusts verified user and claims, never submitted identity',async()=>{
 const f=fixture();
 assert.equal((await f.send({action:'status'},'https://else.example')).status,403);
 assert.equal((await f.send({action:'request',email:'qa@example.test',actor:uuid(9)})).status,400);
 f.change(null,{});
 assert.equal((await f.send({action:'status'})).status,401);
 f.change({id:uuid(1),email:'actual@example.test'},{sub:uuid(1),session_id:uuid(2)});
 assert.equal((await f.send({action:'status'})).status,403);
 f.change({id:uuid(1),email:'123@steam.deafhub.invalid'},{sub:uuid(9),session_id:uuid(2)});
 assert.equal((await f.send({action:'status'})).status,401);
 assert.equal(f.calls.length,0);
 assert.equal(f.delivery.length,0);
});

test('missing configuration and provider error return unavailable, without leaking the email or code',async()=>{
 const missing=fixture({configured:false});
 const request={action:'request',email:'qa@example.test'};
 assert.deepEqual(await (await missing.send({action:'status'})).json(),{status:'unavailable'});
 const response=await missing.send(request);
 assert.equal(response.status,503);
 assert.deepEqual(await response.json(),{status:'unavailable'});
 assert.equal(missing.calls.filter(call=>call.name.includes('prepare')).length,0);
 const failure=fixture({providerStatus:502});
 const error=await failure.send(request);
 assert.equal(error.status,503);
 assert.deepEqual(await error.json(),{status:'unavailable'});
 assert.equal(failure.delivery.length,1);
});

for(const ru of [true,false])test(`profile request and code confirmation use the mocked email API RU=${ru}`,async t=>{
 let onDelivery;
 const delivered=new Promise(resolve=>{onDelivery=resolve;});
 const f=fixture({onDelivery});
 const Form=load('components/auth/SteamContactEmail.tsx',{
  '@/store/useLanguageStore':{useLanguageStore:select=>select({language:ru?'ru':'en'})},
 },{fetch:(url,options)=>{
  assert.equal(url,'/api/steam-contact-email');
  assert.equal(options.referrerPolicy,'no-referrer');
  return f.send(JSON.parse(options.body));
 }}).default;
 let view;
 await act(async()=>{view=create(React.createElement(Form));});
 t.after(async()=>act(async()=>view.unmount()));
 const event={preventDefault(){}};
 const field=name=>view.root.findByProps({name});
 await act(async()=>field('email').props.onChange({target:{value:'qa@example.test'}}));
 await act(async()=>{
  view.root.findAllByType('form')[0].props.onSubmit(event);
  await delivered;
 });
 assert.match(JSON.stringify(view.toJSON()),ru?/Почтовый сервис принял запрос/:/mail service accepted the request/);
 const [{url,options,body}]=f.delivery;
 assert.equal(url,'https://api.resend.com/emails');
 assert.equal(options.redirect,'error');
 assert.match(body.html,/cid:deafhub-wordmark/);
 assert.equal(body.attachments[0].content_id,'deafhub-wordmark');
 assert.equal(body.attachments[0].content,fs.readFileSync('public/branding/approved-2026-10-28/wordmark-tagline.png').toString('base64'));
 const token=body.text.match(/[A-Za-z0-9_-]{43}/)?.[0];
 assert.ok(token);
 assert.match(options.headers.Authorization,/^Bearer synthetic-key$/);
 assert.equal(f.calls[1].parameters.digest,createHash('sha256').update(token).digest('hex'));
 assert.doesNotMatch(JSON.stringify(f.calls),new RegExp(token));
 f.change({id:uuid(1),email:'123@steam.deafhub.invalid'},{sub:uuid(1),session_id:uuid(4)});
 assert.equal((await f.send({action:'verify',token})).status,400);
 f.change({id:uuid(1),email:'123@steam.deafhub.invalid'},{sub:uuid(1),session_id:uuid(2)});
 await act(async()=>field('code').props.onChange({target:{value:token}}));
 await act(async()=>view.root.findAllByType('form')[1].props.onSubmit(event));
 const screen=JSON.stringify(view.toJSON());
 assert.match(screen,ru?/Почта подтверждена/:/Email confirmed/);
 assert.match(screen,/text-emerald-300/);
 assert.match(screen,/✓/);
 assert.doesNotMatch(screen,new RegExp(token));
 assert.equal((await f.send({action:'verify',token})).status,400);
 const verified=await f.send({action:'status'});
 assert.deepEqual(await verified.json(),{status:'verified'});
 assert.equal(verified.headers.get('cache-control'),'private, no-store');
 assert.equal(verified.headers.get('referrer-policy'),'no-referrer');
});

test('read-only SQL status is scoped to the same Steam user and session',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261223140150_steam_contact_email_status.sql','utf8');
 assert.match(sql,/returns boolean/);
 assert.match(sql,/s\.id=active_session and u\.id=actor/);
 assert.match(sql,/proof\.user_id=u\.id/);
 assert.match(sql,/to service_role/);
 assert.doesNotMatch(sql,/INSERT|DELETE|UPDATE|proof\.email/i);
});
