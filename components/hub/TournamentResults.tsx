'use client';
import {useId,useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {State} from '@/lib/tournament/engine';
type Report={is_current:boolean;id:string;match_id:string;result:{kind:'played';a:number;b:number;penalties?:{a:number;b:number}};evidence:string;decided_by:string|null;decision_reason:string|null};
type Vote={report_id:string;entry_id:string;accepted:boolean;reason:string};
type Data={rules:{require_confirmation:boolean}|null;referees:{user_id:string}[];reports:Report[];confirmations:Vote[];captainEntries:string[];userId:string};
const field='mt-2 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-white/15 bg-background p-3 text-white';
const button='min-h-11 rounded-xl border border-white/15 px-4 py-3 text-primary disabled:opacity-40';
export default function TournamentResults({id,owner,ru,locked,name,players,disputesOnly=false}:{disputesOnly?:boolean;id:string;owner:boolean;ru:boolean;locked:boolean;name:(id:string)=>string;players:{user_id:string;nickname:string;entry_id:string}[]}){
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<State|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(false);
 const reportAnchor=useId();
 const [selected,setSelected]=useState<string|null>(null);
 const queueButtons=useRef(new Map<string,HTMLButtonElement>());
 const detail=useRef<HTMLElement>(null);
 useEffect(()=>{if(selected&&disputesOnly)detail.current?.focus();},[selected,disputesOnly]);
 const request=useRef<AbortController|null>(null);
 const lifecycle=useRef(0),saving=useRef(false),sessionGeneration=useRef(0);
 const fail=useCallback((e:unknown)=>{const message=e instanceof Error?e.message:'Unavailable';setError(message);if(message==='Sign in required'){sessionGeneration.current++;request.current?.abort();setData(null);setState(null);setSelected(null);setNotice(false);}},[]);
 const text=(r:string,e:string)=>ru?r:e;
 const read=useCallback(async(signal?:AbortSignal)=>{
  const responses=await Promise.all([`/api/tournament-results?id=${id}`,`/api/tournament-engine?id=${id}`].map(async url=>{
   const response=await fetch(url,{cache:'no-store',signal});if(response.status===401)throw new Error('Sign in required');return response;
  }));
  const [d,e]=await Promise.all(responses.map(r=>r.json()));if(!responses[0].ok||!responses[1].ok)throw new Error(d.error||e.error);return {d,e};
 },[id]);
 const refresh=useCallback(async()=>{request.current?.abort();const abort=new AbortController();request.current=abort;try{const {d,e}=await read(abort.signal);if(abort.signal.aborted)return false;setData(d);setState(e.state);setError('');return true;}catch(e){if(abort.signal.aborted)return false;throw e;}},[read]);
 useEffect(()=>{let active=true;const generation=++lifecycle.current;void Promise.resolve().then(()=>active?refresh():false).catch(e=>{if(active)fail(e);}).finally(()=>{if(active&&!saving.current)setBusy(false);});return()=>{active=false;lifecycle.current=generation+1;saving.current=false;request.current?.abort();};},[refresh,fail]);
 async function save(payload:Record<string,unknown>){if(saving.current)return;saving.current=true;const generation=lifecycle.current,session=sessionGeneration.current,current=()=>generation===lifecycle.current&&session===sessionGeneration.current;setBusy(true);setError('');setNotice(false);try{const r=await fetch('/api/tournament-results',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tournament_id:id,...payload})});if(!current())return;if(r.status===401)throw new Error('Sign in required');const d=await r.json();if(!current())return;if(!r.ok)throw new Error(d.error);if(await refresh()&&current())setNotice(true);}catch(e){if(current())fail(e);}finally{if(generation===lifecycle.current){saving.current=false;setBusy(false);}}}
 const errorText:Record<string,string>={
 'Invalid score':text('Проверьте счёт матча.','Check the match score.'),
 'Complete both shootout scores':text('Укажите оба значения счёта пенальти или оставьте оба поля пустыми.','Enter both shootout scores or leave both fields empty.'),
 'Match captain required':text('Действие доступно капитану участвующей команды или участнику FC.','Only the match captain or FC player can perform this action.'),
 'Report changed; refresh the match':text('Протокол изменился. Обновите данные и проверьте счёт.','The report changed. Refresh and verify the score.'),
 'Explain the dispute':text('Укажите причину возражения — не менее трёх символов.','Explain the objection in at least three characters.'),
 'A participant cannot adjudicate their match':text('Нельзя выносить судейское решение по собственному матчу.','You cannot adjudicate your own match.'),
 'Revoke awards before correcting results':text('Перед исправлением организатор должен отозвать награды.','The organizer must revoke awards before a correction.'),
 'Sign in required':text('Войдите в аккаунт.','Sign in to continue.'),
 };
 const reviewQueue=data&&state&&(owner||data.referees.some(r=>r.user_id===data.userId))
  ?data.reports.filter(report=>{
   const match=state.matches.find(m=>m.id===report.match_id&&m.a&&m.b&&['ready','finished'].includes(m.status));
   return match&&report.is_current&&!report.decided_by
    &&!players.some(p=>p.user_id===data.userId&&[match.a,match.b].includes(p.entry_id))
    &&data.confirmations.some(v=>v.report_id===report.id&&!v.accepted);
  }):[];
 function submit(event:FormEvent<HTMLFormElement>,match:string,entry:string){
  event.preventDefault();const f=new FormData(event.currentTarget),pa=String(f.get('pa')??'').trim(),pb=String(f.get('pb')??'').trim();
  if(state?.game==='dota2'||state?.game==='cs2'){
   const invalid=['a','b'].some(key=>{const raw=f.get(key),score=Number(raw);return typeof raw!=='string'||raw.trim()===''||!Number.isSafeInteger(score)||score<0||score>1000;});
   if(invalid){setNotice(false);setError('Invalid score');return;}
  }
  if(state?.game==='fc'&&Boolean(pa)!==Boolean(pb)){setNotice(false);setError('Complete both shootout scores');return;}
  const penalties=state?.game==='fc'&&pa!==''&&pb!==''?{a:Number(pa),b:Number(pb)}:undefined;
  void save({action:'submit',match_id:match,entry_id:entry,result:{kind:'played',a:Number(f.get('a')),b:Number(f.get('b')),...(penalties?{penalties}:{})},evidence:f.get('evidence')});
 }
 const showDetail=Boolean(selected&&data?.reports.some(report=>report.is_current&&report.match_id===selected)
  &&state?.matches.some(m=>m.id===selected&&m.a&&m.b&&['ready','finished'].includes(m.status)));
 function renderReports(){
  if(!data||(disputesOnly&&!showDetail))return null;
  return state?state.matches.filter(m=>m.a&&m.b&&['ready','finished'].includes(m.status)&&(!disputesOnly||m.id===selected)).map(m=>{const entry=data.captainEntries.find(e=>e===m.a||e===m.b),report=data.reports.find(r=>r.match_id===m.id&&r.is_current),votes=data.confirmations.filter(c=>c.report_id===report?.id),participant=players.some(p=>p.user_id===data.userId&&[m.a,m.b].includes(p.entry_id)),judge=!participant&&(owner||data.referees.some(r=>r.user_id===data.userId));const dota5=state.game==='dota2'&&[m.a,m.b].every(id=>players.filter(p=>p.entry_id===id).length===5);const disputed=votes.some(v=>!v.accepted);const published=m.status==='finished'&&m.result?.kind==='played'&&m.result.a===report?.result.a&&m.result.b===report?.result.b;return entry||report||judge?<article id={reportAnchor+m.id} key={m.id} ref={disputesOnly?detail:undefined} tabIndex={disputesOnly?-1:undefined} className="min-w-0 space-y-3 border-t border-white/10 pt-4"><h5 className="break-words font-bold">{m.id} · {name(m.a!)} — {name(m.b!)}</h5>{dota5?<div className="space-y-1 text-sm text-white/80">
 <p>{m.scheduledAt?<time dateTime={m.scheduledAt}>{new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(m.scheduledAt))} UTC</time>:text('Время матча ещё не назначено','Match time has not been scheduled')}</p>
 <p>{text('Победы в серии. Статистика отдельных карт недоступна.','Series wins. Per-map statistics are unavailable.')}</p>
 </div>:null}{(disputesOnly||dota5||state.game==='cs2')?<p role="status" className="text-sm text-white/80">{report?.decided_by?text('Принят судьёй','Accepted by referee'):disputed?text('На проверке у судьи','Under referee review'):published?text('Опубликован в сетке','Published in bracket'):report&&new Set(votes.filter(v=>v.accepted).map(v=>v.entry_id)).size===2?text('Принят капитанами · ждём публикации','Accepted by captains · awaiting publication'):report?(votes.some(v=>v.accepted)?text('Ждём второго капитана','Waiting for the other captain'):text('Ждём подтверждения капитанов','Waiting for captain confirmation')):text('Ждём протокол от капитана','Waiting for a captain to report')}</p>:null}{report?<><p>{dota5?text('Победы в серии по протоколу','Reported series wins'):text('Предложенный счёт','Reported score')}: {report.result.a} : {report.result.b}{report.result.penalties?` (${text('пенальти','penalties')} ${report.result.penalties.a}:${report.result.penalties.b})`:''}</p><p className="whitespace-pre-wrap break-words text-sm">{report.evidence}</p>{votes.map(v=><p key={v.entry_id} className="break-words text-sm">{name(v.entry_id)}: {v.accepted?text('подтверждено','confirmed'):text('возражение','disputed')}{v.reason?` — ${v.reason}`:''}</p>)}{report.decided_by?<p className="break-words text-sm">{text('Решение судьи','Referee decision')}: {report.decision_reason}</p>:null}
 {entry&&!disputesOnly?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'confirm',match_id:m.id,entry_id:entry,report_id:report.id,accepted:f.get('accepted')==='yes',reason:f.get('reason')});}}><label>{text('Подтверждение протокола','Report confirmation')}<select name="accepted" className={field}><option value="yes">{text('Подтверждаю счёт','Confirm score')}</option><option value="no">{text('Оспариваю счёт','Dispute score')}</option></select></label><label>{dota5?text('Чтобы написать судье, выберите «Оспариваю счёт» и объясните почему.','To write to the referee, select “Dispute score” and explain why.'):text('Если оспариваете счёт, напишите почему.','If you dispute the score, explain why.')}<textarea name="reason" className={field} maxLength={2000}/></label><button disabled={busy} className={button}>{text('Сохранить ответ','Save response')}</button></form>:null}
 {judge?<form className="space-y-3" onSubmit={e=>{e.preventDefault();void save({action:'decide',match_id:m.id,report_id:report.id,reason:new FormData(e.currentTarget).get('reason')});}}><label>{text('Почему принимаете этот счёт?','Why are you accepting this score?')}<textarea name="reason" className={field} minLength={3} maxLength={2000} required/></label><button disabled={busy} className={button}>{text('Принять счёт как судья','Accept score as referee')}</button></form>:null}</>:null}
 {entry&&!disputesOnly?<form className="space-y-3" onSubmit={e=>submit(e,m.id,entry)}><p className="text-sm text-white/70">{state.game==='fc'?text('Голы матча; пенальти указываются отдельно при необходимости.','Match goals; enter shootout scores separately if needed.'):text('Количество побед в серии.','Number of wins in the series.')}</p><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"><label>{name(m.a!)}<input type="number" name="a" className={field} min={0} max={1000} step={1} required/></label><label>{name(m.b!)}<input type="number" name="b" className={field} min={0} max={1000} step={1} required/></label>{state.game==='fc'?<><label>{text('Пенальти · первая сторона','Shootout · first side')}<input name="pa" type="number" min={0} max={1000} step={1} className={field}/></label><label>{text('Пенальти · вторая сторона','Shootout · second side')}<input name="pb" type="number" min={0} max={1000} step={1} className={field}/></label></>:null}</div><label>{text('Доказательства: описание, ссылка на запись или скриншот','Evidence: description, recording or screenshot link')}<textarea name="evidence" className={field} maxLength={2000}/></label><p className="text-sm text-white/70">{text('Новый счёт отменяет прежние подтверждения. Он не меняет сетку автоматически.','A new report requires fresh confirmations. It does not update the bracket automatically.')}</p><button disabled={busy} className={button}>{text('Отправить протокол','Submit report')}</button></form>:null}</article>:null;}):<p>{text('Протоколы появятся после запуска сетки.','Reports become available after bracket launch.')}</p>;
 }
 return <section className="space-y-4 rounded-2xl border border-white/10 p-4"><h4 className="font-bold">{text('Протоколы матчей и подтверждения','Match reports and confirmations')}</h4>
 <p className="text-sm text-white/70">{text('В командном матче счёт отправляет капитан, в EA Sports FC — сам игрок. Соперник может подтвердить счёт или оспорить его. Протоколы и доказательства видят участники матча, организатор и назначенные судьи.','In team matches, the captain reports the score. In EA Sports FC, players report their own score. The opponent can confirm or dispute it. Match participants, the organizer and assigned referees can view reports and evidence.')}</p>
 {error?<p role="alert" className="text-red-300">{errorText[error]||text('Не удалось сохранить или загрузить протокол. Обновите данные и проверьте права доступа.','Could not save or load the report. Refresh and check permissions.')}</p>:null}{notice?<p role="status">{text('Сохранено. Результат в сетке публикует организатор.','Saved. The organizer publishes the result to the bracket.')}</p>:null}
 <button disabled={busy} className={button} onClick={()=>{setError('');setNotice(false);void refresh().catch(fail);}}>{text('Обновить протоколы','Refresh reports')}</button>
 {disputesOnly?<div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]">
 <div className={showDetail?'hidden lg:block':undefined}>
 <h5 className="font-bold">{text('Споры на проверке','Disputes under review')}</h5>
 {data&&!reviewQueue.length?<p role="status">{text('Открытых споров нет.','No open disputes.')}</p>:!data&&!error?<p role="status">{text('Загрузка…','Loading…')}</p>:null}
 <ul className="space-y-2">{reviewQueue.map(report=>{
  const match=state?.matches.find(m=>m.id===report.match_id);
  return <li key={report.id}><button type="button" className={button+' w-full break-words text-left'} aria-pressed={selected===report.match_id}
   ref={node=>{if(node)queueButtons.current.set(report.match_id,node);else queueButtons.current.delete(report.match_id);}}
   onClick={()=>setSelected(report.match_id)}>
   {report.match_id} · {match?.a&&match.b?name(match.a)+' — '+name(match.b):''}
   <span className="block text-sm">{text('На проверке у судьи','Under referee review')}</span>
  </button></li>;
 })}</ul>
 </div>
 <div className="min-w-0">{showDetail?<button type="button" className={button} onClick={()=>{
  const previous=selected;
  setSelected(null);
  requestAnimationFrame(()=>{if(previous)queueButtons.current.get(previous)?.focus();});
 }}>{text('Назад к спорам','Back to disputes')}</button>:null}
 {renderReports()}
 </div></div>:null}
 {!disputesOnly&&reviewQueue.length>0?<section aria-label={text("Нужен судья","Referee needed")}><h5 className="font-bold">{text("Нужен судья","Referee needed")}</h5><ul>{reviewQueue.map(report=><li key={report.id}><a className="inline-flex min-h-11 items-center text-primary" href={"#"+reportAnchor+report.match_id}>{report.match_id} · {text("Открыть спор","Open dispute")}</a></li>)}</ul></section>:null}
 {!disputesOnly&&data?<><p>{data.rules?.require_confirmation?text('Для публикации через сетку нужны два подтверждения либо решение судьи. Ручная запись результатов недоступна.','Publication through the bracket requires both confirmations or a referee decision. Legacy manual result entry is unavailable.'):text('Обязательное подтверждение капитанами не включено.','Mandatory captain confirmation is not enabled.')}</p>
 {owner&&!locked?<label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={data.rules?.require_confirmation??false} disabled={busy} onChange={e=>void save({action:'configure',required:e.target.checked})}/>{text('Требовать подтверждение результатов капитанами','Require captain confirmation')}</label>:null}
 {owner?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'assign_referee',user_id:f.get('user_id'),enabled:f.get('enabled')==='yes'});}}><label>{text('Судья турнира · зарегистрированный участник','Tournament referee · registered participant')}<select name="user_id" className={field} required><option value="">{text('Выберите участника','Select a participant')}</option>{[...new Map(players.map(p=>[p.user_id,p])).values()].map(p=><option key={p.user_id} value={p.user_id}>{p.nickname}{data.referees.some(r=>r.user_id===p.user_id)?text(' · судья',' · referee'):''}</option>)}</select></label><select name="enabled" aria-label={text('Действие с ролью судьи','Referee role action')} className={field}><option value="yes">{text('Назначить','Assign')}</option><option value="no">{text('Снять роль','Remove role')}</option></select><p className="text-sm text-white/70">{text('Судья не может рассматривать собственный матч. Роль не даёт доступ к настройкам, составам и наградам.','Referees cannot adjudicate their own matches. This role does not grant access to settings, rosters or awards.')}</p><button disabled={busy} className={button}>{text('Сохранить роль','Save role')}</button></form>:null}
 {renderReports()}</>:null}
 </section>;
}
