'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
const field='mt-2 block w-full rounded-xl border border-white/15 bg-[#0A0F14] p-3 text-white';
type Props={id:string;owner:boolean;ru:boolean;locked:boolean;onSaved:()=>Promise<void>};
type PendingSync={admitted:number|null};

export default function TournamentAutoAdmission(props:Props){
 return <AdmissionSetting key={JSON.stringify([props.id,props.owner])} {...props}/>;
}

function AdmissionSetting({id,owner,ru,locked,onSaved}:Props){
 const [enabled,setEnabled]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState<number|null>(null);
 const [pendingSync,setPendingSync]=useState<PendingSync|null>(null);
 const pending=useRef<PendingSync|null>(null),saving=useRef(false);
 const request=useRef<AbortController|null>(null);
 const text=(r:string,e:string)=>ru?r:e;
 const markSync=useCallback((value:PendingSync|null)=>{
  pending.current=value;
  setPendingSync(value);
 },[]);
 const fail=useCallback((e:unknown)=>{
  const message=e instanceof Error?e.message:'Unavailable';
  setError(message);
  if(message==='Sign in required'){
   setEnabled(null);
   setNotice(null);
   markSync(null);
  }
 },[markSync]);

 const read=useCallback(async(signal:AbortSignal)=>{
  const response=await fetch(`/api/tournament-admission?id=${id}`,{cache:'no-store',signal});
  if(signal.aborted)return null;
  if(response.status===401)throw new Error('Sign in required');
  const value=await response.json();
  if(signal.aborted)return null;
  if(!response.ok||typeof value?.enabled!=='boolean')throw new Error('Admission unavailable');
  return value.enabled as boolean;
 },[id]);

 async function synchronize(signal:AbortSignal){
  try{
   const value=await read(signal);
   if(value===null)return;
   await onSaved();
   if(signal.aborted)return;
   setEnabled(value);
   setNotice(pending.current?.admitted??null);
   markSync(null);
  }catch(e){
   if(!signal.aborted&&e instanceof Error&&e.message==='Sign in required')fail(e);
  }
 }

 async function refresh(){
  if(saving.current)return;
  const needsSync=pending.current!==null;
  if(needsSync)saving.current=true;
  request.current?.abort();
  const controller=new AbortController();
  request.current=controller;
  setBusy(true);setError('');setNotice(null);
  try{
   if(needsSync)await synchronize(controller.signal);
   else{
    const value=await read(controller.signal);
    if(value!==null)setEnabled(value);
   }
  }catch(e){
   if(!controller.signal.aborted)fail(e);
  }finally{
   if(needsSync)saving.current=false;
   if(!controller.signal.aborted)setBusy(false);
  }
 }

 useEffect(()=>{
  let active=true;
  const controller=new AbortController();
  request.current=controller;
  setBusy(true);
  void Promise.resolve().then(async()=>{
   if(!active)return;
   try{
    const value=await read(controller.signal);
    if(value!==null)setEnabled(value);
   }catch(e){if(!controller.signal.aborted)fail(e);}
   finally{if(!controller.signal.aborted)setBusy(false);}
  });
  return()=>{active=false;request.current?.abort();};
 },[read,fail]);

 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!owner||locked||saving.current||pending.current)return;
  saving.current=true;
  request.current?.abort();
  const controller=new AbortController();
  request.current=controller;
  const signal=controller.signal;
  const fields=new FormData(e.currentTarget);
  setBusy(true);setError('');setNotice(null);
  try{
   const response=await fetch('/api/tournament-admission',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({tournament_id:id,enabled:fields.get('enabled')==='on',reason:fields.get('reason')})});
   if(signal.aborted)return;
   if(response.status===401){fail(new Error('Sign in required'));return;}
   const value=await response.json();
   if(signal.aborted)return;
   if(response.status>=400&&response.status<500&&response.status!==408&&value?.error!=='Could not save admission rules'){
    fail(new Error(value?.error||'Unavailable'));
    return;
   }
   if(!response.ok||value?.saved!==true||!Number.isSafeInteger(value.admitted)||value.admitted<0){
    markSync({admitted:null});
    await synchronize(signal);
    return;
   }
   markSync({admitted:value.admitted});
   await synchronize(signal);
  }catch{
   if(!signal.aborted){
    markSync({admitted:null});
    await synchronize(signal);
   }
  }finally{
   saving.current=false;
   if(!signal.aborted)setBusy(false);
  }
 }
 return <section aria-busy={busy} className="space-y-3 rounded-2xl border border-white/10 p-4"><h4 className="font-bold">{text('Автоматический допуск','Automatic admission')}</h4>
 <p className="text-sm text-white/70">{text('После положительной проверки организатором заявка допускается автоматически, когда состав полный и получены все личные подтверждения, обязательные по актуальным правилам. Неполные, отклонённые и устаревшие заявки автоматически не допускаются.','After a positive organizer review, an entry is automatically admitted once its roster is complete and all personal confirmations required by the current rules are recorded. Incomplete, rejected or outdated entries are not admitted automatically.')}</p>
 {error?<p role="alert" className="text-red-300">{error==='Sign in required'?text('Войдите в аккаунт.','Sign in to continue.'):error==='Admission rules are locked after launch'?text('После запуска настройка допуска зафиксирована.','Admission rules are locked after launch.'):text('Не удалось загрузить или сохранить настройку допуска.','Could not load or save admission settings.')}</p>:null}
 {busy?<p role="status">{text('Обработка…','Processing…')}</p>:null}
 {notice!==null?<p role="status">{text(`Сохранено. Допущено проверенных заявок: ${notice}.`,`Saved. Reviewed entries admitted: ${notice}.`)}</p>:null}
 <button type="button" disabled={busy} className="min-h-11 text-[#22D3EE] disabled:opacity-40" onClick={()=>void refresh()}>{pendingSync?text('Повторить обновление','Retry refresh'):text('Обновить настройку допуска','Refresh admission setting')}</button>
 {pendingSync&&!busy&&<p role="status">{pendingSync.admitted!==null
  ?text('Сохранено, но настройку допуска или список заявок ещё не удалось обновить. Повторите обновление.','Saved, but the admission setting or entries could not be refreshed yet. Retry the refresh.')
  :text('Не удалось подтвердить сохранение. Обновите настройку допуска и проверьте результат перед повтором.','Saving could not be confirmed. Refresh admission settings and check the result before trying again.')}</p>}
 {enabled===null&&!error?<p role="status">{text('Загрузка…','Loading…')}</p>:null}
 {enabled!==null?<p>{enabled?text('Автоматический допуск включён.','Automatic admission is enabled.'):text('Заявки допускает организатор вручную.','The organizer admits entries manually.')}</p>:null}
 {owner&&!locked&&enabled!==null?<form key={String(enabled)} onSubmit={save} className="space-y-3"><label className="flex min-h-11 items-center gap-3"><input name="enabled" type="checkbox" defaultChecked={enabled}/>{text('Автоматически допускать проверенные заявки','Automatically admit reviewed entries')}</label><label className="block">{text('Причина изменения','Reason for change')}<input name="reason" className={field} minLength={3} maxLength={500} required/></label><p className="text-sm text-white/70">{text('Включение также обработает уже готовые заявки. После запуска настройку менять нельзя. Check-in остаётся отдельным условием старта.','Enabling also processes entries that already meet the criteria. This setting locks at launch. Check-in remains a separate launch requirement.')}</p><button disabled={busy||pendingSync!==null} className="min-h-11 rounded-xl bg-[#22D3EE] px-4 py-3 font-bold text-[#0A0F14] disabled:opacity-40">{text('Сохранить настройку допуска','Save admission setting')}</button></form>:null}
 </section>;
}
