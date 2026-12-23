'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient} from '@/lib/supabase/client';

type Draft = {id:string;title:string;rules:string;starts_at:string;roster_size?:number;revision?:number};
type Save = {draft_request:string;draft_title:string;draft_rules:string;draft_start:string}
 & ({draft_roster:number}|{draft_id:string|null;expected_revision:number|null});
type EditCs2 = {draft_id:string;expected_revision:number;draft_roster:number}
 & Pick<Save,'draft_request'|'draft_title'|'draft_rules'|'draft_start'>;
type Pending = {type:'save';values:Save}|{type:'edit';values:EditCs2}|{type:'publish';draft:Draft}|{type:'catalog'};
type Feedback = 'saved'|'published'|'unavailable'|'denied'|'invalid'|'unknown'|'catalog'|'changed'|null;
type Client = NonNullable<ReturnType<typeof createClient>>;
const field='block min-h-11 w-full rounded-lg border border-white/15 bg-background p-2';
const button='min-h-11 rounded-lg border border-white/15 px-3 text-primary disabled:opacity-50';

function localInputDate(iso:string){
 const date=new Date(iso);
 date.setMinutes(date.getMinutes()-date.getTimezoneOffset());
 return date.toISOString().slice(0,19);
}

export default function Cs2TournamentDrafts({ru,onPublished,game='cs2'}:
 {ru:boolean;onPublished:()=>Promise<void>;game?:'cs2'|'fc'}){
 const [drafts,setDrafts]=useState<Draft[]|null>(null);
 const [editing,setEditing]=useState<Draft|null>(null);
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState<Feedback>(null);
 const [recovery,setRecovery]=useState<Pending|null>(null);
 const pending=useRef<Pending|null>(null),working=useRef(false),active=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const text=(r:string,e:string)=>ru?r:e;
 const fc=game==='fc',gameLabel=fc?'EA Sports FC':'CS2';

 function mark(value:Pending|null){
  pending.current=value;
  setRecovery(value);
 }

 function failed(code:string|undefined,status:number){
  if(status===401||code==='42501'){
   setDrafts(null);
   setEditing(null);
   mark(null);
   setFeedback('denied');
  }else if(code==='22023'){
   mark(null);
   setFeedback('invalid');
  }else if(code==='PGRST202'||code==='42883'){
   mark(null);
   setFeedback('unavailable');
  }else if(code==='40001'){
   setDrafts(null);
   mark(null);
   setFeedback('changed');
  }else{
   setFeedback('unknown');
  }
 }

 async function run(task:(client:Client)=>Promise<void>){
  if(!active.current||working.current)return;
  working.current=true;
  setBusy(true);
  try{
   const client=createClient();
   if(client)await task(client);
   else setFeedback('unavailable');
  }catch{
   if(active.current)setFeedback(pending.current?.type==='catalog'?'catalog':pending.current?'unknown':'unavailable');
  }finally{
   working.current=false;
   if(active.current)setBusy(false);
  }
 }

 async function list(client:Client){
  let response=await client.rpc(fc?'hub_list_fc_drafts':'hub_list_cs2_drafts_versioned');
  if(!fc&&(response.error?.code==='PGRST202'||response.error?.code==='42883'))
   response=await client.rpc('hub_list_cs2_drafts');
  if(!active.current)return false;
  if(response.error){
   if(response.status===401||response.error.code==='42501')failed(response.error.code,response.status);
   else setFeedback('unavailable');
   return false;
  }
  if(!Array.isArray(response.data)){setFeedback('unavailable');return false;}
  setDrafts(response.data);
  return true;
 }

 async function refreshCatalog(){
  try{
   await onPublished();
  }catch(e){
   if(active.current&&e instanceof Error&&e.message==='Sign in required')failed(undefined,401);
   else throw e;
   return;
  }
  if(active.current){
   mark(null);
   setFeedback('published');
  }
 }

 async function perform(client:Client,operation:Pending){
  if(operation.type==='catalog'){await refreshCatalog();return;}
  setFeedback(null);
  const response=operation.type==='edit'
   ?await client.rpc('hub_edit_cs2_draft',operation.values)
   :operation.type==='save'
   ?await client.rpc(`hub_save_${game}_draft`,operation.values)
   :await client.rpc(!fc&&operation.draft.revision!==undefined?'hub_publish_cs2_draft_versioned':`hub_publish_${game}_draft`,fc||operation.draft.revision!==undefined
    ?{draft_id:operation.draft.id,expected_revision:operation.draft.revision}
    :{draft_id:operation.draft.id});
  if(!active.current)return;
  if(response.error){failed(response.error.code,response.status);return;}
  if(typeof response.data!=='string'||!response.data){setFeedback('unknown');return;}
  if(operation.type==='save'||operation.type==='edit'){
   const {draft_title,draft_rules,draft_start}=operation.values;
   const draft:Draft={id:response.data,title:draft_title,rules:draft_rules,starts_at:draft_start,
    ...(operation.type==='edit'?{roster_size:operation.values.draft_roster,revision:operation.values.expected_revision+1}
     :'draft_roster' in operation.values
     ?{roster_size:operation.values.draft_roster}
     :{revision:(operation.values.expected_revision??0)+1})};
   setDrafts(value=>[draft,...(value??[]).filter(item=>item.id!==draft.id)]);
   setEditing(null);
   mark(null);
   setFeedback('saved');
   if(!fc&&operation.type==='save'){
    try { await list(client); } catch { /* The saved draft remains available for a later list refresh. */ }
    if(active.current)setFeedback(value=>value==='denied'?value:'saved');
   }
  }else{
   setDrafts(value=>value?.filter(item=>item.id!==operation.draft.id)??null);
   mark({type:'catalog'});
   setFeedback('catalog');
   await refreshCatalog();
  }
 }

 function start(operation:Pending){
  if(pending.current||working.current)return;
  void run(async client=>{
   mark(operation);
   await perform(client,operation);
  });
 }

 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending.current||working.current
    ||(editing&&!drafts?.some(d=>d.id===editing.id&&d.revision===editing.revision)))return;
  const form=new FormData(event.currentTarget);
  const title=String(form.get('title')??'').trim();
  const rules=String(form.get('rules')??'');
  const startsAt=new Date(String(form.get('starts_at')??''));
  const roster=fc?1:Number(form.get('roster_size'));
  if(title.length<3||title.length>100||rules.length<20||rules.length>12000
    ||!Number.isFinite(startsAt.getTime())||startsAt.getTime()<=Date.now()||!Number.isInteger(roster)||roster<1||roster>10){
   setFeedback('invalid');return;
  }
  const fields={draft_request:crypto.randomUUID(),draft_title:title,draft_rules:rules,draft_start:startsAt.toISOString()};
  if(!fc&&editing?.revision!==undefined){
   start({type:'edit',values:{...fields,draft_id:editing.id,expected_revision:editing.revision,draft_roster:roster}});
   return;
  }
  start({type:'save',values:fc
   ?{...fields,draft_id:editing?.id??null,expected_revision:editing?.revision??null}
   :{...fields,draft_roster:roster}});
 }

 const messages:Record<Exclude<Feedback,null>,string>={
  saved:text('Черновик сохранён. Регистрация пока не открыта.','Draft saved. Registration is still closed.'),
  published:text('Регистрация открыта. Турнир появился в каталоге.','Registration opened. The tournament is in the catalog.'),
  unavailable:text(`Черновики ${gameLabel} сейчас недоступны.`,`${gameLabel} drafts are currently unavailable.`),
  denied:text(`Нет доступа к черновикам ${gameLabel}. Проверьте сессию и роль.`,`${gameLabel} draft access is unavailable. Check your session and role.`),
  invalid:fc?text('Проверьте название, регламент и время начала.','Check the title, rules and start time.')
   :text('Проверьте название, регламент, размер состава и время начала.','Check the title, rules, roster size and start time.'),
  unknown:text('Результат действия не подтверждён. Можно повторить тот же запрос без создания дубля.','The result could not be confirmed. You can retry the same request without creating a duplicate.'),
  catalog:text('Регистрация открыта, но каталог ещё не обновился.','Registration opened, but the catalog could not be refreshed yet.'),
  changed:text('Черновик изменился. Загрузите список и откройте нужную версию.','The draft changed. Reload the list and open the current version.'),
 };

 return <details className="space-y-3 rounded-xl border border-white/10 p-4">
  <summary className="min-h-11 cursor-pointer font-bold">{text(`Черновики турниров ${gameLabel}`,`${gameLabel} tournament drafts`)}</summary>
  <p>{text('Черновик виден только вам. Регистрация откроется после отдельного действия.','Only you can see your draft. Open registration with a separate action.')}</p>
  <form key={editing?`${editing.id}:${editing.revision}`:'new'} className="space-y-3" onSubmit={save}>
   <label>{text('Название','Title')}<input className={field} name="title" minLength={3} maxLength={100} required defaultValue={editing?.title}/></label>
   <label>{text('Начало (ваше местное время)','Start (your local time)')}<input className={field} type="datetime-local" name="starts_at" step={fc||editing?1:undefined} required defaultValue={editing?localInputDate(editing.starts_at):undefined}/></label>
   {fc?<p>{text('Индивидуальный формат · 1 игрок','Individual format · 1 player')}</p>
   :<label>{text('Игроков в составе','Roster size')}<input className={field} type="number" name="roster_size" min={1} max={10} defaultValue={editing?.roster_size??5} required/></label>}
   <label>{text('Регламент, критерии участия и контакт организатора','Rules, eligibility and organizer contact')}<textarea className={field} name="rules" minLength={20} maxLength={12000} required defaultValue={editing?.rules}/></label>
   <button className={button} disabled={busy||recovery!==null||Boolean(editing&&!drafts?.some(d=>d.id===editing.id&&d.revision===editing.revision))}>{editing?text('Сохранить изменения','Save changes'):text(`Сохранить черновик ${gameLabel}`,`Save ${gameLabel} draft`)}</button>
   {editing&&<button type="button" className={button} disabled={busy||recovery!==null} onClick={()=>setEditing(null)}>{text('Отменить редактирование','Cancel editing')}</button>}
  </form>
  <button type="button" className={button} disabled={busy||recovery!==null} onClick={()=>void run(async client=>{
   setFeedback(null);
   await list(client);
  })}>{text('Загрузить сохранённые черновики','Load saved drafts')}</button>
  {recovery&&!busy&&<button type="button" className={button} onClick={()=>void run(client=>perform(client,recovery))}>
   {recovery.type==='catalog'?text('Обновить каталог','Refresh catalog'):text('Повторить запрос','Retry request')}
  </button>}
  <p role="status">{busy?text('Обработка…','Working…'):feedback?messages[feedback]:drafts?.length===0?text('Сохранённых черновиков нет.','No saved drafts.'):''}</p>
  {drafts?.map(draft=><section key={draft.id} className="space-y-2 border-t border-white/10 pt-3">
   <h4 className="break-words font-bold">{draft.title}</h4>
   <p>{new Date(draft.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'})} UTC · {gameLabel} · {fc?'1×1':`${draft.roster_size}×${draft.roster_size}`}</p>
   <p className="whitespace-pre-wrap break-words">{draft.rules}</p>
   {draft.revision!==undefined&&<button type="button" className={button} disabled={busy||recovery!==null} onClick={()=>setEditing(draft)}>{text('Редактировать черновик','Edit draft')}</button>}
   <button type="button" className={button} disabled={busy||recovery!==null||editing?.id===draft.id} onClick={()=>start({type:'publish',draft})}>{text('Открыть регистрацию','Open registration')}</button>
  </section>)}
 </details>;
}
