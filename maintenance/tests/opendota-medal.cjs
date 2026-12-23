const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
function load(file,imports={}){
 const context={exports:{},fetch:()=>assert.fail('Unmocked network request'),AbortSignal,
  require:name=>Object.hasOwn(imports,name)?imports[name]:require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
 }).outputText,context);
 return context.exports;
}
const {readOpenDotaMedal}=load('lib/tournament/opendota-medal.server.ts',{
 'server-only':{},
});
const now=Date.parse('2026-12-23T12:00:00Z'),time='2026-12-22T10:00:00.000Z';
const steam='76561197960265729';
test('reads the newest dated OpenDota medal using the linked Steam account',async()=>{
 for(const [rank,tier,stars] of [[53,5,3],[80,8,0]]){
  const medal=await readOpenDotaMedal(steam,async(url,init)=>{
   assert.equal(url,'https://api.opendota.com/api/players/1/ratings');
   assert.equal(init.redirect,'error');
   assert.ok(init.signal instanceof AbortSignal);
   return Response.json([{rank_tier:15,time:'2020-01-01'}, {rank_tier:rank,time}]);
  },now);
  assert.deepEqual({...medal},{tier,stars,observedAt:time});
 }
});
test('omits absent, private, stale and invalid observations',async()=>{
 const good={rank_tier:53,time};
 for(const body of [[],{},[good,{rank_tier:0,time}],[null],[{...good,rank_tier:'53'}],
  [{...good,rank_tier:56}],[{...good,time:'2026-11-01'}],[{...good,time:'2099-01-01'}]]){
  assert.equal(await readOpenDotaMedal(steam,async()=>Response.json(body),now),null);
 }
});
test('Steam omitted or invalid makes no request and provider failures stay unavailable',async()=>{
 for(const id of [null,'1','76561197960265728','76561202255233023'])
  assert.equal(await readOpenDotaMedal(id,async()=>assert.fail('unexpected request'),now),null);
 assert.equal(await readOpenDotaMedal(steam,async()=>new Response(null,{status:429}),now),null);
 assert.equal(await readOpenDotaMedal(steam,async()=>{throw new DOMException('timeout','TimeoutError');},now),null);
});

test('supports valid Steam IDs above the 7656119 prefix',async()=>{
 const medal=await readOpenDotaMedal('76561201960265728',async(url)=>{
  assert.equal(url,'https://api.opendota.com/api/players/4000000000/ratings');
  return Response.json([{rank_tier:53,time}]);
 },now);
 assert.deepEqual({...medal},{tier:5,stars:3,observedAt:time});
});
