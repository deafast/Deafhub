const {readFileSync}=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),test=require('node:test'),assert=require('node:assert/strict');
const React=require('react'),{create,act}=require('react-test-renderer'),{renderToStaticMarkup}=require('react-dom/server');
global.IS_REACT_ACT_ENVIRONMENT=true;
function fixture({reduced=false,dirtyStorage=false,seen=false}={}){
 const listeners=new Set(),timers=new Map();
 let writes=0,images=0;
 const media={matches:reduced,addEventListener:(_event,callback)=>listeners.add(callback),removeEventListener:(_event,callback)=>listeners.delete(callback)};
 const scope={exports:{},window:{matchMedia:()=>media},sessionStorage:{
  getItem(){if(dirtyStorage)throw Error('Storage denied');return seen?'true':null;},
  setItem(){writes++;seen=true;},
 },Image:class{constructor(){images++;}},
 setTimeout:(callback,delay)=>{timers.set(callback,delay);return callback;},clearTimeout:timer=>timers.delete(timer),
 require:name=>name.endsWith('.css')?{intro:'brand-intro'}:require(name)};
 vm.runInNewContext(ts.transpileModule(readFileSync('components/shared/PreloaderV8.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,scope);
 const element=(home=true)=>React.createElement(scope.exports.default,{home},React.createElement('img',{src:'/branding/approved-2026-10-28/dh.png',alt:'DH'}));
 return {element,listeners,timers,images:()=>images,writes:()=>writes,change:matches=>{media.matches=matches;for(const listener of listeners)listener();}};
}

test('first server render includes the existing logo without an overlay or another focus stop',()=>{
 const f=fixture();
 const markup=renderToStaticMarkup(React.createElement('a',{href:'/'},f.element()));
 assert.match(markup,/href="\/"/);
 assert.match(markup,/alt="DH"/);
 assert.doesNotMatch(markup,/data-brand-intro|<button|<script|tabindex|preloader\//i);
 assert.equal(f.writes(),0);
});

for(const mode of ['reduced','direct-link','storage-blocked','seen'])test(`brand reveal is skipped when ${mode}`,async t=>{
 const f=fixture({reduced:mode==='reduced',dirtyStorage:mode==='storage-blocked',seen:mode==='seen'});
 let tree;
 await act(async()=>{tree=create(f.element(mode!=='direct-link'));});
 t.after(async()=>act(async()=>tree.unmount()));
 assert.equal(tree.root.findByType('span').props['data-brand-intro'],undefined);
 assert.equal(tree.root.findByType('img').props.alt,'DH');
 assert.equal(f.images(),0);
 assert.equal(f.timers.size,0);
 assert.equal(f.listeners.size,0);
 assert.equal(f.writes(),0);
});

test('first home visit reveals only the existing logo for 180 ms regardless of asset loading',async t=>{
 const f=fixture();
 let tree;
 await act(async()=>{tree=create(f.element());});
 t.after(async()=>act(async()=>tree.unmount()));
 assert.equal(tree.root.findByType('span').props['data-brand-intro'],'');
 const logo=tree.root.findByType('img');
 assert.equal(f.images(),0);
 assert.equal(f.writes(),1);
 assert.deepEqual([...f.timers.values()],[180]);
 assert.equal(tree.root.findAllByType('button').length,0);
 await act(async()=>{const timer=[...f.timers.keys()][0];f.timers.delete(timer);timer();});
 assert.equal(tree.root.findByType('span').props['data-brand-intro'],undefined);
 assert.equal(tree.root.findByType('img'),logo);
});

test('enabling reduced motion dismisses the reveal and leaving home cleans up',async t=>{
 const f=fixture();
 let tree;
 await act(async()=>{tree=create(f.element());});
 t.after(async()=>act(async()=>tree.unmount()));
 await act(async()=>f.change(true));
 assert.equal(tree.root.findByType('span').props['data-brand-intro'],undefined);
 await act(async()=>tree.update(f.element(false)));
 assert.equal(f.listeners.size,0);
 assert.equal(f.timers.size,0);
 await act(async()=>{f.change(false);tree.update(f.element());});
 assert.equal(tree.root.findByType('span').props['data-brand-intro'],undefined);
 assert.equal(f.writes(),1);
});
