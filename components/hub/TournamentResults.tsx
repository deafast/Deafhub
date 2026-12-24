'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {State} from '@/lib/tournament/engine';
type Report={is_current:boolean;id:string;match_id:string;result:{kind:'played';a:number;b:number;penalties?:{a:number;b:number}};evidence:string;decided_by:string|null;decision_reason:string|null};
type Vote={report_id:string;entry_id:string;accepted:boolean;reason:string};
type Data={rules:{require_confirmation:boolean}|null;referees:{user_id:string}[];reports:Report[];confirmations:Vote[];captainEntries:string[];userId:string};
const field='mt-2 block w-full rounded-xl border border-white/15 bg-[#0A0F14] p-3 text-white';
const button='min-h-11 rounded-xl border border-white/15 px-4 py-3 text-[#22D3EE] disabled:opacity-40';
type PendingSync = 'saved' | 'unknown' | null;
type DotaCards = {
 captain?:boolean;
 roster_status:'ready'|'snapshot_unavailable'|'incomplete_roster';
 cards:{map:number;matchId:string;status:'waiting'|'review'|'verified'}[];
};

function DotaSeriesCards({tournament,match,ru}:{tournament:string;match:string;ru:boolean}){
 const [data,setData]=useState<DotaCards|null>(null);
 const [phase,setPhase]=useState<'closed'|'loading'|'ready'|'unavailable'|'denied'>('closed');
 const request=useRef<AbortController|null>(null);
 const claimRequest=useRef<AbortController|null>(null);
 const [importing,setImporting]=useState(false),[importStatus,setImportStatus]=useState('');
 useEffect(()=>()=>{request.current?.abort();claimRequest.current?.abort();},[]);
 const text=(r:string,e:string)=>ru?r:e;

 function close(){
  if(claimRequest.current)return;
  request.current?.abort();
  request.current=null;
  setData(null);
  setPhase('closed');
 }

 async function importMap(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(claimRequest.current)return;
  const form=new FormData(event.currentTarget);
  const controller=new AbortController();
  claimRequest.current=controller;
  setImporting(true);
  setImportStatus('');
  try{
   const result=await fetch('/api/dota-match-import',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({tournament,match,id:form.get('id'),map:Number(form.get('map'))}),signal:controller.signal});
   const value=await result.json();
   if(controller.signal.aborted)return;
   setImportStatus(value.status);
   if(result.ok&&value.status==='verified')await load();
  }catch{
   if(!controller.signal.aborted)setImportStatus('unavailable');
  }finally{
   if(claimRequest.current===controller)claimRequest.current=null;
   if(!controller.signal.aborted)setImporting(false);
  }
 }

 async function load(){
  if(request.current)return;
  const controller=new AbortController();
  request.current=controller;
  setData(null);
  setPhase('loading');
  try{
   const params=new URLSearchParams({tournament,match});
   const response=await fetch(`/api/dota-match-import?${params}`,{cache:'no-store',signal:controller.signal});
   if(controller.signal.aborted)return;
   if(response.status===401||response.status===403){setPhase('denied');return;}
   if(!response.ok)throw new Error('Unavailable');
   const result:DotaCards=await response.json();
   if(controller.signal.aborted)return;
   setData(result);
   setPhase('ready');
  }catch{
   if(!controller.signal.aborted)setPhase('unavailable');
  }finally{
   if(request.current===controller)request.current=null;
  }
 }

 const labels={
  waiting:text('Ожидает данных','Awaiting data'),
  review:text('На проверке','Under review'),
  verified:text('Проверена','Verified'),
 };
 return <div className="space-y-2">
  <button type="button" className={button} disabled={importing} aria-expanded={phase!=='closed'} onClick={()=>phase==='closed'?void load():close()}>
   {phase==='closed'?text('Карты серии BO3','BO3 maps'):text('Скрыть карты серии','Hide series maps')}
  </button>
  {phase==='loading'&&<p role="status">{text('Загружаем карты…','Loading maps…')}</p>}
  {phase==='denied'&&<p role="status">{text('Нет доступа к картам этой серии.','You do not have access to this series’ maps.')}</p>}
  {phase==='unavailable'&&<div>
   <p role="alert">{text('Не удалось загрузить карты.','Could not load maps.')}</p>
   <button type="button" className={button} onClick={()=>void load()}>{text('Повторить загрузку карт','Retry loading maps')}</button>
  </div>}
  {data&&<div className="space-y-2 text-sm">
   {data.cards.length?<ol className="space-y-2">
    {data.cards.map(card=><li key={card.map} className="flex flex-wrap gap-x-3 gap-y-1">
     <span>{text('Карта','Map')} {card.map}</span><span className="break-all">Match ID {card.matchId}</span><span>{labels[card.status]}</span>
    </li>)}
   </ol>:<p role="status">{text('Сохранённых карт пока нет.','No saved maps yet.')}</p>}
   {data.roster_status==='snapshot_unavailable'&&<p>{text('Для этой серии нет сохранённых составов.','There are no saved rosters for this series.')}</p>}
   {data.roster_status==='incomplete_roster'&&<p>{text('Сохранённые данные о составах неполные.','Saved roster data is incomplete.')}</p>}
   {data.captain&&data.roster_status==='ready'&&data.cards.length<3&&
    (data.cards.length<2||data.cards.every(card=>card.status==='verified'))&&<form onSubmit={importMap} className="space-y-2">
    <label className="block">{text('Публичный Match ID','Public Match ID')}<input className={field} name="id" inputMode="numeric" pattern="[0-9]{1,19}" maxLength={19} required disabled={importing}/></label>
    <input type="hidden" name="map" value={data.cards.length+1}/>
    <p>{text('В OpenDota отправляется только Match ID. Счёт серии подтверждается отдельно.','Only the Match ID is sent to OpenDota. The series score is confirmed separately.')}</p>
    <button className={button} disabled={importing}>{importing?text('Проверяем…','Checking…'):text('Импортировать карту','Import map')}</button>
   </form>}
  </div>}
  {importStatus&&<p role="status">{importStatus==='verified'?text('Карта проверена и сохранена.','Map verified and saved.'):
   importStatus==='waiting'?text('Данные ещё недоступны. Повторите позже или заполните ручной протокол.','Data is not available yet. Try again later or use the manual report.'):
   importStatus==='conflict'||importStatus==='changed'?text('Карта уже занята или серия изменилась. Обновите список карт и проверьте протокол.','The map slot is taken or the series changed. Refresh the map list and check the report.'):
   text('Импорт не подтверждён. Проверьте Match ID или используйте ручной протокол.','Import could not be verified. Check the Match ID or use the manual report.')}</p>}
  {phase!=='closed'&&<p className="text-sm text-white/70">{text('Если импорт недоступен, отправьте счёт и доказательства в протоколе ниже или обратитесь к судье.','If import is unavailable, submit the score and evidence in the report below or contact the referee.')}</p>}
 </div>;
}

export default function TournamentResults({id,owner,ru,locked,name,players,showDisputeQueue=false,rosterSize}:{id:string;owner:boolean;ru:boolean;locked:boolean;name:(id:string)=>string;players:{user_id:string;nickname:string;entry_id:string}[];showDisputeQueue?:boolean;rosterSize?:number}){
 const [data,setData]=useState<Data|null>(null),[state,setState]=useState<State|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(false);
 const request=useRef<AbortController|null>(null);
 const [queueOpen,setQueueOpen]=useState(false);
 const [selectedReport,setSelectedReport]=useState<string|null>(null);
 const detailRef=useRef<HTMLElement>(null);
 const queueRef=useRef<HTMLDivElement>(null);
 const previousSelection=useRef<string|null>(null);
 const lifecycle=useRef(0),working=useRef(false);
 const pending=useRef<PendingSync>(null);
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
   setState(null);
   setNotice(false);
   markSync(null);
  }
 },[markSync]);
 const text=(r:string,e:string)=>ru?r:e;
 const refresh=useCallback(async()=>{
  const abort=new AbortController();
  request.current=abort;
  try {
   const responses=await Promise.all([`/api/tournament-results?id=${id}`,`/api/tournament-engine?id=${id}`].map(async url=>{
    const response=await fetch(url,{cache:'no-store',signal:abort.signal});
    if(response.status===401)throw new Error('Sign in required');
    return response;
   }));
   const [reports,engine]=await Promise.all(responses.map(response=>response.json()));
   if(!responses[0].ok||!responses[1].ok)throw new Error(reports.error||engine.error);
   if(abort.signal.aborted)return;
   setData(reports);
   setState(engine.state);
   setError('');
   setNotice(pending.current==='saved');
   markSync(null);
  }catch(e){
   if(!abort.signal.aborted && (!pending.current || (e instanceof Error && e.message==='Sign in required')))fail(e);
  }finally{
   abort.abort();
  }
 },[id,fail,markSync]);

 async function refreshReports(){
  if(working.current)return;
  working.current=true;
  const generation=lifecycle.current;
  setBusy(true);
  setError('');
  setNotice(false);
  try{
   await refresh();
  }finally{
   if(generation===lifecycle.current){
    working.current=false;
    setBusy(false);
   }
  }
 }

 useEffect(()=>{
  let active=true;
  const generation=++lifecycle.current;
  working.current=true;
  setBusy(true);
  markSync(null);
  setNotice(false);
  void Promise.resolve().then(()=>active?refresh():undefined).finally(()=>{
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
 },[refresh,markSync]);

 async function save(payload:Record<string,unknown>){
  if(working.current||pending.current)return;
  working.current=true;
  const generation=lifecycle.current;
  setBusy(true);
  setError('');
  setNotice(false);
  try{
   const response=await fetch('/api/tournament-results',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tournament_id:id,...payload})});
   if(generation!==lifecycle.current)return;
   if(response.status===401){fail(new Error('Sign in required'));return;}
   const body=await response.json();
   if(generation!==lifecycle.current)return;
   if(response.status>=400&&response.status<500&&response.status!==408&&body?.error!=='Could not save match report'){
    fail(new Error(body?.error||'Unavailable'));
    return;
   }
   if(!response.ok||body?.saved!==true){markSync('unknown');return;}
   markSync('saved');
   await refresh();
  }catch{
   if(generation===lifecycle.current)markSync('unknown');
  }finally{
   if(generation===lifecycle.current){
    working.current=false;
    setBusy(false);
   }
  }
 }
 const mutationsDisabled=busy||pendingSync!==null;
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
 const disputesOnly=owner&&showDisputeQueue&&queueOpen;
 const matches=state?.matches.filter(match=>match.a&&match.b&&['ready','finished'].includes(match.status))??[];
 const currentReports=new Map(data?.reports.filter(report=>report.is_current).map(report=>[report.match_id,report]));
 const disputedReports=new Set(data?.confirmations.filter(vote=>!vote.accepted).map(vote=>vote.report_id));
 const disputes=disputesOnly?matches.flatMap(match=>{
  const report=currentReports.get(match.id);
  return report&&!report.decided_by&&disputedReports.has(report.id)?[{match,report}]:[];
 }):[];
 const selectedDispute=disputes.find(({report})=>report.id===selectedReport);
 const activeSelection=selectedDispute?.report.id??null;
 useEffect(()=>{
  if(activeSelection)detailRef.current?.focus();
  else if(previousSelection.current)queueRef.current?.focus();
  previousSelection.current=activeSelection;
  if(selectedReport&&!activeSelection)setSelectedReport(null);
 },[activeSelection,selectedReport]);

 function decisionForm(matchId:string,reportId:string){
  return <form className="space-y-3" onSubmit={event=>{
   event.preventDefault();
   void save({action:'decide',match_id:matchId,report_id:reportId,reason:new FormData(event.currentTarget).get('reason')});
  }}>
   <label>{text('Обоснование принятия этого протокола','Reason for accepting this report')}
    <textarea name="reason" className={field} minLength={3} maxLength={2000} required/>
   </label>
   <button disabled={mutationsDisabled} className={button}>{text('Принять протокол решением судьи','Accept report as referee')}</button>
  </form>;
 }

 function reportDetails(report:Report,votes:Vote[]){
  return <>
   <p>{text('Предложенный счёт','Reported score')}: {report.result.a} : {report.result.b}{report.result.penalties?` (${text('пенальти','penalties')} ${report.result.penalties.a}:${report.result.penalties.b})`:''}</p>
   <p className="whitespace-pre-wrap break-words text-sm">{report.evidence}</p>
   {votes.map(vote=><p key={vote.entry_id} className="break-words text-sm">{name(vote.entry_id)}: {vote.accepted?text('подтверждено','confirmed'):text('возражение','disputed')}{vote.reason?` — ${vote.reason}`:''}</p>)}
  </>;
 }

 return <section className="min-w-0 space-y-4 rounded-2xl border border-white/10 p-4"><h4 className="font-bold">{disputesOnly?text('Открытые споры','Open disputes'):text('Протоколы матчей и подтверждения','Match reports and confirmations')}</h4>
 {owner&&showDisputeQueue?<button type="button" className={button} disabled={busy||pendingSync!==null} onClick={()=>setQueueOpen(!queueOpen)}>{disputesOnly?text('Все протоколы','All reports'):text('Открытые споры','Open disputes')}</button>:null}
 {!disputesOnly&&<>
 <p className="text-sm text-white/70">{text('Капитан отправляет счёт, соперник подтверждает его или оставляет возражение. Протоколы и доказательства доступны участникам матча, организатору и назначенным судьям.','The captain reports the score; the opponent confirms or disputes it. Reports and evidence are visible to match participants, the organizer and assigned referees.')}</p>
 </>}
 {error?<p role="alert" className="text-red-300">{errorText[error]||text('Не удалось сохранить или загрузить протокол. Обновите данные и проверьте права доступа.','Could not save or load the report. Refresh and check permissions.')}</p>:null}{notice?<p role="status">{text('Сохранено. Результат в сетке публикует организатор.','Saved. The organizer publishes the result to the bracket.')}</p>:null}
 {pendingSync&&<p role="status">{pendingSync==='saved'
  ?text('Сохранено, но протоколы ещё не обновились. Повторите обновление.','Saved, but reports could not be refreshed yet. Retry the refresh.')
  :text('Не удалось подтвердить сохранение. Обновите протоколы и проверьте результат перед повторной отправкой.','Saving could not be confirmed. Refresh the reports and check the result before submitting again.')}</p>}
 <button type="button" disabled={busy} className={button} onClick={()=>void refreshReports()}>{pendingSync?text('Повторить обновление','Retry refresh'):text('Обновить протоколы','Refresh reports')}</button>
 {disputesOnly&&!data&&busy?<p role="status">{text('Загружаем споры…','Loading disputes…')}</p>:null}
 {disputesOnly&&data&&state?<div className="grid min-w-0 gap-4 lg:grid-cols-2">
  <div ref={queueRef} tabIndex={-1} className={selectedDispute?'hidden min-w-0 lg:block':'min-w-0'}>
   {disputes.length?<ul className="space-y-2">
    {disputes.map(({match,report})=><li key={report.id}>
     <button type="button" aria-pressed={report.id===activeSelection} className={`${button} w-full break-words text-left focus-visible:outline-2 focus-visible:outline-[#22D3EE]`} onClick={()=>setSelectedReport(report.id)}>
      <span className="block">{match.id} · {name(match.a!)} — {name(match.b!)}</span>
      <span className="block text-sm text-white/80">{text('Ждёт решения','Awaiting decision')}</span>
     </button>
    </li>)}
   </ul>:!busy&&!error&&!pendingSync?<p role="status">{text('Открытых споров нет.','There are no open disputes.')}</p>:null}
  </div>
  {selectedDispute?(()=>{
   const {match,report}=selectedDispute;
   const participant=players.some(player=>player.user_id===data.userId&&[match.a,match.b].includes(player.entry_id));
   return <article ref={detailRef} tabIndex={-1} className="min-w-0 space-y-3 break-words focus-visible:outline-2 focus-visible:outline-[#22D3EE]">
    <button type="button" className={button} onClick={()=>setSelectedReport(null)}>{text('К списку споров','Back to disputes')}</button>
    <h5 className="font-bold">{match.id} · {name(match.a!)} — {name(match.b!)}</h5>
    {reportDetails(report,data.confirmations.filter(vote=>vote.report_id===report.id))}
    {participant?<p>{errorText['A participant cannot adjudicate their match']}</p>:decisionForm(match.id,report.id)}
   </article>;
  })():null}
 </div>:disputesOnly&&data&&!busy&&!error?<p role="status">{text('Споры появятся после запуска сетки.','Disputes become available after bracket launch.')}</p>:null}
 {data&&!disputesOnly?<><p>{data.rules?.require_confirmation?text('Для публикации через сетку нужны два подтверждения либо решение судьи. Ручная запись результатов недоступна.','Publication through the bracket requires both confirmations or a referee decision. Legacy manual result entry is unavailable.'):text('Обязательное подтверждение капитанами не включено.','Mandatory captain confirmation is not enabled.')}</p>
 {owner&&!locked?<label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={data.rules?.require_confirmation??false} disabled={mutationsDisabled} onChange={e=>void save({action:'configure',required:e.target.checked})}/>{text('Требовать подтверждение результатов капитанами','Require captain confirmation')}</label>:null}
 {owner?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'assign_referee',user_id:f.get('user_id'),enabled:f.get('enabled')==='yes'});}}><label>{text('Судья турнира · зарегистрированный участник','Tournament referee · registered participant')}<select name="user_id" className={field} required><option value="">{text('Выберите участника','Select a participant')}</option>{[...new Map(players.map(p=>[p.user_id,p])).values()].map(p=><option key={p.user_id} value={p.user_id}>{p.nickname}{data.referees.some(r=>r.user_id===p.user_id)?text(' · судья',' · referee'):''}</option>)}</select></label><select name="enabled" aria-label={text('Действие с ролью судьи','Referee role action')} className={field}><option value="yes">{text('Назначить','Assign')}</option><option value="no">{text('Снять роль','Remove role')}</option></select><p className="text-sm text-white/70">{text('Судья не может рассматривать собственный матч. Роль не даёт доступ к настройкам, составам и наградам.','Referees cannot adjudicate their own matches. This role does not grant access to settings, rosters or awards.')}</p><button disabled={mutationsDisabled} className={button}>{text('Сохранить роль','Save role')}</button></form>:null}
 {state?state.matches.filter(m=>m.a&&m.b&&['ready','finished'].includes(m.status)).map(m=>{const entry=data.captainEntries.find(e=>e===m.a||e===m.b),report=data.reports.find(r=>r.match_id===m.id&&r.is_current),votes=data.confirmations.filter(c=>c.report_id===report?.id),participant=players.some(p=>p.user_id===data.userId&&[m.a,m.b].includes(p.entry_id)),judge=!participant&&(owner||data.referees.some(r=>r.user_id===data.userId));return entry||report||judge?<article key={m.id} className="space-y-3 border-t border-white/10 pt-4"><h5 className="font-bold">{m.id} · {name(m.a!)} — {name(m.b!)}</h5>{state.game==='dota2'&&state.config?.bestOf===3&&rosterSize===5&&(entry||judge)?<DotaSeriesCards key={id+':'+m.id+':'+data.userId} tournament={id} match={m.id} ru={ru}/>:null}{report?<>{reportDetails(report,votes)}{report.decided_by?<p className="break-words text-sm">{text('Решение судьи','Referee decision')}: {report.decision_reason}</p>:null}
 {entry?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'confirm',match_id:m.id,entry_id:entry,report_id:report.id,accepted:f.get('accepted')==='yes',reason:f.get('reason')});}}><label>{text('Подтверждение протокола','Report confirmation')}<select name="accepted" className={field}><option value="yes">{text('Подтверждаю счёт','Confirm score')}</option><option value="no">{text('Оспариваю счёт','Dispute score')}</option></select></label><label>{text('Комментарий / основание возражения','Comment / reason for dispute')}<textarea name="reason" className={field} maxLength={2000}/></label><button disabled={mutationsDisabled} className={button}>{text('Сохранить решение капитана','Save captain response')}</button></form>:null}
 {judge?decisionForm(m.id,report.id):null}</>:null}
 {entry?<form className="space-y-3" onSubmit={e=>submit(e,m.id,entry)}><p className="text-sm text-white/70">{state.game==='fc'?text('Голы матча; пенальти указываются отдельно при необходимости.','Match goals; enter shootout scores separately if needed.'):text('Количество побед в серии.','Number of wins in the series.')}</p><div className="grid grid-cols-2 gap-3"><label>{name(m.a!)}<input type="number" name="a" className={field} min={0} max={1000} step={1} required/></label><label>{name(m.b!)}<input type="number" name="b" className={field} min={0} max={1000} step={1} required/></label>{state.game==='fc'?<><label>{text('Пенальти · первая сторона','Shootout · first side')}<input name="pa" type="number" min={0} max={1000} step={1} className={field}/></label><label>{text('Пенальти · вторая сторона','Shootout · second side')}<input name="pb" type="number" min={0} max={1000} step={1} className={field}/></label></>:null}</div><label>{text('Доказательства: описание, ссылка на запись или скриншот','Evidence: description, recording or screenshot link')}<textarea name="evidence" className={field} maxLength={2000}/></label><p className="text-sm text-white/70">{text('Новый счёт отменяет прежние подтверждения. Он не меняет сетку автоматически.','A new report requires fresh confirmations. It does not update the bracket automatically.')}</p><button disabled={mutationsDisabled} className={button}>{text('Отправить протокол','Submit report')}</button></form>:null}</article>:null;}):<p>{text('Протоколы появятся после запуска сетки.','Reports become available after bracket launch.')}</p>}</>:null}
 </section>;
}
