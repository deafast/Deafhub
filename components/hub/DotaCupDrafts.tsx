'use client';
import {useState,type FormEvent,type Ref} from 'react';
import {createClient} from '@/lib/supabase/client';

type Draft={id:string;title:string;rules:string;starts_at:string};
export default function DotaCupDrafts({ru,onPublished,detailsRef,id}:{ru:boolean;onPublished:()=>Promise<void>;detailsRef:Ref<HTMLDetailsElement>;id:string}){
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const text=(r:string,e:string)=>ru?r:e;
 const field='block min-h-11 w-full rounded-lg border border-white/15 bg-background p-2';
 const button='min-h-11 rounded-lg border border-white/15 px-3 text-primary disabled:opacity-50';
 async function run(task:(client:NonNullable<ReturnType<typeof createClient>>)=>Promise<void>){
  const client=createClient();
  if(!client||busy)return;
  setBusy(true);setMessage('');
  try{await task(client);}
  catch{setMessage(text('Не удалось выполнить действие. Проверьте доступ к кубкам Dota 2. Если сохраняете черновик, проверьте дату и время UTC.','Could not complete the action. Check your access to Dota 2 cups. If you are saving a draft, check the date and time in UTC.'));}
  finally{setBusy(false);}
 }
 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const values=new FormData(event.currentTarget);
  void run(async client=>{
   const title=String(values.get('title')),rules=String(values.get('rules'));
   const starts_at=new Date(String(values.get('starts_at'))+'Z').toISOString();
   const {data,error}=await client.rpc('hub_save_dota_cup_draft',{draft_title:title,draft_rules:rules,draft_start:starts_at});
   if(error||!data)throw error;
   setDrafts(previous=>[{id:data,title,rules,starts_at},...previous]);
   setMessage(text('Черновик сохранён. Проверьте название, время и правила перед публикацией.','Draft saved. Check the title, time and rules before publishing.'));
  });
 }
 return <details ref={detailsRef} id={id} className="space-y-3 rounded-xl border border-white/10 p-4">
  <summary className="min-h-11 cursor-pointer font-bold">{text('Черновики кубков Dota 2 5×5','Dota 2 5v5 cup drafts')}</summary>
  <p>{text('Сохранение черновика не меняет правила, которые видят участники.','Saving a draft does not change the rules participants see.')}</p>
  <form className="space-y-3" onSubmit={save}>
   <label>{text('Название','Title')}<input className={field} name="title" minLength={3} maxLength={100} required/></label>
   <label>{text('Начало · UTC','Start · UTC')}<input className={field} type="datetime-local" name="starts_at" required/></label>
   <label>{text('Регламент в черновике','Draft rules')}<textarea className={field} name="rules" minLength={20} maxLength={12000} required/></label>
   <button className={button} disabled={busy}>{text('Сохранить черновик','Save draft')}</button>
  </form>
  <button className={button} disabled={busy} onClick={()=>void run(async client=>{
   const {data,error}=await client.from('hub_dota_cup_drafts').select('id,title,rules,starts_at').is('tournament_id',null).order('created_at',{ascending:false}).limit(100);
   if(error)throw error;setDrafts(data??[]);
   if(!data?.length)setMessage(text('Сохранённых черновиков нет.','No saved drafts.'));
  })}>{text('Загрузить сохранённые черновики','Load saved drafts')}</button>
  <p role="status" className="min-h-6">{message}</p>
  {drafts.map(draft=><section key={draft.id} className="space-y-2 border-t border-white/10 pt-3">
   <h4 className="break-words font-bold">{draft.title}</h4>
   <p>{new Date(draft.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'})} UTC · Dota 2 5×5</p>
   <p className="whitespace-pre-wrap break-words">{draft.rules}</p>
   <button className={button} disabled={busy} onClick={()=>void run(async client=>{
    const {error}=await client.rpc('hub_publish_dota_cup_draft',{draft_id:draft.id});
    if(error)throw error;
    setDrafts(previous=>previous.filter(value=>value.id!==draft.id));
    setMessage(text('Кубок опубликован. Регистрация открыта.','Cup published. Registration is open.'));
    await onPublished().catch(()=>{});
   })}>{text('Опубликовать и открыть регистрацию','Publish and open registration')}</button>
  </section>)}
 </details>;
}
