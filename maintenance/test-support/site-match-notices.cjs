const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(path, imports={}){
 const scope={exports:{},require:name=>imports[name]??require(name)};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,scope);
 return scope.exports;
}
const planner=load('lib/tournament/match-notices.ts');
const site=load('lib/tournament/site-match-notices.ts',{'./match-notices':planner,'../retired-dota-test':load('lib/retired-dota-test.ts')});
const at='2026-12-19T17:00:00Z', now=Date.parse(at);
const sides=[{id:'a',name:'QA Aurora',admission:'approved',playerIds:['player']},{id:'b',name:'QA Vector',admission:'approved',playerIds:['opponent']}];
const live={tournamentId:'qa-cup',matchId:'live',status:'live',scheduledAt:at,actualStartedAt:at,sides};
const soon={...live,matchId:'soon',status:'scheduled',scheduledAt:'2026-12-19T17:30:00Z',actualStartedAt:null};
module.exports={fixtures:[live,live,soon,soon],now,...site};
