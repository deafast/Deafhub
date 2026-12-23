const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const {test}=require('node:test'),assert=require('node:assert/strict');
const tournament='00000000-0000-4000-8000-000000000001',actor='00000000-0000-4000-8000-000000000002';
const file='app/api/dota-match-import/route.ts';
function fixture({user=true,data=null,error=null}={}){
 const calls=[];
 const imports={
  'next/server':{NextResponse:{json:(data,options)=>Response.json(data,options)}},
  '@/lib/supabase/server':{createClient:async()=>({auth:{getUser:async()=>({data:{user:user?{id:actor}:null}})}})},
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:(name,params)=>{calls.push({name,params:{...params}});return {maybeSingle:async()=>({data,error})};}})},
 };
 const scope={exports:{},Object,require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
 const get=(search='tournament='+tournament+'&match=U1.0&actor=forged')=>scope.exports.GET({nextUrl:new URL('https://fixture.invalid/api/dota-match-import?'+search)});
 return {get,calls};
}
test('Dota import status uses the signed-in actor and returns only safe BO3 card status',async()=>{
 const data={captain:true,judge:false,roster_status:'ready',steam_id:'private-id',cards:[{matchId:'1234',map:1,status:'waiting',a:['private-id']}]};
 const f=fixture({data});
 const r=await f.get();
 assert.equal(r.status,200);
 assert.equal(r.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await r.json(),{captain:true,judge:false,roster_status:'ready',cards:[{matchId:'1234',map:1,status:'waiting'}]});
 assert.deepEqual(f.calls,[{name:'hub_dota_import_status',params:{tid:tournament,mid:'U1.0',actor}}]);
});
test('Dota import status guards guests, invalid matches, absent access and remote failures',async()=>{
 const guest=fixture({user:false});assert.equal((await guest.get()).status,401);assert.equal(guest.calls.length,0);
 const malformed=fixture();assert.equal((await malformed.get('tournament=wrong&match=U1.0')).status,400);assert.equal(malformed.calls.length,0);
 assert.equal((await fixture().get()).status,403);
 assert.equal((await fixture({error:{message:'private'}}).get()).status,503);
});
