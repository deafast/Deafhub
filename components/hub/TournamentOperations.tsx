'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import TournamentCheckin from './TournamentCheckin';
import TournamentAutoAdmission from './TournamentAutoAdmission';
import TournamentResults from './TournamentResults';
type Policy={version:string;body:string;require_acceptance:boolean;bronze:string};
export type Award={id:string;batch_id:string;entry_id:string;recipient_id:string|null;place:number;game:string;tournament_title:string;team_name:string;nickname:string;avatar_url:string|null;created_at:string;hub_award_batches?:{status:string;revoke_reason:string|null}};
type Data={reserves?:{entry_id:string;user_id:string;nickname:string}[];assistant?:boolean;userId:string;policy:Policy|null;players:{entry_id:string;user_id:string;nickname:string}[];attestations:{entry_id:string;user_id:string;accepted:boolean;policy_version:string}[];reviews:{entry_id:string;approved:boolean;policy_version:string;reason:string}[];batches:{id:string;status:string;created_at:string;revoke_reason:string|null}[];awards:Award[];audit:{id:number;action:string;created_at:string}[];engineAudit:{revision:number;command:{type:string;match?:string;reason?:string};created_at:string}[]};
const field='mt-2 block w-full rounded-xl border border-white/15 bg-background p-3 text-white';
const button='rounded-xl bg-primary px-4 py-3 font-bold text-background disabled:opacity-40';
export function AwardCards({awards,ru,batchStatus}:{awards:Award[];ru:boolean;batchStatus?:string}){
 return <div className="grid gap-3 sm:grid-cols-2">{awards.map(a=><article key={a.id} className="min-w-0 break-words rounded-2xl border border-white/10 bg-popover p-4"><p className="text-sm text-primary">{a.place} {ru?'место':'place'} · {a.game.toUpperCase()}{(batchStatus??a.hub_award_batches?.status)==='revoked'?` · ${ru?'Отозвана':'Revoked'}`:batchStatus==='issued'?(ru?' · Выдана':' · Issued'):''}</p><h4 className="mt-2 font-bold">{a.tournament_title}</h4><div className="mt-3 flex items-center gap-3">{a.avatar_url? /* Snapshot URL is restricted to provider avatar hosts in the database. */
 // eslint-disable-next-line @next/next/no-img-element
 <img src={a.avatar_url} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full"/>:null}<p>{a.nickname} · {a.team_name}</p></div><p className="mt-2 text-xs text-white/50">{new Date(a.created_at).toLocaleDateString(ru?'ru-RU':'en-GB')}</p></article>)}</div>;
}
export function ProfileAwards({ru}:{ru:boolean}){
 const [awards,setAwards]=useState<Award[]|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const [game,setGame]=useState(''),[place,setPlace]=useState(''),[query,setQuery]=useState('');
 const visible=(awards||[]).filter(a=>(!game||a.game===game)&&(!place||String(a.place)===place)&&`${a.tournament_title} ${a.team_name}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b)=>b.created_at.localeCompare(a.created_at));
 const fetching=useRef(false),request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 async function load(){if(fetching.current)return;fetching.current=true;const abort=new AbortController();request.current=abort;setLoading(true);setError('');try{const r=await fetch('/api/tournament-operations?profile=me',{cache:'no-store',signal:abort.signal});if(abort.signal.aborted)return;if(r.status===401){setAwards(null);setGame('');setPlace('');setQuery('');throw new Error('Sign in required');}const d=await r.json();if(abort.signal.aborted)return;if(!r.ok)throw new Error(d.error);setAwards(d.awards);setError('');}catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Unavailable');}finally{fetching.current=false;if(!abort.signal.aborted)setLoading(false);}}
 return <details className="rounded-2xl border border-white/10 bg-popover p-5" onToggle={e=>{if(e.currentTarget.open&&awards===null)void load();}}><summary className="cursor-pointer font-bold">{ru?'Мои награды':'My awards'}</summary>{error?<p role="alert" className="mt-3 text-red-300">{error==='Sign in required'?(ru?'Войдите снова, чтобы посмотреть награды.':'Sign in again to view awards.'):error}</p>:null}<button type="button" disabled={loading} className="mt-3 block text-sm text-primary disabled:opacity-40" onClick={()=>void load()}>{loading?(ru?'Загрузка…':'Loading…'):(ru?'Обновить награды':'Refresh awards')}</button>{awards?.length?<div className="mt-4 grid gap-3 sm:grid-cols-3"><label>{ru?'Турнир или команда':'Tournament or team'}<input type="search" className={field} value={query} onChange={e=>setQuery(e.target.value)}/></label><label>{ru?'Игра':'Game'}<select className={field} value={game} onChange={e=>setGame(e.target.value)}><option value="">{ru?'Все игры':'All games'}</option>{[...new Set(awards.map(a=>a.game))].sort().map(g=><option key={g} value={g}>{g.toUpperCase()}</option>)}</select></label><label>{ru?'Место':'Place'}<select className={field} value={place} onChange={e=>setPlace(e.target.value)}><option value="">{ru?'Все места':'All places'}</option>{[1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label><button type="button" className="text-left text-sm text-primary" onClick={()=>{setQuery('');setGame('');setPlace('');}}>{ru?'Сбросить фильтры':'Reset filters'}</button><p role="status" className="text-sm text-white/60">{ru?'Показано':'Showing'}: {visible.length}/{awards.length}</p></div>:null}<div className="mt-4">{awards?.length?(visible.length?<AwardCards awards={visible} ru={ru}/>:<p role="status">{ru?'По выбранным фильтрам наград нет.':'No awards match these filters.'}</p>):<p className="text-white/60">{awards===null?(loading?(ru?'Загрузка…':'Loading…'):(ru?'Нажмите «Обновить награды» для загрузки.':'Select Refresh awards to load.') ):(ru?'Наград пока нет.':'No awards yet.')}</p>}</div></details>;
}
type OperationsProps={focusEntries?:boolean;onEntriesFocused?:()=>void;focusCheckin?:boolean;onCheckinFocused?:()=>void;disputesOnly?:boolean;dota5?:boolean;id:string;owner:boolean;ru:boolean;status:string;locked:boolean;entries:{id:string;status:string}[];name:(id:string)=>string;onSaved:()=>Promise<void>};
type PendingSync='saved'|'unknown'|null;

export default function TournamentOperations(props:OperationsProps){
 return <Operations key={JSON.stringify([props.id,props.owner,Boolean(props.disputesOnly)])} {...props}/>;
}

function Operations({id,owner,ru,status,locked,entries,name,onSaved,dota5=false,disputesOnly=false,focusCheckin=false,onCheckinFocused,focusEntries=false,onEntriesFocused}:OperationsProps){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(false),[loading,setLoading]=useState(false);
 const fetching=useRef(false);
 const dataGeneration=useRef(0);
 const sessionGeneration=useRef(0);
 const loadingOwner=useRef(0);
 const request=useRef<AbortController|null>(null);
 const active=useRef(true),saving=useRef(false);
 const pending=useRef<PendingSync>(null);
 const [pendingSync,setPendingSync]=useState<PendingSync>(null);
 function markSync(value:PendingSync){
  pending.current=value;
  setPendingSync(value);
 }
 useEffect(()=>{active.current=true;return()=>{active.current=false;request.current?.abort();};},[]);
 const text=(r:string,e:string)=>ru?r:e;
 function expire(){
  dataGeneration.current++;
  sessionGeneration.current++;
  request.current?.abort();
  setData(null);
  setNotice(false);
  markSync(null);
  setError('Sign in required');
 }

 async function read(force=false):Promise<Data|null>{
  if(!active.current||(fetching.current&&!force))return null;
  request.current?.abort();
  const abort=new AbortController();
  request.current=abort;
  fetching.current=true;
  const generation=++dataGeneration.current;
  loadingOwner.current=generation;
  const current=()=>!abort.signal.aborted&&active.current&&generation===dataGeneration.current;
  setLoading(true);
  try{
   const response=await fetch(`/api/tournament-operations?id=${id}`,{cache:'no-store',signal:abort.signal});
   if(!current())return null;
   if(response.status===401){expire();return null;}
   const value=await response.json();
   if(!current())return null;
   if(!response.ok)throw new Error('Operations load failed');
   return value;
  }catch{
   if(!current())return null;
   throw new Error('Operations load failed');
  }finally{
   if(active.current&&loadingOwner.current===generation){
    fetching.current=false;
    setLoading(false);
   }
  }
 }

 async function load(){
  if(saving.current||fetching.current)return;
  setError('');
  setNotice(false);
  try{
   const value=await read();
   if(value&&active.current)setData(value);
  }catch{
   if(active.current)setError('Operations load failed');
  }
 }

 async function synchronize(current:()=>boolean){
  try{
   const value=await read(true);
   if(!value||!current())return;
   await onSaved();
   if(!current())return;
   setData(value);
   setNotice(pending.current==='saved');
   markSync(null);
  }catch(e){
   if(current()&&e instanceof Error&&e.message==='Sign in required')expire();
  }
 }

 async function retry(){
  if(!active.current||saving.current||!pending.current)return;
  saving.current=true;
  const session=sessionGeneration.current;
  setBusy(true);
  try{
   await synchronize(()=>active.current&&session===sessionGeneration.current);
  }finally{
   saving.current=false;
   if(active.current)setBusy(false);
  }
 }

 async function save(payload:Record<string,unknown>){
  if(!active.current||saving.current||pending.current)return;
  saving.current=true;
  const session=sessionGeneration.current;
  const current=()=>active.current&&session===sessionGeneration.current;
  setBusy(true);setError('');setNotice(false);
  try{
   const response=await fetch('/api/tournament-operations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(!current())return;
   if(response.status===401){expire();return;}
   const result=await response.json();
   if(!current())return;
   if(response.status>=400&&response.status<500&&response.status!==408&&result?.error!=='Could not save. Check rules and permissions.'){
    setError(result?.error||'Could not save');
    return;
   }
   const confirmed=result?.saved===true||(payload.action==='issue_awards'&&typeof result?.batch_id==='string'&&Boolean(result.batch_id));
   if(!response.ok||!confirmed){markSync('unknown');return;}
   markSync('saved');
   await synchronize(current);
  }catch{
   if(current())markSync('unknown');
  }finally{
   saving.current=false;
   if(active.current)setBusy(false);
  }
 }
 const actionsDisabled=busy||pendingSync!==null;
 function policySubmit(event:FormEvent<HTMLFormElement>){event.preventDefault();const f=new FormData(event.currentTarget);void save({action:'set_policy',tournament_id:id,body:f.get('body'),bronze:f.get('bronze'),require_acceptance:f.get('require_acceptance')==='on'});}
 const entryHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  if(!focusEntries||!data||(!owner&&!data.assistant))return;
  entryHeading.current?.focus({preventScroll:true});
  entryHeading.current?.scrollIntoView({block:'start',behavior:'instant'});
  onEntriesFocused?.();
 },[data,focusEntries,owner,onEntriesFocused]);
 const [entryQuery,setEntryQuery]=useState(''),[entryStatus,setEntryStatus]=useState('');
 const visibleEntries=entries.filter(e=>(!entryStatus||e.status===entryStatus)&&`${name(e.id)} ${(data?.players||[]).filter(p=>p.entry_id===e.id).map(p=>p.nickname).join(' ')}`.toLocaleLowerCase().includes(entryQuery.trim().toLocaleLowerCase()));
 const policy=data?.policy;
 const bronze=(value:string)=>({none:text('Без третьего места','No third place'),shared_semifinal:text('Два третьих места: проигравшие полуфиналов Single','Two bronze awards: Single semifinal losers'),lower_final:text('Третье место: проигравший финала нижней сетки Double','Third place: Double lower-bracket final loser'),bronze_match:text('Третье место: победитель отдельного матча Single','Third place: winner of a separate Single bronze match')}[value]||value);
 const actionLabel=(a:string)=>({set_policy:text('Опубликованы условия участия','Participation rules published'),attest:text('Подтверждены условия участником','Player confirmation'),review_eligibility:text('Проверена заявка','Entry reviewed'),set_auto_admission:text('Изменена настройка автоматического допуска','Automatic admission setting changed'),auto_admit:text('Проверенная заявка допущена автоматически','Reviewed entry admitted automatically'),issue_awards:text('Выданы награды','Awards issued'),revoke_awards:text('Награды отозваны','Awards revoked'),launch:text('Запущен турнир','Tournament launched'),qualify:text('Опубликована квалификация','Qualification published'),result:text('Записан результат','Result recorded')}[a]||a);
 if(disputesOnly)return <details className="space-y-3" onToggle={e=>{if(e.currentTarget.open&&!data)void load();}}>
 <summary className="min-h-11 cursor-pointer text-primary">{text('Открыть споры турнира','Open tournament disputes')}</summary>
 {error?<p role="alert">{text('Не удалось загрузить данные турнира.','Could not load tournament data.')}</p>:null}
 {!data?<button type="button" className="min-h-11 text-primary" disabled={loading} onClick={()=>void load()}>{loading?text('Загрузка…','Loading…'):text('Повторить загрузку','Retry loading')}</button>:null}
 {data&&<TournamentResults id={id} owner={owner} ru={ru} locked={locked} players={data.players} name={name} disputesOnly/>}
 </details>;
 return <details data-operations="" className="border-t border-white/10 pt-4" onToggle={e=>{if(e.currentTarget.open&&!data)void load();}}><summary className="cursor-pointer text-primary">{owner?text('Панель организатора: условия, заявки, награды и журнал','Organizer panel: rules, entries, awards and audit'):text('Условия участия и награды','Participation rules and awards')}</summary>
 {error?<p role="alert" className="mt-3 text-red-300">{error==='Sign in required'?text('Войдите снова, чтобы открыть условия и награды.','Sign in again to view rules and awards.'):error==='Operations load failed'?text('Не удалось загрузить условия и награды.','Could not load rules and awards.'):error}</p>:null}{notice?<p role="status" className="mt-3 text-primary">{text('Сохранено.','Saved.')}</p>:null}
 {pendingSync&&!busy&&<p role="status">{pendingSync==='saved'
  ?text('Сохранено, но данные турнира ещё не обновились. Повторите обновление.','Saved, but tournament data could not be refreshed yet. Retry the refresh.')
  :text('Не удалось подтвердить сохранение. Обновите данные и проверьте результат перед повтором.','Saving could not be confirmed. Refresh the data and check the result before trying again.')}</p>}
 <button type="button" disabled={busy||loading} className="mt-3 text-sm text-primary" onClick={()=>void (pendingSync?retry():load())}>{pendingSync?text('Повторить обновление','Retry refresh'):loading?text('Загрузка…','Loading…'):error==='Operations load failed'?text('Повторить','Retry'):text('Обновить','Refresh')}</button>
 {data?<div className="mt-4 space-y-5">
 {owner?<form className="space-y-2" onSubmit={event=>{
  event.preventDefault();
  const values=new FormData(event.currentTarget);
  void save({action:'assign_assistant',tournament_id:id,subject:values.get('subject'),enabled:values.get('enabled')==='yes'});
 }}>
  <label className="block">{text('ID аккаунта помощника','Assistant account ID')}<input name="subject" required className={field} /></label>
  <select name="enabled" className={field} aria-label={text('Действие с ролью помощника','Assistant role action')}><option value="yes">{text('Назначить','Assign')}</option><option value="no">{text('Отозвать','Revoke')}</option></select>
  <button className={button} disabled={actionsDisabled}>{text('Сохранить роль помощника','Save assistant role')}</button>
 </form>:null}
 {dota5?<section className="space-y-3">
  <h4 className="font-bold">{text('Запасные Dota 2','Dota 2 reserves')}</h4>
  {(data.reserves??[]).map(reserve=><p key={reserve.user_id}>{name(reserve.entry_id)} · {reserve.nickname}</p>)}
  {(owner||data.assistant)&&!locked&&status!=='finished'?<form className="space-y-2" onSubmit={event=>{
   event.preventDefault();
   const values=new FormData(event.currentTarget);
   void save({action:'assign_dota_reserve',entry_id:values.get('entry_id'),subject:values.get('subject'),enabled:values.get('enabled')==='yes'});
  }}>
   <label>{text('Команда','Team')}<select name="entry_id" className={field} required><option value="">—</option>{entries.filter(entry=>entry.status!=='rejected').map(entry=><option key={entry.id} value={entry.id}>{name(entry.id)}</option>)}</select></label>
   <label>{text('ID аккаунта запасного со Steam','Steam-linked reserve account ID')}<input name="subject" required className={field}/></label>
   <select name="enabled" aria-label={text('Действие с запасным','Reserve action')} className={field}><option value="yes">{text('Добавить','Add')}</option><option value="no">{text('Удалить','Remove')}</option></select>
   <button className={button} disabled={actionsDisabled}>{text('Сохранить запасного','Save reserve')}</button>
  </form>:null}
 </section>:null}
 <TournamentAutoAdmission id={id} owner={owner} ru={ru} locked={locked||status==='finished'} onSaved={onSaved}/>
 <TournamentResults id={id} owner={owner} ru={ru} locked={locked||status==='finished'} players={data.players} name={name}/>
 <TournamentCheckin id={id} owner={owner} ru={ru} locked={locked||status==='finished'} userId={data.userId} players={data.players} entries={entries} policyVersion={data.policy?.version??null} name={name} focusSection={focusCheckin} onFocused={onCheckinFocused}/>
 {policy?<section><h4 className="font-bold">{text('Условия участия','Participation rules')}</h4><p className="mt-3 whitespace-pre-wrap text-sm text-white/70">{policy.body}</p><p className="mt-3 text-sm text-primary">{bronze(policy.bronze)}</p><p className="mt-2 text-sm text-white/60">{policy.require_acceptance?text('Каждый игрок подтверждает условия сам. Затем организатор проверяет заявку.','Each player confirms the rules individually. The organizer then reviews the entry.'):text('Организатор проверит заявку. Отдельно подтверждать условия не нужно.','The organizer reviews entries. Separate player confirmation is not required.')}</p></section>:<p className="text-white/60">{text('До запуска организатор должен опубликовать условия участия и правило третьего места.','Publish participation and third-place rules before launch.')}</p>}
 {owner&&!locked&&status!=='finished'?<form key={policy?.version||'new'} onSubmit={policySubmit} className="space-y-4"><label className="block">{text('Условия для участников','Participation criteria')}<textarea name="body" className={field} minLength={20} maxLength={6000} rows={5} required defaultValue={policy?.body||text('Турнир для глухих и слабослышащих игроков. Участник самостоятельно подтверждает соответствие опубликованному регламенту. Медицинские документы, диагнозы и сведения о лечении не запрашиваются. Организатор рассматривает спорные заявки по опубликованным правилам. Страна проживания сама по себе не является основанием для отказа.','This tournament is for deaf and hard-of-hearing players. Players confirm that they meet the published rules. Medical documents, diagnoses and treatment information are not requested. The organizer reviews disputed entries under the published rules. Country of residence alone is not a reason for rejection.')}/></label><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="require_acceptance" defaultChecked={policy?.require_acceptance??true}/>{text('Требовать личное подтверждение каждого игрока и проверку организатором','Require each player confirmation and organizer review')}</label><label className="block">{text('Третье место по регламенту','Third place under the regulations')}<select name="bronze" className={field} required defaultValue={policy?.bronze||''}><option value="" disabled>{text('Выберите правило','Choose a rule')}</option>{['none','shared_semifinal','lower_final','bronze_match'].map(v=><option key={v} value={v}>{bronze(v)}</option>)}</select></label><p className="text-xs text-white/50">{text('Изменение условий отменяет актуальность прежних подтверждений и проверок. После запуска условия фиксируются.','Changing rules makes earlier confirmations and reviews outdated. Rules freeze at launch.')}</p><button className={button} disabled={actionsDisabled}>{text('Опубликовать условия','Publish rules')}</button></form>:null}
 {policy?data.players.filter(p=>p.user_id===data.userId).map(p=>{const accepted=data.attestations.some(a=>a.entry_id===p.entry_id&&a.user_id===data.userId&&a.accepted&&a.policy_version===policy.version);return <form key={p.entry_id} className="space-y-3 rounded-2xl border border-white/10 p-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'attest',entry_id:p.entry_id,policy_version:policy.version,accepted:f.get('accepted')==='on'});}}><p className="font-bold">{name(p.entry_id)} · {p.nickname}</p><label className="flex items-start gap-3 text-sm"><input name="accepted" type="checkbox" defaultChecked={accepted} key={policy.version+String(accepted)} disabled={locked||status==='finished'}/>{text('Я прочитал действующие условия и подтверждаю, что подхожу под них.','I have read the current rules and confirm that I meet them.')}</label><p className="text-sm text-white/60">{accepted?text('Подтверждено','Confirmed'):text('Ожидает подтверждения','Awaiting confirmation')}</p>{!locked&&status!=='finished'?<button className={button} disabled={actionsDisabled}>{text('Сохранить подтверждение','Save confirmation')}</button>:null}</form>;}):null}
 {owner||data.assistant?<section className="space-y-4"><h4 ref={entryHeading} tabIndex={-1} className="scroll-mt-24 font-bold">{text('Проверка заявок','Entry review')}</h4><div className="flex flex-wrap gap-4 text-sm text-white/60"><p>{text('На проверке','Pending')}: {entries.filter(e=>e.status==='pending').length}</p><p>{text('Допущено','Approved')}: {entries.filter(e=>e.status==='approved').length}</p><p>{text('Отклонено','Rejected')}: {entries.filter(e=>e.status==='rejected').length}</p></div><div className="grid gap-3 sm:grid-cols-2"><label>{text('Команда или игрок','Team or player')}<input type="search" className={field} value={entryQuery} onChange={e=>setEntryQuery(e.target.value)}/></label><label>{text('Статус заявки','Entry status')}<select className={field} value={entryStatus} onChange={e=>setEntryStatus(e.target.value)}><option value="">{text('Все заявки','All entries')}</option><option value="pending">{text('На проверке','Pending')}</option><option value="approved">{text('Допущено','Approved')}</option><option value="rejected">{text('Отклонено','Rejected')}</option></select></label><button type="button" className="text-left text-sm text-primary" onClick={()=>{setEntryQuery('');setEntryStatus('');}}>{text('Сбросить фильтры','Reset filters')}</button><p role="status" className="text-sm text-white/60">{text('Показано','Showing')}: {visibleEntries.length}/{entries.length}</p></div>{!visibleEntries.length?<p role="status" className="text-white/60">{entries.length?text('Заявки не найдены. Измените поиск или сбросьте фильтры.','No entries match. Change the search or reset filters.'):text('Заявок пока нет.','No entries yet.')}</p>:null}{visibleEntries.map(entry=>{const players=data.players.filter(p=>p.entry_id===entry.id);
 const acceptedIds=new Set(data.attestations.filter(a=>a.entry_id===entry.id&&a.accepted&&a.policy_version===policy?.version).map(a=>a.user_id));
 const count=players.filter(p=>acceptedIds.has(p.user_id)).length,review=data.reviews.find(r=>r.entry_id===entry.id&&r.policy_version===policy?.version),staleReview=data.reviews.some(r=>r.entry_id===entry.id&&r.policy_version!==policy?.version),staleCount=data.attestations.filter(a=>a.entry_id===entry.id&&a.accepted&&a.policy_version!==policy?.version).length;return <div key={entry.id} className="rounded-2xl border border-white/10 p-4"><p className="font-bold">{name(entry.id)}</p>
 {policy?.require_acceptance&&players.length?<ul className="mt-2 space-y-1 break-words text-sm">
 {players.map(player=>{
  const accepted=acceptedIds.has(player.user_id);
  const stale=!accepted&&data.attestations.some(a=>a.entry_id===entry.id&&a.user_id===player.user_id&&a.accepted&&a.policy_version!==policy.version);
  return <li key={player.user_id}>{player.nickname} — {accepted?text('Принято','Accepted'):text('Не принято','Not accepted')}{stale?text(' (принята прежняя версия)',' (previous version accepted)'):null}</li>;
 })}
 </ul>:<p className="mt-2 text-sm text-white/60">{players.map(p=>p.nickname).join(', ')||'—'}</p>}
 <p className="mt-2 text-sm">{text('Подтверждения','Confirmations')}: {count}/{players.length} · {review?.approved?text('Соответствие проверено','Criteria checked'):review?.approved===false?text('Не соответствует условиям','Does not meet criteria'):text('Требуется проверка','Review required')}</p>{review?<p className="mt-2 break-words text-sm text-white/60">{text('Основание','Reason')}: {review.reason}</p>:null}{staleCount||staleReview?<p className="mt-2 text-sm text-white/60">{text('Условия изменены: прежние подтверждения или проверка устарели. Требуется повторное подтверждение актуальной версии.','Rules changed: earlier confirmations or review are outdated. Confirm the current version again.')}</p>:null}{policy?.require_acceptance?<p className="mt-2 text-sm text-white/60">{count<players.length||players.length===0?text('Ожидаются личные подтверждения игроков.','Waiting for player confirmations.'):!review?.approved?text('Игроки подтвердили условия. Проверьте заявку как организатор.','The players have confirmed the rules. Review the entry as organizer.'):text('Условия подтверждены. Статус допуска смотрите в списке заявок.','Participation rules confirmed. Check the entries list for the approval status.')}</p>:null}{policy&&!locked&&status!=='finished'?<form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({action:'review_eligibility',entry_id:entry.id,policy_version:policy.version,approved:f.get('approved')==='yes',reason:f.get('reason')});}}><label className="block">{text('Решение по условиям участия','Criteria decision')}<select key={policy.version+String(review?.approved)} className={field} name="approved" defaultValue={review?.approved===false?'no':'yes'}><option value="yes">{text('Соответствует','Meets criteria')}</option><option value="no">{text('Не соответствует','Does not meet criteria')}</option></select></label><label className="block">{text('Причина решения по правилам турнира. Без медицинских данных.','Reason under the tournament rules. Leave out medical information.')}<input key={policy.version+(review?.reason||'')} defaultValue={review?.reason||''} name="reason" className={field} minLength={3} maxLength={500} required/></label><button disabled={actionsDisabled} className={button}>{text('Сохранить проверку','Save review')}</button><p className="text-xs text-white/50">{text('Если автодопуск выключен, подтвердите допуск кнопкой «Допустить» в списке заявок.','If automatic approval is off, select Approve in the entries list to admit the entry.')}</p></form>:null}</div>;})}</section>:null}
 <section className="space-y-4"><h4 className="font-bold">{text('Награды турнира','Tournament awards')}</h4>{data.batches.map(b=><div key={b.id}><p className="mb-3 text-sm text-primary">{b.status==='issued'?text('Выданы','Issued'):text('Отозваны','Revoked')}{b.revoke_reason?` · ${b.revoke_reason}`:''}</p><AwardCards batchStatus={b.status} awards={data.awards.filter(a=>a.batch_id===b.id)} ru={ru}/></div>)}{!data.batches.length?<p className="text-white/60">{text('Награды ещё не выдавались.','No awards issued yet.')}</p>:null}
 {owner&&status==='finished'&&!data.batches.some(b=>b.status==='issued')?<><p className="text-xs text-white/50">{text('Места берутся из завершённой сетки. Награду получит каждый игрок зарегистрированного состава. Ник, команда и доступный аватар сохраняются на момент выдачи. Это цифровая награда без денежных выплат.','Placements come from the completed bracket. Every registered roster member receives an award. Nickname, team and available avatar are saved at issuance. These are digital awards without payouts.')}</p><button className={button} disabled={actionsDisabled} onClick={()=>void save({action:'issue_awards',tournament_id:id})}>{text('Выдать награды по результатам','Issue result-based awards')}</button></>:null}
 {owner&&data.batches.some(b=>b.status==='issued')?<form className="space-y-3" onSubmit={e=>{e.preventDefault();void save({action:'revoke_awards',tournament_id:id,reason:new FormData(e.currentTarget).get('reason')});}}><label className="block">{text('Причина отзыва перед исправлением результатов','Revocation reason before correcting results')}<input className={field} name="reason" minLength={3} maxLength={500} required/></label><button className={button} disabled={actionsDisabled}>{text('Отозвать награды с сохранением истории','Revoke awards and keep history')}</button></form>:null}</section>
 {owner?<details><summary className="cursor-pointer text-primary">{text('Последние 100 событий','Latest 100 events')}</summary>{!data.audit.length&&!data.engineAudit.length?<p className="mt-3 text-sm text-white/70">{text('В журнале пока нет событий.','No events in the log yet.')}</p>:<ul className="mt-3 space-y-2 text-sm text-white/60">{[...data.audit.map(a=>({id:'o'+a.id,source:text('Организация','Organization'),label:actionLabel(a.action),at:a.created_at})),...data.engineAudit.map(a=>({id:'e'+a.revision,source:text('Сетка','Bracket'),label:`${actionLabel(a.command.type)}${a.command.match?' · '+a.command.match:''}${a.command.reason?' · '+a.command.reason:''}`,at:a.created_at}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,100).map(a=><li key={a.id}>{new Date(a.at).toLocaleString(ru?'ru-RU':'en-GB')} · {a.source} · {a.label}</li>)}</ul>}</details>:null}
 </div>:<p role="status" className="mt-3 text-white/60">{loading?text('Загрузка…','Loading…'):error?text('Не удалось загрузить. Нажмите «Обновить».','Could not load. Select Refresh.'):text('Откройте раздел для загрузки.','Open this section to load it.')}</p>}
 </details>;
}
