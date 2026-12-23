const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const exportsObject={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../../lib/steam/onboarding-path.ts'),'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS},
}).outputText,{exports:exportsObject,URL});
module.exports=exportsObject;
