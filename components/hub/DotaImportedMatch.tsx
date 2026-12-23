'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { DotaPlayerMetrics } from '@/lib/tournament/dota-import';
type MapStats={number:number;id:string;winner:'a'|'b';radiant:'a'|'b';duration:number;killsA:number|null;killsB:number|null;mvp:number|null;labels:string[];players:{side:'radiant'|'dire';hero:number|null;heroName?:string;kills:number|null;deaths:number|null;assists:number|null;items:(number|null)[];itemNames?: (string|null)[];metrics?:DotaPlayerMetrics}[]};
type Claim={id:string;number:number;status:'waiting'|'verified'|'review';reason:string;next:string;players:string[];mvp:number|null};
function inventory(player:MapStats['players'][number],ru:boolean){
 const items=player.items??[];
 const partial=items.length<6||items.some(item=>item==null);
 const names=items.map((item,i)=>item?(player.itemNames?.[i]||'#'+item):null).filter(Boolean);
 if(!names.length){
  if(partial)return ru?'Нет данных':'No data';
  return ru?'Нет предметов':'No items';
 }
 return names.join(', ')+(partial?(ru?' · данные неполные':' · incomplete data'):'');
}
type Data={maps:MapStats[];captain?:boolean;captainEntry?:string;judge?:boolean;closed?:boolean;bestOf?:number;series?:{status:string;a:number;b:number};claims?:Claim[]};
const endpoint='/api/dota-match-import';
const controls='min-h-11 rounded-lg border border-white/20 px-3 text-sm';
type Props={
 tournament:string;match:string;ru:boolean;teamA:string;teamB:string;manage?:boolean;refreshKey?:number;onFinalize?:(a:number,b:number)=>void;
};
const retryBackoff=30_000;
const maxTimerDelay=2_147_483_647;

export default function DotaImportedMatch(props:Props){
 const [open,setOpen]=useState(false);
 const {tournament,match,ru,manage}=props;
 return <details onToggle={e=>setOpen(e.currentTarget.open)} className="mt-3 border-t border-white/10 pt-2">
  <summary className="cursor-pointer text-sm text-primary">{ru?'Карты Dota 2 и статистика':'Dota 2 maps and stats'}</summary>
  {open&&<ImportedMaps key={JSON.stringify([tournament,match,Boolean(manage)])} {...props}/>}
 </details>;
}

function ImportedMaps({tournament,match,ru,teamA,teamB,manage=false,refreshKey,onFinalize}:Props){
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[id,setId]=useState('');
 const [reported,setReported]=useState(false),[subCount,setSubCount]=useState(1);
 const [loadError,setLoadError]=useState(false);
 const [retryAfter,setRetryAfter]=useState(0);
 const [retryDenied,setRetryDenied]=useState(false);
 const controller=useRef<AbortController|null>(null), posting=useRef(false);
 const text=(r:string,e:string)=>ru?r:e;
 const query=new URLSearchParams({tournament,match,...(manage?{manage:'1'}:{})}).toString();
 const load=useCallback(async(signal:AbortSignal)=>{
  if(signal.aborted)return;
  setLoadError(false);
  try{
   const r=await fetch(endpoint+'?'+query,{cache:'no-store',signal});
   if(r.status===401||r.status===403){
    if(!signal.aborted){setData(null);setError(r.status===401?'sign_in':'forbidden');}
    return;
   }
   if(!r.ok)throw Error('unavailable');
   const d=await r.json();if(!signal.aborted){setData(d);setError('');}
  }catch{if(!signal.aborted){setLoadError(true);setRetryAfter(Date.now()+retryBackoff);}}
 },[query]);
 useEffect(()=>{
  const abort=new AbortController();controller.current=abort;
  const start=setTimeout(()=>void load(abort.signal),0);
  return()=>{clearTimeout(start);abort.abort();if(controller.current===abort)controller.current=null;};
 },[load,refreshKey]);
 const post=useCallback(async(payload:Record<string,unknown>,report=false)=>{
  if(posting.current)return false;
  const abort=controller.current;if(!abort||abort.signal.aborted)return false;
  posting.current=true;setBusy(true);setError('');
  try{
   const r=await fetch(report?'/api/tournament-results':endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(report?payload:{...payload,tournament,match}),signal:abort.signal});
   if(abort.signal.aborted)return false;
   if(!r.ok){
    if(payload.action==='retry'&&(r.status===401||r.status===403))setRetryDenied(true);
    const d=await r.json();
    throw Error(d.error??'unavailable');
   }
   await load(abort.signal);
   return !abort.signal.aborted;
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'unavailable');return false;}
  finally{
   posting.current=false;
   if(controller.current){
    if(payload.action==='retry'&&!abort.signal.aborted)setRetryAfter(Date.now()+retryBackoff);
    setBusy(false);
   }
  }
 },[load,tournament,match]);
 const waiting=!data?.closed&&(data?.captain||data?.judge)?data.claims?.find(x=>x.status==='waiting'):undefined;
 const nextAttempt=Date.parse(waiting?.next??'');
 useEffect(()=>{
  if(!waiting||busy||retryDenied||(!loadError&&!Number.isFinite(nextAttempt)))return;
  const due=Math.max(Date.now()+3000,loadError?0:nextAttempt+1000,retryAfter);
  let timer:ReturnType<typeof setTimeout>;
  function schedule(){
   timer=setTimeout(()=>{
    if(Date.now()<due)schedule();
    else if(loadError){
     const request=controller.current;
     if(request)void load(request.signal);
    }else if(waiting)void post({action:'retry',id:waiting.id});
   },Math.min(maxTimerDelay,Math.max(0,due-Date.now())));
  }
  schedule();
  return()=>clearTimeout(timer);
 },[waiting,busy,loadError,nextAttempt,load,post,retryAfter,retryDenied]);
 async function claim(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const values=new FormData(event.currentTarget);
  const replacements=Array.from({length:subCount},(_,i)=>({team:values.get('team_'+i),outgoing:String(values.get('outgoing_'+i)??'').trim(),incoming:String(values.get('incoming_'+i)??'').trim(),reason:String(values.get('sub_reason_'+i)??'')})).filter(s=>s.outgoing||s.incoming||s.reason);
  if(await post({action:'claim',id:id.trim(),map:data?.claims?.find(c=>c.id===id.trim()&&c.status==='review')?.number??(data?.claims?.length??0)+1,replacements}))setId('');
 }
 const series=data?.series, ready=series?.status==='finished';
 const errors:Record<string,string>={
  missing_steam:text('У участника состава не привязан Steam.','A roster member has no linked Steam account.'),
  schedule_first:text('Сначала назначьте время матча.','Schedule this match first.'),
  already_used:text('Этот Match ID или номер карты уже занят.','This Match ID or map slot is already claimed.'),
  invalid:text('Проверьте Match ID и поля замены.','Check the Match ID and substitution fields.'),
  forbidden:text('Для этого действия нет доступа.','This action is not available to your role.'),
  sign_in:text('Войдите снова, чтобы продолжить импорт.','Sign in again to continue importing.'),
  map_order:text('Сначала закончите предыдущую карту.','Finish processing the preceding map first.'),
  roster_mismatch:text('Состав или замена не совпадают.','Roster or replacement does not match.'),
 };
 return <div className="mt-3 space-y-3">
   {error&&<p role="alert" className="text-sm text-red-300">{errors[error]??text('Не удалось выполнить действие. Повторите попытку.','Could not complete the action. Try again.')}</p>}
   {loadError&&<div className="space-y-2">
    <p role="alert" className="text-sm text-red-300">{text('Не удалось загрузить статистику карт.','Could not load map statistics.')}</p>
    <button className={controls} type="button" disabled={busy} onClick={()=>{
     const request=controller.current;
     if(request)void load(request.signal);
    }}>{text('Повторить загрузку','Retry loading')}</button>
   </div>}
   {!data&&!error&&!loadError&&<p role="status">{text('Загрузка…','Loading…')}</p>}
   {data&&!data.maps.length&&<p className="text-sm text-white/60">{text('Подтверждённой статистики по картам пока нет.','No confirmed map statistics yet.')}</p>}
   {data?.maps.map(map=>{
    const rampages = map.players.flatMap((player, index) => {
     const count = player.metrics?.rampages;
     return typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? [{ index, count }] : [];
    });
    return <section key={map.id} className="space-y-2 rounded-xl border border-white/10 p-3">
    <h4 className="font-semibold">{text('Карта','Map')} {map.number} · {text('Победитель','Winner')}: {map.winner==='a'?teamA:teamB}</h4>
    <p className="text-sm break-words">{text('Убийства на карте','Map kills')}: {teamA} ({map.radiant==='a'?'Radiant':'Dire'}) {map.killsA??'—'}:{map.killsB??'—'} {teamB} ({map.radiant==='a'?'Dire':'Radiant'})</p>
    <p className="text-sm text-white/60">Match ID {map.id} · {Math.floor(map.duration/60)}:{String(map.duration%60).padStart(2,'0')}</p>
    {map.mvp!==null&&<p className="text-primary">MVP DeafHub: {map.labels[map.mvp]||text('Игрок карты','Map player')}</p>}
    {rampages.length > 0 && <div className="text-sm [overflow-wrap:anywhere]">
     <h5 className="font-semibold">{text('Rampage за карту','Rampages on this map')}</h5>
     <ul>{rampages.map(({index,count})=><li key={index}>{map.labels[index] || text('Игрок','Player')+' '+(index+1)} · ×{count}</li>)}</ul>
    </div>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
     <thead><tr><th scope="col">{text('Игрок','Player')}</th><th scope="col">{text('Сторона','Side')}</th><th scope="col">{text('Герой','Hero')}</th><th scope="col">K/D/A</th><th scope="col">{text('Предметы','Items')}</th></tr></thead>
     <tbody>{map.players.map((p,i)=><tr key={i}><td>{map.labels[i]||text('Игрок','Player')}</td><td>{p.side==='radiant'?'Radiant':'Dire'}</td><td>{p.heroName??p.hero??'—'}</td><td>{[p.kills,p.deaths,p.assists].map(v=>v??'—').join('/')}</td><td>{inventory(p,ru)}</td></tr>)}</tbody>
    </table></div>
    <details className="min-w-0">
     <summary className="min-h-11 cursor-pointer py-3 text-sm text-primary focus-visible:outline-2">{text('Экономика и урон','Economy and damage')}</summary>
     <ul className="grid gap-3 sm:grid-cols-2">
      {map.players.map((player,i)=><li key={i} className="min-w-0 rounded-lg border border-white/10 p-2 text-sm [overflow-wrap:anywhere]">
       <p className="font-semibold">{map.labels[i]||text('Игрок','Player')+' '+(i+1)}</p>
       <dl>
        {([
         ['GPM',player.metrics?.gpm],
         ['XPM',player.metrics?.xpm],
         [text('Стоимость','Net worth'),player.metrics?.netWorth],
         [text('Урон героям','Hero damage'),player.metrics?.heroDamage],
         [text('Урон башням','Tower damage'),player.metrics?.towerDamage],
        ] as const).map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-x-2">
         <dt>{label}</dt><dd>{value??'—'}</dd>
        </div>)}
       </dl>
      </li>)}
     </ul>
    </details>
    </section>;
   })}
   {waiting&&!loadError&&!retryDenied&&<div className="flex flex-wrap items-center gap-2">
    <p role="status" className="text-sm text-white/60">{Number.isFinite(nextAttempt)
     ?text('Ожидаем статистику. Проверим автоматически.','Waiting for statistics. We’ll check automatically.')
     :text('Время следующей проверки неизвестно. Проверьте вручную.','The next check time is unavailable. Check manually.')}</p>
    <button className={controls} type="button" disabled={busy} onClick={()=>void post({action:'retry',id:waiting.id})}>{text('Проверить статистику','Check statistics')}</button>
   </div>}
   {data?.claims?.map(c=><div key={c.id} className="flex flex-wrap items-center gap-2 text-sm"><span>{text('Карта','Map')} {c.number} · {c.id} · {c.status==='verified'?text('Состав и итог сверены','Roster and result verified'):c.status==='waiting'?text('Ожидаем статистику','Waiting for statistics'):text('Требуется проверка судьёй','Review required')}</span>
    {data.judge&&c.status==='review'&&!data.closed&&<button className={controls} type="button" disabled={busy} onClick={()=>void post({action:'discard',id:c.id})}>{text('Снять заявку на импорт','Release map slot')}</button>}
    {data.judge&&c.status==='verified'&&<label>MVP DeafHub <select className={controls} disabled={busy} value={c.mvp??''} onChange={e=>{if(e.target.value!=='')void post({action:'mvp',id:c.id,player:Number(e.target.value)});}}>
     <option value="">{text('Не выбран','Not selected')}</option>
     {c.players.map((label,i)=><option value={i} key={i}>{label||text('Игрок','Player')+' '+(i+1)}</option>)}
    </select></label>}
   </div>)}
   {!data?.closed&&ready&&<div className="flex flex-wrap items-center gap-2">
    <span>{text('Счёт серии','Series score')}: {series.a}:{series.b}</span>
    {data?.captainEntry&&<button type="button" className={controls} disabled={busy||reported} onClick={()=>void post({
     action:'submit',tournament_id:tournament,match_id:match,entry_id:data.captainEntry,result:{kind:'played',a:series.a,b:series.b},
     evidence:'OpenDota Match IDs: '+(data.claims??[]).map(x=>x.id).join(', '),
    },true).then(success=>{if(success)setReported(true);})}>{reported?text('Протокол подан','Report submitted'):text('Подать счёт в протокол','Submit series report')}</button>}
    {onFinalize&&<button type="button" className={controls} disabled={busy} onClick={()=>onFinalize(series.a,series.b)}>{text('Подтвердить счёт и опубликовать','Confirm score and publish')}</button>}
   </div>}
   {data&&(data.captain||data.judge)&&!data.closed&&!ready&&(!data.claims?.some(x=>x.status!=='verified')||(data.judge&&data.claims.some(x=>x.status==='review')))&&<form className="space-y-2" onSubmit={claim}>
    <label className="block">Dota Match ID <input value={id} onChange={e=>setId(e.target.value)} inputMode="numeric" pattern="[0-9]{1,19}" required className={controls}/></label>
    {data.judge&&<details><summary>{text('Утверждённые замены','Approved substitutions')}</summary>{Array.from({length:subCount},(_,i)=><div key={i} className="flex flex-wrap gap-2">
     <label>{text('Команда','Team')} <select name={'team_'+i} className={controls}><option value="a">{teamA}</option><option value="b">{teamB}</option></select></label>
     <label>{text('Выбыл, Steam ID','Outgoing Steam ID')} <input name={'outgoing_'+i} inputMode="numeric" className={controls}/></label>
     <label>{text('Замена, Steam ID','Incoming Steam ID')} <input name={'incoming_'+i} inputMode="numeric" className={controls}/></label>
     <label>{text('Причина','Reason')} <input name={'sub_reason_'+i} maxLength={200} className={controls}/></label>
    </div>)}{subCount<10&&<button type="button" className={controls} onClick={()=>setSubCount(n=>n+1)}>{text('Добавить замену','Add substitution')}</button>}</details>}
    <button className={controls} disabled={busy}>{text('Загрузить из Dota 2','Import from Dota 2')}</button>
   </form>}
 </div>;
}
