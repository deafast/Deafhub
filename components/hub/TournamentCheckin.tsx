'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
type Window={version:string;enabled:boolean;opens_at:string|null;closes_at:string|null};
type Checkin={entry_id:string;user_id:string;ready:boolean;window_version:string;rules_version:string;policy_version:string|null};
type Readiness={entry_id:string;user_id:string;nickname:string;steam_linked:boolean|null;admission:string;checked_in:boolean;checkin_enabled:boolean};
type Props={focusSection?:boolean;onFocused?:()=>void;id:string;owner:boolean;ru:boolean;locked:boolean;userId:string;players:{entry_id:string;user_id:string;nickname:string}[];entries:{id:string;status:string}[];policyVersion:string|null;name:(id:string)=>string};
const field='mt-2 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-white/15 bg-background p-3 text-white';
const button='min-h-11 rounded-xl bg-primary px-4 py-3 font-bold text-background disabled:opacity-40';
const maxTimerDelay=2_147_483_647;
type PendingSync='saved'|'unknown'|null;
const errors:Record<string,[string,string]>={
 'Organizer required':['Действие доступно организатору.','Organizer access required.'],
 'Check-in is locked after launch':['После запуска готовность зафиксирована.','Check-in is locked after launch.'],
 'Invalid check-in window':['Укажите время начала и окончания. Окончание должно быть в будущем.','Enter a valid opening and future closing time.'],
 'Approved registered player required':['Подтверждать готовность могут только допущенные участники.','Only approved registered players can check in.'],
 'Refresh the check-in window':['Окно check-in изменилось. Обновите данные.','The check-in window changed. Refresh the data.'],
 'Check-in window is closed':['Сейчас подтверждение готовности закрыто.','Check-in is currently closed.'],
 'Registered roster is incomplete':['Состав заявки неполный. Обратитесь к организатору.','The registered roster is incomplete. Contact the organizer.'],
 'Confirm current participation rules first':['Сначала подтвердите актуальные условия участия.','Confirm the current participation rules first.'],
 'Sign in required':['Войдите в аккаунт.','Sign in to continue.'],
};
export default function TournamentCheckin({id,owner,ru,locked,userId,players,entries,policyVersion,name,focusSection=false,onFocused}:Props){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  if(!focusSection)return;
  heading.current?.focus({preventScroll:true});
  heading.current?.scrollIntoView({block:'start',behavior:'instant'});
  onFocused?.();
 },[focusSection,onFocused]);
 const [data,setData]=useState<{window:Window|null;checkins:Checkin[];roster?:Readiness[];rulesVersion:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(false);
 const request=useRef<AbortController|null>(null);
 const lifecycle=useRef(0),working=useRef(false),pending=useRef<PendingSync>(null);
 const [pendingSync,setPendingSync]=useState<PendingSync>(null);
 const markSync=useCallback((value:PendingSync)=>{
  pending.current=value;
  setPendingSync(value);
 },[]);
 const fail=useCallback((e:unknown)=>{
  const message=e instanceof Error?e.message:'Unavailable';
  setError(message);
  if(message==='Sign in required'){
   request.current?.abort();
   setData(null);
   setNotice(false);
   markSync(null);
  }
 },[markSync]);
 const text=(r:string,e:string)=>ru?r:e;
 const readable=(message:string)=>errors[message]?.[ru?0:1]||text('Не удалось выполнить действие. Обновите данные и повторите попытку.','Could not complete the action. Refresh and try again.');
 const load=useCallback(async()=>{
  const abort=new AbortController();
  request.current=abort;
  try{
   const response=await fetch(`/api/tournament-checkin?id=${id}`,{cache:'no-store',signal:abort.signal});
   if(abort.signal.aborted)return;
   if(response.status===401){fail(new Error('Sign in required'));return;}
   const value=await response.json();
   if(abort.signal.aborted)return;
   if(!response.ok)throw new Error(value?.error||'Unavailable');
   setData(value);
   setError('');
   setNotice(pending.current==='saved');
   markSync(null);
  }catch(e){
   if(!abort.signal.aborted&&!pending.current)fail(e);
  }
 },[id,fail,markSync]);

 async function refresh(){
  if(working.current)return;
  working.current=true;
  const generation=lifecycle.current;
  setBusy(true);setError('');setNotice(false);
  try{await load();}finally{finish(generation);}
 }

 function finish(generation:number){
  if(generation!==lifecycle.current)return;
  working.current=false;
  setBusy(false);
 }

 useEffect(()=>{
  let active=true;
  const generation=++lifecycle.current;
  working.current=true;
  setBusy(true);setData(null);setError('');setNotice(false);
  markSync(null);
  void Promise.resolve().then(()=>active?load():undefined).finally(()=>{
   if(active){
    working.current=false;
    setBusy(false);
   }
  });
  return()=>{
   active=false;
   lifecycle.current=generation+1;
   working.current=false;
   request.current?.abort();
  };
 },[load,markSync]);

 async function save(payload:Record<string,unknown>){
  if(working.current||pending.current)return;
  working.current=true;
  const generation=lifecycle.current;
  setBusy(true);setError('');setNotice(false);
  try{
   const response=await fetch('/api/tournament-checkin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(generation!==lifecycle.current)return;
   if(response.status===401){fail(new Error('Sign in required'));return;}
   const value=await response.json();
   if(generation!==lifecycle.current)return;
   if(response.status>=400&&response.status<500&&response.status!==408&&value?.error!=='Could not save check-in'){
    fail(new Error(value?.error||'Unavailable'));
    return;
   }
   if(!response.ok||value?.saved!==true){markSync('unknown');return;}
   markSync('saved');
   await load();
  }catch{
   if(generation===lifecycle.current)markSync('unknown');
  }finally{finish(generation);}
 }
 const mutationsDisabled=busy||pendingSync!==null;
 function configure(e:FormEvent<HTMLFormElement>){e.preventDefault();if(working.current||pending.current)return;const f=new FormData(e.currentTarget);const enabled=f.get('enabled')==='on';try{void save({action:'configure',tournament_id:id,enabled,opens_at:enabled?new Date(String(f.get('opens_at'))+'Z').toISOString():null,closes_at:enabled?new Date(String(f.get('closes_at'))+'Z').toISOString():null,reason:f.get('reason')});}catch{setNotice(false);setError('Invalid check-in window');}}
 const w=data?.window;
 const [now,setNow]=useState(Date.now);
 const opensAt=Date.parse(w?.opens_at??'');
 const closesAt=Date.parse(w?.closes_at??'');
 const validWindow=Number.isFinite(opensAt)&&Number.isFinite(closesAt)&&opensAt<closesAt;
 useEffect(()=>{
  if(!w?.enabled||locked||!validWindow)return;
  let timer:ReturnType<typeof setTimeout>;
  function updateClock(){
   const time=Date.now();
   setNow(time);
   const next=[opensAt,closesAt].find(boundary=>boundary>time);
   if(next!==undefined)timer=setTimeout(updateClock,Math.min(next-time,maxTimerDelay));
  }
  updateClock();
  return()=>clearTimeout(timer);
 },[w?.enabled,locked,validWindow,opensAt,closesAt]);
 const isOpen=validWindow&&now>=opensAt&&now<closesAt;
 const current=(c:Checkin)=>c.ready&&c.window_version===w?.version&&c.policy_version===policyVersion&&c.rules_version===data?.rulesVersion;
 const dates=(v:number)=>new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(v)+' UTC';
 return <section className="space-y-4 rounded-2xl border border-white/10 p-4"><h4 ref={heading} tabIndex={-1} className="scroll-mt-24 font-bold">{text('Готовность к турниру · Check-in','Tournament check-in')}</h4>
 <p className="text-sm text-white/70">{text('Если check-in включён, каждый допущенный игрок сам нажимает «Я готов к турниру» в указанное время. Согласие с правилами нужно подтвердить отдельно.','If check-in is enabled, each approved player selects “Check in” during the posted window. Accepting the rules is a separate step.')}</p>
 {error?<p role="alert" className="text-red-300">{readable(error)}</p>:null}{notice?<p role="status">{text('Готовность обновлена.','Check-in updated.')}</p>:null}
 {!data&&!error?<p role="status">{text('Загрузка…','Loading…')}</p>:null}
 {pendingSync&&<p role="status">{pendingSync==='saved'
  ?text('Сохранено, но данные check-in ещё не обновились. Повторите обновление.','Saved, but check-in data could not be refreshed yet. Retry the refresh.')
  :text('Не удалось подтвердить сохранение. Обновите данные check-in и проверьте результат перед повтором.','Saving could not be confirmed. Refresh check-in and check the result before trying again.')}</p>}
 {data?<p>{w?.enabled?(validWindow?`${dates(opensAt)} — ${dates(closesAt)}`:text('Время check-in недоступно.','Check-in times are unavailable.')):text('Обязательный check-in не включён.','Required check-in is not enabled.')}</p>:null}
 <button type="button" disabled={busy} className="min-h-11 text-primary" onClick={()=>void refresh()}>{pendingSync?text('Повторить обновление','Retry refresh'):text('Обновить готовность','Refresh check-in')}</button>
 {owner&&!locked&&data?<form key={w?.version||'new'} className="space-y-3" onSubmit={configure}>
 <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="enabled" defaultChecked={w?.enabled??false}/>{text('Требовать check-in перед запуском','Require check-in before launch')}</label>
 <div className="grid gap-3 sm:grid-cols-2"><label>{text('Начало · UTC','Opens · UTC')}<input type="datetime-local" name="opens_at" className={field} defaultValue={w?.opens_at?.slice(0,16)||''}/></label><label>{text('Окончание · UTC','Closes · UTC')}<input type="datetime-local" name="closes_at" className={field} defaultValue={w?.closes_at?.slice(0,16)||''}/></label></div>
 <label className="block">{text('Причина изменения','Reason for change')}<input name="reason" className={field} required minLength={3} maxLength={500}/></label>
 <p className="text-sm text-white/70">{text('Если измените время, игрокам нужно будет отметиться заново. Пока не все допущенные игроки готовы, запуск недоступен. Автоматического поражения за пропуск check-in нет.','If you change the times, players must check in again. The tournament cannot start until every approved player has checked in. Missing check-in does not cause an automatic forfeit.')}</p>
 <button disabled={mutationsDisabled} className={button}>{text('Сохранить окно check-in','Save check-in window')}</button></form>:null}
 {owner&&data&&w?.enabled&&entries.some(entry=>entry.status==='approved'&&!data.roster?.some(player=>player.entry_id===entry.id))?<p role="status">{text('Нет данных о готовности для части допущенных составов.','Readiness is unavailable for some approved entries.')}</p>:null}
 {entries.map(entry=>{
  const rows=data?.roster?.filter(player=>player.entry_id===entry.id)??[];
  if(!rows.length)return null;
  const total=players.filter(player=>player.entry_id===entry.id).length;
  return <section key={entry.id} className="space-y-2 border-t border-white/10 pt-3">
   <h5 className="font-bold">{name(entry.id)}</h5>
   {rows[0].checkin_enabled&&rows.length===total?<p>{text('Отметились','Checked in')}: {rows.filter(player=>player.checked_in).length}/{total}</p>:null}
   <ul className="space-y-2">{rows.map(player=><li key={player.user_id} className="break-words rounded-lg border border-white/10 p-2 text-sm">
    <strong>{player.nickname}</strong>
    <div>{player.steam_linked===null?null:player.steam_linked?text('Steam привязан','Steam linked'):text('Требуется привязать Steam','Link Steam')} {player.admission==='approved'?text('· Допущен','· Approved'):player.admission==='rejected'?text('· Не допущен','· Rejected'):text('· Заявка на проверке','· Entry under review')}</div>
    <div>{player.checked_in?text('Check-in пройден','Checked in'):!player.checkin_enabled?text('Check-in выключен','Check-in disabled'):player.admission!=='approved'?text('Check-in после допуска','Check-in after approval'):text('Игрок ещё не прошёл check-in','Player still needs to check in')}</div>
   </li>)}</ul>
  </section>;
 })}
 {w?.enabled?entries.filter(entry=>entry.status==='approved').map(entry=>{
  const roster=players.filter(player=>player.entry_id===entry.id);
  const mine=roster.some(player=>player.user_id===userId);
  const ready=data!.checkins.filter(checkin=>checkin.entry_id===entry.id&&current(checkin));
  if(!owner&&!mine)return null;
  const checkedIn=ready.some(checkin=>checkin.user_id===userId);
  return <div key={entry.id} className="space-y-3 border-t border-white/10 pt-3">
   <p className="font-bold">{name(entry.id)}</p>

   {mine?<div className="space-y-3">
    <div aria-live="polite" aria-atomic="true" className="space-y-1">
     <p>{checkedIn?text('Вы подтвердили готовность.','You are checked in.'):text('Ваша готовность не подтверждена.','You have not checked in.')}</p>
     {!locked&&validWindow&&!isOpen?<p className="text-sm text-white/70">{now<opensAt?text('Check-in ещё не открыт.','Check-in has not opened yet.'):text('Окно check-in закрыто.','The check-in window is closed.')}</p>:null}
     {!locked&&isOpen&&!checkedIn?<p>{text('Нажмите «Я готов к турниру», пока check-in открыт.','Select “Check in” before the window closes.')}</p>:null}
    </div>
    {!locked&&isOpen?<div className="flex flex-wrap gap-3">
     <button disabled={mutationsDisabled} className={checkedIn?'min-h-11 rounded-xl border border-white/15 px-4 py-3 disabled:opacity-40':button} onFocus={({currentTarget})=>{
      if(currentTarget.matches(':focus-visible'))currentTarget.scrollIntoView({block:'nearest',behavior:'instant'});
     }} onClick={()=>void save({action:'check_in',entry_id:entry.id,window_version:w.version,ready:!checkedIn})}>
      {checkedIn?text('Отменить готовность','Withdraw check-in'):text('Я готов к турниру','Check in')}
     </button>
    </div>:null}
   </div>:null}
  </div>;
 }):null}
 </section>;
}
