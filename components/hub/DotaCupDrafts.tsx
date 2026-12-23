'use client';
import {useEffect,useRef,useState,type FormEvent,type Ref} from 'react';
import {createClient} from '@/lib/supabase/client';

type Draft={id:string;title:string;rules:string;starts_at:string};
type Client=NonNullable<ReturnType<typeof createClient>>;
type Pending={kind:'draft-unknown'}|{kind:'publish';draftId:string;confirmed:boolean};
type Message='draft-saved'|'draft-unknown'|'published'|'publish-unknown'|'empty'|'unavailable'|'invalid-date'|'denied'|'signed-out';

export default function DotaCupDrafts({ru,onPublished,detailsRef,id}:{ru:boolean;onPublished:()=>Promise<void>;detailsRef:Ref<HTMLDetailsElement>;id:string}){
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState<Message|null>(null);
 const active=useRef(false),working=useRef(false);
 const pending=useRef<Pending|null>(null);
 const [needsRefresh,setNeedsRefresh]=useState(false);
 const text=(r:string,e:string)=>ru?r:e;
 const field='block min-h-11 w-full rounded-lg border border-white/15 bg-background p-2';
 const button='min-h-11 rounded-lg border border-white/15 px-3 text-primary disabled:opacity-50';
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 function markPending(value:Pending|null){
  pending.current=value;
  setNeedsRefresh(value!==null);
 }
 function expire(){
  setDrafts([]);
  markPending(null);
  setMessage('signed-out');
 }
 function showRpcDenial(response:{status?:number;error?:{code?:string;message?:string}|null}){
  if(response.status===401){expire();return true;}
  if(response.error?.code==='42501'||response.error?.code==='23514'||response.error?.message==='Future start required'){
   setMessage('denied');
   return true;
  }
  return false;
 }

 async function run(task:(client:Client)=>Promise<void>){
  if(!active.current||working.current)return;
  working.current=true;
  setBusy(true);
  try{
   const client=createClient();
   if(!client){setMessage('unavailable');return;}
   await task(client);
  }catch(e){
   if(active.current){
    if(e instanceof Error&&e.message==='Sign in required')expire();
    else if(!pending.current)setMessage('unavailable');
   }
  }finally{
   working.current=false;
   if(active.current)setBusy(false);
  }
 }

 async function refreshPending(client:Client){
  const operation=pending.current;
  if(!operation)return;
  let confirmed=operation.kind==='publish'&&operation.confirmed;
  if(operation.kind==='publish'&&!confirmed){
   const lookup=await client.from('hub_dota_cup_drafts').select('tournament_id').eq('id',operation.draftId).maybeSingle();
   if(!active.current)return;
   if(lookup.status===401){expire();return;}
   if(lookup.error)throw lookup.error;
   confirmed=Boolean(lookup.data?.tournament_id);
   if(confirmed)markPending({...operation,confirmed:true});
  }
  const updated=await readDrafts(client);
  if(!updated)return;
  if(operation.kind==='publish'){
   await onPublished();
   if(!active.current)return;
  }
  setDrafts(updated);
  setMessage(operation.kind==='draft-unknown'?'draft-unknown':confirmed?'published':'publish-unknown');
  markPending(null);
 }

 async function readDrafts(client:Client){
  const response=await client.from('hub_dota_cup_drafts').select('id,title,rules,starts_at').is('tournament_id',null).order('created_at',{ascending:false}).limit(100);
  if(!active.current)return null;
  if(response.status===401){expire();return null;}
  if(response.error)throw response.error;
  return response.data??[];
 }

 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending.current||working.current||message==='signed-out')return;
  const values=new FormData(event.currentTarget);
  const title=String(values.get('title')),rules=String(values.get('rules'));
  const start=new Date(String(values.get('starts_at'))+'Z');
  if(!Number.isFinite(start.getTime())){setMessage('invalid-date');return;}
  const starts_at=start.toISOString();
  void run(async client=>{
   setMessage(null);
   try{
    const response=await client.rpc('hub_save_dota_cup_draft',{draft_title:title,draft_rules:rules,draft_start:starts_at});
    if(!active.current)return;
    if(showRpcDenial(response))return;
    if(!response.error&&typeof response.data==='string'&&response.data){
     const id=response.data;
     setDrafts(previous=>[{id,title,rules,starts_at},...previous.filter(draft=>draft.id!==id)]);
     setMessage('draft-saved');
     return;
    }
   }catch{if(!active.current)return;}
   markPending({kind:'draft-unknown'});
   setMessage('draft-unknown');
   await refreshPending(client);
  });
 }

 function publish(draftId:string){
  if(pending.current||working.current||message==='signed-out')return;
  void run(async client=>{
   setMessage(null);
   let confirmed=false;
   try{
    const response=await client.rpc('hub_publish_dota_cup_draft',{draft_id:draftId});
    if(!active.current)return;
    if(showRpcDenial(response))return;
    confirmed=!response.error&&typeof response.data==='string'&&Boolean(response.data);
   }catch{if(!active.current)return;}
   markPending({kind:'publish',draftId,confirmed});
   if(!confirmed){
    setMessage('publish-unknown');
    await refreshPending(client);
    return;
   }
   setDrafts(previous=>previous.filter(value=>value.id!==draftId));
   setMessage('published');
   await onPublished();
   if(active.current)markPending(null);
  });
 }

 function refresh(){
  void run(async client=>{
   if(pending.current){await refreshPending(client);return;}
   const updated=await readDrafts(client);
   if(!updated)return;
   setDrafts(updated);
   setMessage(previous=>previous==='draft-unknown'||previous==='publish-unknown'?previous:updated.length?null:'empty');
  });
 }
 let feedback='';
 switch(message){
  case 'draft-saved': feedback=text('Черновик сохранён. Проверьте название, время и правила перед публикацией.','Draft saved. Check the title, time and rules before publishing.');break;
  case 'draft-unknown': feedback=text('Не удалось подтвердить сохранение черновика. Проверьте список перед повторной отправкой.','Could not confirm that the draft was saved. Check the list before submitting again.');break;
  case 'published': feedback=needsRefresh
   ?text('Кубок опубликован, но каталог ещё не обновился. Повторите обновление.','Cup published, but the catalog could not be refreshed yet. Retry the refresh.')
   :text('Кубок опубликован. Проверьте текущий статус регистрации в каталоге.','Cup published. Check the current registration status in the catalog.');break;
  case 'publish-unknown': feedback=text('Не удалось подтвердить публикацию. Проверьте черновики и каталог перед повтором.','Could not confirm publication. Check the drafts and catalog before trying again.');break;
  case 'empty': feedback=text('Сохранённых черновиков нет.','No saved drafts.');break;
  case 'invalid-date': feedback=text('Проверьте дату и время UTC.','Check the date and time in UTC.');break;
  case 'denied': feedback=text('Проверьте доступ к кубкам Dota 2 и убедитесь, что время начала ещё не прошло.','Check your access to Dota 2 cups and make sure the start time is in the future.');break;
  case 'signed-out': feedback=text('Войдите снова, чтобы открыть черновики.','Sign in again to view drafts.');break;
  case 'unavailable': feedback=text('Не удалось обновить черновики. Попробуйте ещё раз.','Could not refresh drafts. Try again.');break;
 }
 const actionsDisabled=busy||needsRefresh||message==='signed-out';
 return <details aria-busy={busy} ref={detailsRef} id={id} className="space-y-3 rounded-xl border border-white/10 p-4">
  <summary className="min-h-11 cursor-pointer font-bold">{text('Черновики кубков Dota 2 5×5','Dota 2 5v5 cup drafts')}</summary>
  <p>{text('Сохранение черновика не меняет правила, которые видят участники.','Saving a draft does not change the rules participants see.')}</p>
  <form className="space-y-3" onSubmit={save}>
   <label>{text('Название','Title')}<input className={field} name="title" minLength={3} maxLength={100} required/></label>
   <label>{text('Начало · UTC','Start · UTC')}<input className={field} type="datetime-local" name="starts_at" required/></label>
   <label>{text('Регламент в черновике','Draft rules')}<textarea className={field} name="rules" minLength={20} maxLength={12000} required/></label>
   <button className={button} disabled={actionsDisabled}>{text('Сохранить черновик','Save draft')}</button>
  </form>
  <button type="button" className={button} disabled={busy} onClick={refresh}>{needsRefresh?text('Повторить обновление','Retry refresh'):text('Загрузить сохранённые черновики','Load saved drafts')}</button>
  <p role="status" className="min-h-6">{feedback}</p>
  {drafts.map(draft=><section key={draft.id} className="space-y-2 border-t border-white/10 pt-3">
   <h4 className="break-words font-bold">{draft.title}</h4>
   <p>{new Date(draft.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'})} UTC · Dota 2 5×5</p>
   <p className="whitespace-pre-wrap break-words">{draft.rules}</p>
   <button type="button" className={button} disabled={actionsDisabled} onClick={()=>publish(draft.id)}>{text('Опубликовать и открыть регистрацию','Publish and open registration')}</button>
  </section>)}
 </details>;
}
