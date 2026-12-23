'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient} from '@/lib/supabase/client';

export default function OrganizerAssignment({ru}:{ru:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [email,setEmail]=useState(''),[subject,setSubject]=useState('');
 const [found,setFound]=useState<string|null>(null);
 const [lookupStatus,setLookupStatus]=useState<'empty'|'unavailable'|'forbidden'|'expired'|null>(null);
 const [searching,setSearching]=useState(false);
 const lookupRequest=useRef<AbortController|null>(null),assigning=useRef(false);
 useEffect(()=>()=>lookupRequest.current?.abort(),[]);

 async function lookup(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(lookupRequest.current||assigning.current)return;
  const controller=new AbortController();
  lookupRequest.current=controller;
  setSearching(true);setFound(null);setLookupStatus(null);
  try{
   const response=await fetch('/api/organizer-account-lookup',{
    method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
    signal:controller.signal,body:JSON.stringify({email:email.trim()}),
   });
   if(controller.signal.aborted)return;
   if(!response.ok){
    setLookupStatus(response.status===401?'expired':response.status===403?'forbidden':'unavailable');
    return;
   }
   const result=await response.json();
   if(controller.signal.aborted)return;
   if(typeof result?.id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(result.id))setFound(result.id);
   else setLookupStatus(result?.id===null?'empty':'unavailable');
  }catch{
   if(!controller.signal.aborted)setLookupStatus('unavailable');
  }finally{
   lookupRequest.current=null;
   if(!controller.signal.aborted)setSearching(false);
  }
 }
 const feedback=lookupStatus==='empty'?(ru?'Совпадение по подтверждённой почте не найдено.':'No matching account with a confirmed email was found.')
  :lookupStatus==='expired'?(ru?'Войдите снова, чтобы выполнить поиск.':'Sign in again to look up an account.')
  :lookupStatus==='forbidden'?(ru?'Поиск доступен только владельцу сайта.':'Only the site owner can look up accounts.')
  :lookupStatus==='unavailable'?(ru?'Поиск по почте сейчас недоступен. Можно указать ID аккаунта вручную.':'Email lookup is currently unavailable. You can enter the account ID manually.')
  :'';
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const client=createClient();
  if(!client||assigning.current||lookupRequest.current)return;
  assigning.current=true;
  const form=new FormData(event.currentTarget);
  setBusy(true);setMessage('');
  try{
   const {error}=await client.rpc('hub_set_organizer_game',{
    subject:form.get('subject'),target_game:form.get('game'),enabled:form.get('enabled')==='yes',
   });
   if(error)throw error;
   setMessage(ru?'Назначение сохранено.':'Assignment saved.');
  }catch{setMessage(ru?'Не удалось сохранить назначение. Проверьте ID и права доступа.':'Could not save. Check the user ID and your permissions.');}
  finally{assigning.current=false;setBusy(false);}
 }
 return <div className="mb-6 grid max-w-lg gap-3">
  <h2 className="text-lg font-bold">{ru?'Назначения организаторов':'Organizer assignments'}</h2>
  <p className="text-sm leading-6 text-white/70">{ru
   ?'Только владелец сайта может назначить или снять роль организатора. Назначение действует для одной игры. Организатор управляет своими турнирами по этой игре. Помощник и судья работают в назначенном турнире, без права назначать организаторов.'
   :'Only the site owner can grant or revoke organizer access. Each assignment covers one game. Organizers manage their own tournaments in that game. Assistants and referees work within their assigned tournament and cannot grant organizer access.'}</p>
  <form onSubmit={lookup} aria-busy={searching} className="grid gap-3">
   <label className="grid gap-1">{ru?'Подтверждённая почта аккаунта':'Confirmed account email'}
    <input name="email" type="email" value={email} onChange={event=>{
     setEmail(event.target.value);setFound(null);setLookupStatus(null);
    }} disabled={searching} autoComplete="off" maxLength={254} required className="min-h-11 rounded-lg border border-white/15 bg-background p-2"/>
   </label>
   <button type="submit" disabled={busy||searching} className="min-h-11 rounded-lg border border-white/15">{searching?(ru?'Ищем…':'Searching…'):(ru?'Найти аккаунт':'Find account')}</button>
   <p role="status">{feedback||(found?(ru?'Аккаунт найден. Выберите его для назначения.':'Account found. Select it for assignment.'):'')}</p>
   {found&&<button type="button" disabled={busy||searching} className="min-h-11 rounded-lg border border-white/15" onClick={()=>setSubject(found)}>
    {ru?'Выбрать найденный аккаунт':'Select this account'}
   </button>}
  </form>
  <form onSubmit={submit} className="grid gap-3">
  <label className="grid gap-1">{ru?'ID аккаунта DEAF|HUB':'DEAF|HUB account ID'}<input name="subject" value={subject} onChange={event=>setSubject(event.target.value)} required pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" className="min-h-11 rounded-lg border border-white/15 bg-background p-2"/></label>
  <label className="grid gap-1">{ru?'Игра':'Game'}<select name="game" className="min-h-11 rounded-lg bg-background p-2"><option value="dota2">Dota 2</option><option value="cs2">CS2</option><option value="fc">EA FC</option></select></label>
  <label className="grid gap-1">{ru?'Действие':'Action'}<select name="enabled" className="min-h-11 rounded-lg bg-background p-2"><option value="yes">{ru?'Назначить':'Assign'}</option><option value="no">{ru?'Отозвать':'Revoke'}</option></select></label>
  <button disabled={busy||searching} className="min-h-11 rounded-lg border border-white/15">{busy?(ru?'Сохраняем…':'Saving…'):(ru?'Сохранить назначение':'Save assignment')}</button>
  <p role="status" className="min-h-6">{message}</p>
  </form>
 </div>;
}
