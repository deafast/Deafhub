'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useLanguageStore} from '@/store/useLanguageStore';

type Status='checking'|'unverified'|'verified'|'sent'|'not-sent'|'invalid'|'expired'|'forbidden'|'unavailable';
type Action={action:'status'}|{action:'request';email:string}|{action:'verify';token:string};
const field='min-h-11 w-full rounded-lg border border-white/15 bg-background px-3';
const button='min-h-11 rounded-lg border border-white/15 px-3 text-primary disabled:opacity-50';

async function readStatus(body:Action,signal:AbortSignal):Promise<Status>{
 try{
  const response=await fetch('/api/steam-contact-email',{
   method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
   referrerPolicy:'no-referrer',signal,body:JSON.stringify(body),
  });
  const result=await response.json();
  if(response.ok){
   if(body.action==='status'&&['unverified','verified'].includes(result?.status))return result.status;
   if(body.action==='request'&&['sent','not-sent'].includes(result?.status))return result.status;
   if(body.action==='verify'&&['verified','invalid'].includes(result?.status))return result.status;
  }
  if(response.status===400)return 'invalid';
  if(response.status===401)return 'expired';
  if(response.status===403)return 'forbidden';
 }catch{}
 return 'unavailable';
}

export default function SteamContactEmail({onVerified}:{onVerified?:()=>void}={}){
 const ru=useLanguageStore(state=>state.language==='ru');
 const text=(r:string,e:string)=>ru?r:e;
 const [status,setStatus]=useState<Status>('checking');
 const [working,setWorking]=useState(false),[ready,setReady]=useState(false);
 const [awaitingCode,setAwaitingCode]=useState(false);
 const [email,setEmail]=useState(''),[token,setToken]=useState('');
 const request=useRef<AbortController|null>(null);

 useEffect(()=>{
  const controller=new AbortController();
  request.current=controller;
  void readStatus({action:'status'},controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   request.current=null;
   setStatus(result);setReady(result==='unverified');
  });
  return()=>request.current?.abort();
 },[]);

 async function submit(event:FormEvent<HTMLFormElement>,body:Action){
  event.preventDefault();
  if(request.current)return;
  const controller=new AbortController();
  request.current=controller;
  setWorking(true);
  const result=await readStatus(body,controller.signal);
  if(controller.signal.aborted)return;
  request.current=null;
  setStatus(result);setWorking(false);
  if(body.action==='status')setReady(result==='unverified');
  if(result==='sent')setAwaitingCode(true);
  if(result==='verified'){setEmail('');setToken('');setReady(false);setAwaitingCode(false);onVerified?.();}
  if(result==='expired'||result==='forbidden'){setReady(false);setAwaitingCode(false);}
 }

 const messages:Record<Status,string>={
  checking:text('Проверяем контактную почту…','Checking contact email…'),
  unverified:text('Контактная почта ещё не подтверждена.','Your contact email is not confirmed yet.'),
  verified:'',
  sent:text('Почтовый сервис принял запрос. Проверьте входящие и спам. Код действует 15 минут.','The mail service accepted the request. Check your inbox and spam folder. The code expires after 15 minutes.'),
  'not-sent':text('Код не отправлен. Проверьте адрес или повторите запрос через две минуты.','No code was sent. Check the address or retry in two minutes.'),
  invalid:text('Проверьте адрес или код. Код действует 15 минут и подходит только для текущего входа.','Check the address or code. A code is valid for 15 minutes and only for the current sign-in.'),
  expired:text('Войдите снова через Steam, чтобы продолжить.','Sign in with Steam again to continue.'),
  forbidden:text('Подтверждение контактной почты недоступно для этого аккаунта.','Contact email confirmation is unavailable for this account.'),
  unavailable:text('Подтверждение контактной почты сейчас недоступно.','Contact email confirmation is currently unavailable.'),
 };
 const badge=status==='verified'
  ? {icon:'✓',label:text('Почта подтверждена','Email confirmed'),style:'border-emerald-500/45 bg-emerald-950 text-emerald-300'}
  : awaitingCode
   ? {icon:'◷',label:text('Ожидает подтверждения','Awaiting confirmation'),style:'border-amber-500/45 bg-amber-950 text-amber-200'}
   : ready
    ? {icon:'○',label:text('Не подтверждена','Unconfirmed'),style:'border-white/20 bg-white/5 text-white/85'}
    : null;

 return <section className="mb-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-semibold">{text('Контактная почта','Contact email')}</h3>
   <span role="status" aria-atomic="true">
    {badge && <span className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-semibold ${badge.style}`}>
     <span aria-hidden="true">{badge.icon}</span>{badge.label}
    </span>}
   </span>
  </div>
  <p className="text-sm text-white/70">{text('Вход через Steam использует служебный адрес. Здесь можно подтвердить отдельную контактную почту.','Steam sign-in uses a technical address. You can confirm a separate contact email here.')}</p>
  <p aria-live="polite" className={messages[status] ? 'text-sm' : 'sr-only'}>{status==='unverified' ? '' : messages[status]}</p>
  {ready&&<div className="space-y-3">
   <form onSubmit={event=>void submit(event,{action:'request',email:email.trim()})} className="grid gap-2">
    <label className="grid gap-1">{text('Ваш адрес почты','Your email address')}
     <input name="email" type="email" autoComplete="email" required maxLength={254} className={field} value={email} onChange={event=>setEmail(event.target.value)} />
    </label>
    <button className={button} disabled={working}>{text('Запросить код','Request code')}</button>
   </form>
   <form onSubmit={event=>void submit(event,{action:'verify',token:token.trim()})} className="grid gap-2">
    <label className="grid gap-1">{text('Код из письма','Code from email')}
     <input name="code" type="text" autoComplete="one-time-code" spellCheck={false} required maxLength={43} className={field} value={token} onChange={event=>setToken(event.target.value)} />
    </label>
    <button className={button} disabled={working}>{text('Подтвердить почту','Confirm email')}</button>
   </form>
  </div>}
  {status==='unavailable'&&!ready&&<form onSubmit={event=>void submit(event,{action:'status'})}>
   <button className={button} disabled={working}>{text('Проверить доступность','Check availability')}</button>
  </form>}
 </section>;
}
