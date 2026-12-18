'use client';
import {useState,type FormEvent} from 'react';
import {createClient} from '@/lib/supabase/client';

export default function OrganizerAssignment({ru}:{ru:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const client=createClient();
  if(!client||busy)return;
  const form=new FormData(event.currentTarget);
  setBusy(true);setMessage('');
  try{
   const {error}=await client.rpc('hub_set_organizer_game',{
    subject:form.get('subject'),target_game:form.get('game'),enabled:form.get('enabled')==='yes',
   });
   if(error)throw error;
   setMessage(ru?'Назначение сохранено.':'Assignment saved.');
  }catch{setMessage(ru?'Не удалось сохранить назначение. Проверьте ID и права доступа.':'Could not save. Check the user ID and your permissions.');}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} className="mb-6 grid max-w-lg gap-3">
  <h2 className="text-lg font-bold">{ru?'Назначения организаторов':'Organizer assignments'}</h2>
  <p className="text-sm leading-6 text-white/70">{ru
   ?'Только владелец сайта может назначить или снять роль организатора. Назначение действует для одной игры. Организатор управляет своими турнирами по этой игре. Помощник и судья работают в назначенном турнире, без права назначать организаторов.'
   :'Only the site owner can grant or revoke organizer access. Each assignment covers one game. Organizers manage their own tournaments in that game. Assistants and referees work within their assigned tournament and cannot grant organizer access.'}</p>
  <label className="grid gap-1">{ru?'ID аккаунта DEAF|HUB':'DEAF|HUB account ID'}<input name="subject" required pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" className="min-h-11 rounded-lg border border-white/15 bg-background p-2"/></label>
  <label className="grid gap-1">{ru?'Игра':'Game'}<select name="game" className="min-h-11 rounded-lg bg-background p-2"><option value="dota2">Dota 2</option><option value="cs2">CS2</option><option value="fc">EA FC</option></select></label>
  <label className="grid gap-1">{ru?'Действие':'Action'}<select name="enabled" className="min-h-11 rounded-lg bg-background p-2"><option value="yes">{ru?'Назначить':'Assign'}</option><option value="no">{ru?'Отозвать':'Revoke'}</option></select></label>
  <button disabled={busy} className="min-h-11 rounded-lg border border-white/15">{busy?(ru?'Сохраняем…':'Saving…'):(ru?'Сохранить назначение':'Save assignment')}</button>
  <p role="status" className="min-h-6">{message}</p>
 </form>;
}
