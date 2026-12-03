import 'server-only';

type Catalog={heroes:Record<string,string>;items:Record<string,string>};
let cache:{until:number;value:Promise<Catalog>}|undefined;
const allowed=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=100;
async function dictionary(path:'heroes'|'item_ids') {
 try {
  const res=await fetch('https://api.opendota.com/api/constants/'+path,{redirect:'error',signal:AbortSignal.timeout(2800),cache:'no-store'});
  if(!res.ok||!res.body)return {};
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let length=0,body='';
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>1_000_000){await reader.cancel();return {};}
   body+=decoder.decode(value,{stream:true});
  }
  const value:unknown=JSON.parse(body+decoder.decode());
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).flatMap(([id,entry])=>{
   if(!/^[0-9]{1,9}$/.test(id))return [];
   const name=path==='heroes'?entry?.localized_name:typeof entry==='string'?entry.replaceAll('_',' '):null;
   return allowed(name)?[[id,name]]:[];
  })) as Record<string,string>;
 }catch{return {};}
}
export function dotaCatalog() {
 if(cache&&cache.until>Date.now())return cache.value;
 const value=Promise.all([dictionary('heroes'),dictionary('item_ids')]).then(([heroes,items])=>{
  if(cache?.value===value&&(!Object.keys(heroes).length||!Object.keys(items).length))cache.until=Date.now()+60_000;
  return {heroes,items};
 });
 cache={until:Date.now()+86400000,value};
 return value;
}
