const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');

function load(file,imports={}){
 const scope={exports:{},require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
  fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS},
 }).outputText,scope);
 return scope.exports;
}
const contact=load('lib/steam/contact-email.server.ts',{
 'server-only':{},'./session-email':load('lib/steam/session-email.ts'),
});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor={id:uuid(1),sessionId:uuid(2),email:'76561198000000001@steam.deafhub.invalid',emailConfirmedAt:'2026-01-01T00:00:00Z'};

function fixture(){
 const challenges=new Map(),contacts=new Map(),owned=new Set(['other@example.test']),sent=[];
 let now=0,prepares=0;
 const store={
  async prepare(value){
   prepares++;
   if(contacts.has(value.actor)||[...contacts.values()].includes(value.requested_email)||owned.has(value.requested_email))return false;
   if([...challenges.values()].some(entry=>(entry.actor===value.actor||entry.requested_email===value.requested_email)&&now-entry.created<120_000))return false;
   challenges.set(value.actor,{...value,created:now,expires:now+900_000});
   return true;
  },
  async verify(value){
   const existing=challenges.get(value.actor);
   if(!existing||existing.active_session!==value.active_session||existing.digest!==value.digest||existing.expires<=now||owned.has(existing.requested_email)||[...contacts.values()].includes(existing.requested_email))return false;
   contacts.set(value.actor,existing.requested_email);
   challenges.delete(value.actor);
   return true;
  },
 };
 const send=async(email,token)=>{sent.push({email,token});};
 return {store,send,sent,contacts,owned,advance:ms=>{now+=ms;},prepares:()=>prepares,challenges};
}

test('existing confirmed Auth email is accepted; technical and missing proof are excluded',()=>{
 for(const account of [actor,{email:'person@example.test'},{email:'person@example.test',emailConfirmedAt:'bad'},{email:'person@test.invalid',emailConfirmedAt:actor.emailConfirmedAt}]){
  assert.equal(contact.hasConfirmedAuthEmail(account),false);
 }
 assert.equal(contact.hasConfirmedAuthEmail({...actor,email:' Person@Example.Test '}),true);
});

test('missing provider, invalid address and non-Steam session create no challenge',async()=>{
 const f=fixture();
 assert.equal(await contact.requestSteamContactEmail(actor,'name@example.test',f.store),'unavailable');
 for(const email of ['broken','person@steam.deafhub.invalid','person@else.invalid',null]){
  assert.equal(await contact.requestSteamContactEmail(actor,email,f.store,f.send),'invalid');
 }
 for(const user of [{...actor,email:'normal@example.test'}, {...actor,sessionId:''}, {...actor,id:'fake'}]){
  assert.equal(await contact.requestSteamContactEmail(user,'name@example.test',f.store,f.send),'forbidden');
 }
 assert.equal(f.prepares(),0);
 assert.equal(f.sent.length,0);
});

test('mailbox proof is hashed and bound to the exact user and session; replay fails',async()=>{
 const f=fixture();
 assert.equal(await contact.requestSteamContactEmail(actor,'  Person@Example.Test ',f.store,f.send),'sent');
 assert.equal(await contact.requestSteamContactEmail({...actor,id:uuid(3)},'person@example.test',f.store,f.send),'not-sent');
 const {email,token}=f.sent[0];
 assert.equal(email,'person@example.test');
 assert.equal(f.challenges.get(actor.id).digest,createHash('sha256').update(token).digest('hex'));
 assert.doesNotMatch(JSON.stringify([...f.challenges.values()]),new RegExp(token));
 assert.equal(await contact.verifySteamContactEmail({...actor,id:uuid(3)},token,f.store),'invalid');
 assert.equal(await contact.verifySteamContactEmail({...actor,sessionId:uuid(3)},token,f.store),'invalid');
 assert.equal(await contact.verifySteamContactEmail(actor,token+'\n',f.store),'invalid');
 const results=await Promise.all([contact.verifySteamContactEmail(actor,token,f.store),contact.verifySteamContactEmail(actor,token,f.store)]);
 assert.deepEqual(results.sort(),['invalid','verified']);
 assert.equal(f.contacts.get(actor.id),email);
});

test('cooldown, expired token, changed address ownership and provider failure never imply verification',async()=>{
 const f=fixture();
 assert.equal(await contact.requestSteamContactEmail(actor,'other@example.test',f.store,f.send),'not-sent');
 assert.equal(await contact.requestSteamContactEmail(actor,'name@example.test',f.store,async()=>{throw Error('delivery failed');}),'unavailable');
 assert.equal(await contact.requestSteamContactEmail(actor,'name@example.test',f.store,f.send),'not-sent');
 f.advance(120_000);
 assert.equal(await contact.requestSteamContactEmail(actor,'name@example.test',f.store,f.send),'sent');
 const expired=f.sent.at(-1).token;
 f.advance(900_000);
 assert.equal(await contact.verifySteamContactEmail(actor,expired,f.store),'invalid');
 assert.equal(await contact.requestSteamContactEmail(actor,'name@example.test',f.store,f.send),'sent');
 f.owned.add('name@example.test');
 assert.equal(await contact.verifySteamContactEmail(actor,f.sent.at(-1).token,f.store),'invalid');
 assert.equal(f.contacts.size,0);
});

test('SQL source keeps proofs private and consumes the matching live challenge atomically',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261223135720_steam_contact_email.sql','utf8');
 assert.equal((sql.match(/enable row level security/g)??[]).length,2);
 assert.match(sql,/email text not null unique/);
 assert.match(sql,/pg_catalog\.pg_advisory_xact_lock\(pg_catalog\.hashtextextended\(normalized, 42813\)\)/);
 assert.equal((sql.match(/where s\.id=active_session and u\.id=actor/g)??[]).length,2);
 assert.match(sql,/where hub_internal\.steam_contact_email_challenges\.sent_at<=now\(\)-interval '2 minutes'/);
 assert.match(sql,/c\.user_id=actor and c\.session_id=active_session\s+and c\.token_digest=digest and c\.expires_at>now\(\) for update/);
 const verify=sql.slice(sql.indexOf('create function public.hub_verify'));
 assert.ok(verify.indexOf('insert into hub_internal.steam_contact_emails')<verify.indexOf('delete from hub_internal.steam_contact_email_challenges'));
 assert.match(sql,/from public, anon, authenticated, service_role;/);
 assert.match(sql,/hub_verify_steam_contact_email\(uuid,uuid,text\) to service_role;/);
 assert.doesNotMatch(sql,/update auth\.users|raise log|insert into hub_internal\.organizer_games/);
});
