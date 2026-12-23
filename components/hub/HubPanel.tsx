'use client';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import MatchResultRow from './MatchResultRow';
import LiveMatches from './LiveMatches';
import MatchNotices from './MatchNotices';
import TournamentEngine from './TournamentEngine';
import TournamentOverview from './TournamentOverview';
import ProfileHonors from './ProfileHonors';
import DotaDuelBanner from './DotaDuelBanner';
import DotaCupTile from './DotaCupTile';
import TeamsDirectory from './TeamsDirectory';
import FcRegistrationForm from './FcRegistrationForm';
import DotaCupDrafts from './DotaCupDrafts';
import OrganizerAttention from './OrganizerAttention';
import SeasonRankingStatus from './SeasonRankingStatus';
import GameFilter, { useGameFilter } from './GameFilter';
import { filterTournaments } from '@/lib/tournament-filters';
import {fcLevelLabel} from '@/lib/tournament/fc-levels';
import { ownMatchHistory,matchDateLabel } from '@/lib/hub-history';
import TournamentOperations,{ProfileAwards} from './TournamentOperations';
import { useLanguageStore } from '@/store/useLanguageStore';
import type { HubData, HubMatch } from '@/lib/hub-types';
const field='mt-2 block w-full rounded-xl border border-white/15 bg-background p-3 text-white';
const card='rounded-2xl border border-white/10 bg-popover p-5';
const button='rounded-xl bg-primary px-4 py-3 font-bold text-background disabled:opacity-40';
type Section='teams'|'tournaments'|'matches'|'stats';
type PendingCatalog='saved'|'unknown'|null;
export default function HubPanel({section,own=false,headingLevel=2,profileShowcase=false,organizerView=false}:{organizerView?:boolean;section:Section;own?:boolean;headingLevel?:1|2;profileShowcase?:boolean}) {
 const Heading=headingLevel===1?'h1':'h2';
 const ru=useLanguageStore(s=>s.language==='ru');
 const [data,setData]=useState<HubData|null>(null);
 const [error,setError]=useState(''); const [notice,setNotice]=useState(false);
 const [refreshFailed,setRefreshFailed]=useState(false),[refreshing,setRefreshing]=useState(false);
 const livePage=section==='matches'&&!own&&!organizerView;
 const draftId=useId();
 const [disputeTournament,setDisputeTournament]=useState('');
 const [attentionTournament,setAttentionTournament]=useState('');
 const [launchTournament,setLaunchTournament]=useState('');
 const [entryTournament,setEntryTournament]=useState('');
 const [scheduleTournament,setScheduleTournament]=useState('');
 const [jump,setJump]=useState<{id:string;target:'entries'|'checkin'|'launch'|'schedule'}|null>(null);
 const draftPanel=useRef<HTMLDetailsElement>(null);
 const [busy,setBusy]=useState(false); const [retrying,setRetrying]=useState(false); const [loading,setLoading]=useState(true); const [unauth,setUnauth]=useState(false);
 useEffect(()=>{
  if(!data||section!=='tournaments'||typeof document==='undefined')return;
  const id=new URLSearchParams(window.location.search).get('tournament');
  if(!id)return;
  const card=document.getElementById('tournament-'+id);
  const details=card?.querySelector<HTMLDetailsElement>('details[data-tournament-body]');
  if(!details||details.open)return;
  details.open=true;
  const fragment=window.location.hash.slice(1);
  const target=fragment==='check-in'?details.querySelector<HTMLDetailsElement>('[data-operations]'):fragment.startsWith('result-')?document.getElementById(fragment):null;
  if(target?.tagName==='DETAILS')(target as HTMLDetailsElement).open=true;
  (target&&details.contains(target)?target:card)?.scrollIntoView({block:'start'});
 },[data,section]);
 const [creationGame,setCreationGame]=useState('dota2');
 const [query,setQuery]=useState(''); const [game,setGame]=useGameFilter();
 useEffect(()=>{
  if(!jump||query||game!=='all')return;
  const event=document.getElementById('tournament-'+jump.id)?.querySelector<HTMLDetailsElement>('[data-tournament-body]');
  const container=event?.querySelector<HTMLDetailsElement>((jump.target==='launch'||jump.target==='schedule')?'[data-tournament-engine]':'[data-operations]');
  if(!event||!container)return;
  event.open=true;
  container.open=true;
  const matches=jump.target==='schedule'?container.querySelector<HTMLDetailsElement>('[data-engine-matches]'):null;
  if(matches)matches.open=true;
  const target=matches??container;
  target.querySelector('summary')?.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:'instant'});
  if(jump.target==='launch'||jump.target==='schedule')setJump(null);
 },[data,game,query,jump]);
 function openTournamentSection(id:string,target:'entries'|'checkin'|'launch'|'schedule'){
  setQuery('');
  setGame('all');
  setJump({id,target});
 }

 const loadGeneration=useRef(0);
 const sessionGeneration=useRef(0);
 const mutating=useRef(false);
 const pending=useRef<PendingCatalog>(null);
 const [pendingCatalog,setPendingCatalog]=useState<PendingCatalog>(null);
 const markCatalog=useCallback((value:PendingCatalog)=>{
  pending.current=value;
  setPendingCatalog(value);
 },[]);
 const active=useRef(false),reading=useRef<AbortController|null>(null);
 const invalidateLoads=useCallback(()=>{loadGeneration.current++;reading.current?.abort();reading.current=null;},[]);
 const expireSession=useCallback(()=>{sessionGeneration.current++;invalidateLoads();setData(null);setNotice(false);markCatalog(null);setRefreshFailed(false);setRefreshing(false);setUnauth(true);setError('Sign in required');setLoading(false);},[invalidateLoads,markCatalog]);
 const load=useCallback((strict=false)=>{
  if(!active.current)return strict?Promise.reject(new Error('Catalog refresh superseded')):Promise.resolve();
  reading.current?.abort();
  const controller=new AbortController();reading.current=controller;
  if(livePage)setRefreshing(true);
  const generation=++loadGeneration.current;
  const current=()=>active.current&&!controller.signal.aborted&&generation===loadGeneration.current;
  const acceptCurrent=()=>{if(current())return true;if(strict)throw new Error('Catalog refresh superseded');return false;};
  const selected=new URLSearchParams(window.location.search).get('tournament');
  const params=new URLSearchParams();
  if(selected)params.set('tournament',selected);
  if(organizerView)params.set('view','organizer');
  const query=params.toString();
  return fetch('/api/hub'+(query?'?'+query:''),{cache:'no-store',signal:controller.signal})
   .then(async response=>{
    if(!acceptCurrent())return;
    setUnauth(response.status===401);
    if(response.status===401)expireSession();
    if(!response.ok)throw new Error(response.status===401?'Sign in required':'Competition service unavailable');
    const value=await response.json();
    if(livePage&&!Array.isArray(value?.matches))throw new Error('Competition service unavailable');
    if(acceptCurrent()){
     setData(value);setError('');setRefreshFailed(false);
     if(pending.current){
      setNotice(pending.current==='saved');
      markCatalog(null);
     }
    }
   })
   .catch(e=>{
    if(current()){
     if(livePage&&!strict&&!(e instanceof Error&&e.message==='Sign in required'))setRefreshFailed(true);
     else if(!pending.current)setError(e instanceof Error?e.message:'Unavailable');
    }
    if(strict)throw e;
   })
   .finally(()=>{
    if(reading.current===controller)reading.current=null;
    if(current()){setLoading(false);if(livePage)setRefreshing(false);}
   });
 },[livePage,organizerView,expireSession,markCatalog]);
 const refreshCatalog=useCallback(()=>load(true),[load]);
 useEffect(()=>{
  active.current=true;
  if(!livePage||typeof document==='undefined'||document.visibilityState==='visible')void load();
  return()=>{active.current=false;invalidateLoads();};
 },[livePage,load,invalidateLoads]);
 const refreshLive=useCallback(()=>{
  if(!unauth&&typeof document!=='undefined'&&document.visibilityState==='visible'&&!reading.current&&!mutating.current)void load();
 },[load,unauth]);
 useEffect(()=>{
  if(!livePage||typeof document==='undefined')return;
  const timer=setInterval(refreshLive,45_000);
  document.addEventListener('visibilitychange',refreshLive);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refreshLive);};
 },[livePage,refreshLive]);
 async function mutate(payload:Record<string,unknown>) {
  if(!active.current||mutating.current||pending.current)return;
  mutating.current=true;
  const generation=sessionGeneration.current,current=()=>active.current&&generation===sessionGeneration.current;
  setBusy(true);setError('');setNotice(false);
  try{
   const response=await fetch('/api/hub',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(!current())return;
   if(response.status===401){expireSession();return;}
   const result=await response.json();
   if(!current())return;
   if(response.status>=400&&response.status<500&&response.status!==408&&result?.error!=='Could not save. Check fields and permissions.'){
    setError(result?.error||'Could not save');
    return;
   }
   if(!response.ok||result?.saved!==true){invalidateLoads();markCatalog('unknown');return;}
   markCatalog('saved');
   await load();
  }catch{
   if(current()){
    invalidateLoads();
    markCatalog('unknown');
   }
  }finally{
   mutating.current=false;
   if(active.current)setBusy(false);
  }
 }
 const actionsDisabled=busy||pendingCatalog!==null;
 async function submit(event:FormEvent<HTMLFormElement>) {
  event.preventDefault(); if(mutating.current||pending.current)return; const values:Record<string,unknown>=Object.fromEntries(new FormData(event.currentTarget));
  if(values.starts_at) {const date=new Date(String(values.starts_at)); if(!Number.isFinite(date.getTime())) {setError(ru?'Проверьте дату':'Check the date');return;} values.starts_at=date.toISOString();}
  for(const key of ['roster_size','score_a','score_b']) if(key in values) values[key]=Number(values[key]);
  if('accepted' in values) values.accepted=true;
  await mutate(values);
 }
 const text=(r:string,e:string)=>ru?r:e;
 const retry=()=>{
  if(reading.current||mutating.current)return;
  if(section==='matches'&&!data)setLoading(true);
  void load();
 };
 async function retryCatalog(){
  if(reading.current||mutating.current)return;
  setRetrying(true);
  try{await load();}finally{if(active.current)setRetrying(false);}
 }
 const games=<><option value="dota2">Dota 2</option><option value="cs2">CS2</option><option value="fc">EA Sports FC</option></>;
 const title={teams:text('Центр команд','Team center'),tournaments:text('Турниры','Tournaments'),matches:text('Матчи и результаты','Matches and results'),stats:text('Моя статистика DeafHub','My DeafHub statistics')}[section];
 const canManage=(t:HubData['tournaments'][number])=>data!==null&&(data.siteOwner===true||(t.organizer_id===data.userId&&(data.organizerGames?.includes(t.game)??data.organizer)));
 const filteredTournaments=data?filterTournaments(data,game,query,own).filter(t=>!organizerView||canManage(t)):[];
 const seasonCups=filteredTournaments.filter(t=>t.game==='dota2'&&t.roster_size===5&&/(?:сезон|season)\s+1\b/iu.test(t.title));
 const seasonCup=seasonCups.length===1?seasonCups[0]:undefined;
 const cupLabel=seasonCup?.status==='open'?text('Регистрация открыта','Registration open'):
  seasonCup?.status==='closed'?text('Регистрация закрыта','Registration closed'):
  seasonCup?.status==='finished'?text('Завершён','Finished'):
  data&&!query&&seasonCups.length===0?text('Регистрация ещё не объявлена','Registration not yet announced'):
  text('Статус регистрации недоступен','Registration status unavailable');
 function openCupRegistration(){
  if(!seasonCup)return;
  const form=document.getElementById('register-'+seasonCup.id);
  const details=form?.closest('details[data-tournament-body]');
  if(details instanceof HTMLDetailsElement)details.open=true;
  form?.focus();
 }
 const cupTile=game==='dota2'&&!organizerView&&!own?<DotaCupTile status={seasonCup?.status} label={cupLabel} ru={ru} onRegister={openCupRegistration}/>:null;
 const gameFilter=section==='tournaments'?<>{game==='all'?<GameFilter value={game} onChange={setGame} ru={ru}/>:null}<TournamentOverview controls={game!=='all'?<GameFilter value={game} onChange={setGame} ru={ru} hideAll/>:undefined} game={game} data={data} tournaments={filteredTournaments} ru={ru} cupTile={cupTile}/></>:null;
 if(loading) return <div className="space-y-6">{headingLevel===1?<Heading className={section==='tournaments'?'text-3xl font-bold':'sr-only'}>{title}</Heading>:null}{gameFilter}<p role="status">{text('Загрузка…','Loading…')}</p></div>;
 if(!data) return <div className="space-y-6">{section==='tournaments'?<Heading className="text-3xl font-bold">{title}</Heading>:null}{gameFilter}<div className={card}>{section==='tournaments'?<h2 className="text-xl font-bold">{text('Каталог соревнований','Competition catalog')}</h2>:<Heading className="text-xl font-bold">{title}</Heading>}{section==='teams'?<><p className="mt-4 text-base leading-7 text-slate-300">{text('Создайте команду или вступите по приглашению капитана. Составы и коды доступны после входа.', 'Create a team or join with a captain’s invitation. Sign in to view rosters and invitation tools.')}</p><p className="mt-3 text-sm text-primary">Dota 2 · CS2 · EA Sports FC</p></>:null}<p role="status" className="mt-4 text-white/60">{unauth?text('Войдите, чтобы видеть составы, заявки и результаты.','Sign in to view rosters, entries and results.'):section==='matches'?text('Не удалось загрузить матчи.','Could not load matches.'):section==='tournaments'?text('Не удалось загрузить турниры. Нажмите «Повторить».','Could not load tournaments. Select Retry.'):text('Не удалось загрузить данные. Попробуйте позже.','Could not load data. Please try later.')}</p>{unauth?<Link href="/sign-in" className="mt-5 inline-flex min-h-11 items-center text-primary">{text('Войти','Sign in')}</Link>:<button className="mt-5 min-h-11 text-primary" onClick={retry}>{section==='matches'?text('Повторить загрузку','Retry loading'):text('Повторить','Retry')}</button>}</div></div>;
 const nonLiveMatches=section==='matches'&&!own?data.matches.filter(match=>match.status!=='live'):[];
 const myTeams=data.teams.filter(t=>data.members.some(m=>m.team_id===t.id&&m.user_id===data.userId));
 const ownIds=new Set(data.ownEntryIds);
 const showFcDraftLimit=section==='tournaments'&&organizerView&&(data.siteOwner===true||data.organizerGames?.includes('fc')===true);
 const showCs2DraftLimit=section==='tournaments'&&organizerView&&(data.siteOwner===true||data.organizerGames?.includes('cs2')===true);
 const canCreateDraft=section==='tournaments'&&organizerView&&(data.siteOwner===true||data.organizerGames?.includes('dota2')===true);
 function openDraft(){
  const panel=draftPanel.current;
  if(!panel)return;
  panel.open=true;
  const title=panel.querySelector<HTMLInputElement>('input[name="title"]');
  title?.focus({preventScroll:true});
  title?.scrollIntoView({block:'center',behavior:'instant'});
 }
 const visibleTournaments=filteredTournaments;
 const tournamentName=(id:string)=>data.tournaments.find(t=>t.id===id)?.title||'—';
 const teamName=(entryId:string)=>{const entry=data.entries.find(e=>e.id===entryId);return entry?.player_nickname||data.teams.find(t=>t.id===entry?.team_id)?.name||'—';};
 const managedEvents=section==='tournaments'&&organizerView?data.tournaments.filter(canManage):[];
 const attentionEvent=managedEvents.find(t=>t.id===attentionTournament);
 const disputeEvents=managedEvents.filter(t=>data.engineIds.includes(t.id));
 const disputeEvent=disputeEvents.find(t=>t.id===disputeTournament);
 function openAttentionTask(id:string,task:'disputes'|'entries'|'checkin'){
  if(task==='disputes'){
   setDisputeTournament(id);
   const queue=document.getElementById('organizer-disputes');
   queue?.focus({preventScroll:true});
   queue?.scrollIntoView({block:'start',behavior:'instant'});
   return;
  }
  openTournamentSection(id,task==='checkin'?'checkin':'entries');
 }
 const scheduleEvent=managedEvents.find(t=>t.id===scheduleTournament);
 const bracketExists=scheduleEvent&&data.engineIds.includes(scheduleEvent.id);
 const timetable=scheduleEvent&&Array.isArray(data.matches)
  ?data.matches.filter(m=>m.tournament_id===scheduleEvent.id):null;
 const hasSchedule=timetable?.some(m=>Number.isFinite(Date.parse((m.engine_match?m.scheduled_at:m.starts_at)??'')));
 const invalidSchedule=timetable?.some(m=>{
  const date=m.engine_match?m.scheduled_at:m.starts_at;
  return Boolean(date)&&!Number.isFinite(Date.parse(date!));
 });
 const entryEvent=managedEvents.find(t=>t.id===entryTournament);
 const launchEvent=managedEvents.find(t=>t.id===launchTournament);
 const launchEntries=launchEvent?data.entries.filter(e=>e.tournament_id===launchEvent.id):[];
 const approvedForLaunch=launchEntries.filter(e=>e.status==='approved').length;
 const pendingForLaunch=launchEntries.some(e=>e.status==='pending');
 const launched=launchEvent?data.engineIds.includes(launchEvent.id):false;
 const legacyMatches=launchEvent&&data.matches?.some(m=>m.tournament_id===launchEvent.id&&!m.engine_match);

 const status=(s:string)=>({pending:text('На проверке','Pending review'),approved:text('Допущена','Approved'),rejected:text('Отклонена','Rejected'),open:text('Регистрация открыта','Registration open'),closed:text('Регистрация закрыта','Registration closed'),finished:text('Завершён','Finished'),scheduled:text('Запланирован','Scheduled')}[s]||s);
 const locale=ru?'ru-RU':'en-GB';
 const utcDateTime=new Intl.DateTimeFormat(locale,{timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
 const localDateTime=section==='tournaments'?new Intl.DateTimeFormat(locale,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):null;
 const localZone=localDateTime?.resolvedOptions().timeZone;
 const localTime=(iso?:string|null)=>{
  if(!localDateTime||!iso||!Number.isFinite(Date.parse(iso)))return '';
  return ' · '+text('Местное время: ','Local time: ')+localDateTime.format(new Date(iso))+' ('+localZone+')';
 };
 const matchList=(list:HubMatch[])=><div className="grid gap-4">{list.length?list.map(m=>own&&m.status==='finished'?(()=>{const game=data.tournaments.find(t=>t.id===m.tournament_id)?.game||'';const a=m.penalties&&m.score_a===m.score_b?m.penalties.a:m.score_a,b=m.penalties&&m.score_a===m.score_b?m.penalties.b:m.score_b;const known=m.result_kind!=='forfeit'&&a!==null&&b!==null&&a!==b;const won=known&&((a!>b!&&ownIds.has(m.entry_a))||(b!>a!&&ownIds.has(m.entry_b)));return <MatchResultRow key={m.id} game={game} ru={ru} outcome={known?(won?'win':'loss'):'neutral'} label={known?(won?text('Победа','Victory'):text('Поражение','Defeat')):text('Подтверждён','Confirmed')} tournament={tournamentName(m.tournament_id)} dotaMatch={game==='dota2'&&data.tournaments.some(t=>t.id===m.tournament_id&&t.roster_size===5)&&m.engine_match?{tournament:m.tournament_id,match:m.engine_match}:undefined} playerA={teamName(m.entry_a)} playerB={teamName(m.entry_b)} score={m.result_kind==='forfeit'?text('Тех.','Forfeit'):m.score_a===null||m.score_b===null?'—':`${m.score_a} : ${m.score_b}`} footballScore={game==='fc'&&m.result_kind!=='forfeit'&&m.score_a!==null&&m.score_b!==null?{a:m.score_a,b:m.score_b,penalties:m.penalties}:undefined} date={matchDateLabel(m,ru)}/>;})():<article key={m.id} className={card}><p className="text-xs text-primary"><Link href={`/tournaments?tournament=${encodeURIComponent(m.tournament_id)}#tournament-${encodeURIComponent(m.tournament_id)}`} className="underline underline-offset-4">{tournamentName(m.tournament_id)}</Link> · {section==='matches'&&m.status==='scheduled'?text('Матч запланирован','Match scheduled'):status(m.status)}</p><h3 className="mt-3 text-xl font-bold">{teamName(m.entry_a)} — {teamName(m.entry_b)}</h3><p className="mt-3 text-white/60">{matchDateLabel(m,ru)}{localTime(m.engine_match?m.scheduled_at:m.starts_at)} · {m.status==='finished'?(m.result_kind==='forfeit'?text('Техническое поражение','Forfeit'):m.score_a===null||m.score_b===null?text('Счёт не указан','Score unavailable'):`${m.score_a} : ${m.score_b}${m.penalties?` (${text('пен.','pens')} ${m.penalties.a}:${m.penalties.b})`:''}`):text('Подтверждённого счёта пока нет','No confirmed score yet')}</p>{m.status==='scheduled'&&!m.engine_match&&data.tournaments.some(t=>t.id===m.tournament_id&&canManage(t))?<form id={`result-${m.id}`} onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3"><input type="hidden" name="action" value="finish_match"/><input type="hidden" name="match_id" value={m.id}/><label>{text('Счёт A','Score A')}<input className={field} type="number" min="0" max="1000" name="score_a" required/></label><label>{text('Счёт B','Score B')}<input className={field} type="number" min="0" max="1000" name="score_b" required/></label><button disabled={actionsDisabled} className={button}>{text('Подтвердить результат','Confirm result')}</button><p className="text-xs text-white/50">{text('Результат будет записан в историю. Ничья не поддерживается.','The result will be recorded in history. Draws are not supported.')}</p></form>:null}</article>):<p className="text-white/50">{text('Матчей пока нет.','No matches yet.')}</p>}</div>;
 return <div className="space-y-6"><div className={canCreateDraft?'flex flex-col items-start gap-3 lg:flex-row lg:items-center lg:justify-between':undefined}>
 <Heading className={section==='teams'?'text-3xl font-black uppercase italic tracking-tight sm:text-4xl':'text-2xl font-bold'}>{title}</Heading>
 {canCreateDraft&&<button type="button" className={button+' min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'} aria-controls={draftId} onClick={openDraft}>{text('+ Создать турнир Dota 2','+ Create Dota 2 tournament')}</button>}
 </div>
 {showFcDraftLimit&&<p className="text-sm text-white/70">{text('В EA Sports FC игроки подают заявки за себя. Черновик пока сохранить нельзя. Кнопка «Опубликовать турнир» сразу открывает регистрацию.','Players enter EA Sports FC tournaments individually. Drafts cannot be saved yet. Publish tournament opens registration immediately.')}</p>}
 {showCs2DraftLimit&&<p className="text-sm text-white/70">{text('Черновик CS2 пока сохранить нельзя. Кнопка «Опубликовать турнир» сразу открывает регистрацию.','CS2 drafts cannot be saved yet. Publish tournament opens registration immediately.')}</p>}
 {livePage&&refreshFailed?<div className="rounded-xl border border-white/15 p-4">
  <p role="status">{text('Не удалось обновить матчи. Показаны последние загруженные данные.','Could not update matches. Showing the last loaded data.')}</p>
  <button type="button" className="min-h-11 text-primary underline focus-visible:outline-2" disabled={refreshing} onClick={refreshLive}>{refreshing?text('Обновляем…','Updating…'):text('Повторить обновление','Retry update')}</button>
 </div>:null}
 {error?<p role="alert" className="rounded-xl border border-red-400/30 p-4 text-red-300">{error==='Captain confirmations require tournament engine'?text('Для турнира с подтверждениями капитанов используйте сетку и протоколы матчей. Ручная запись результата недоступна.','Use the tournament bracket and match reports when captain confirmation is required. Manual result entry is unavailable.'):error==='Save your player nickname first'?text('Сначала сохраните игровой ник в настройках профиля.','Save your player nickname in profile settings first.'):error==='Roster size does not match tournament'?text('Проверьте размер состава в правилах турнира. Для соло 1×1 нужен один игрок.','Check the required roster size in the tournament rules. Solo 1×1 requires one player.'):section==='tournaments'&&error==='Registration closed'?text('Регистрация закрыта. Подать заявку уже нельзя.','Registration has closed. You can no longer apply.'):section==='tournaments'&&error==='Competition service unavailable'?text('Не удалось обновить список турниров. Обновите страницу.','Could not refresh the tournament list. Reload the page.'):error}</p>:null}{data.organizer?<p className="rounded-xl border border-primary/30 p-4 text-sm text-primary">{text('Аккаунт организатора: заявки и матчи находятся в разделе «Турниры».','Organizer account: entries and matches are in Tournaments.')}</p>:null}{notice?<p role="status" className="text-primary">{text('Сохранено.','Saved.')}</p>:null}
 {pendingCatalog&&!busy&&<div className="rounded-xl border border-white/15 p-4">
  <p role="status">{pendingCatalog==='saved'
   ?text('Действие сохранено, но каталог ещё не обновился. Повторите обновление.','Action saved, but the catalog could not be refreshed yet. Retry the refresh.')
   :text('Не удалось подтвердить сохранение. Обновите каталог и проверьте результат перед повтором.','Saving could not be confirmed. Refresh the catalog and check the result before trying again.')}</p>
  <button type="button" className="min-h-11 text-primary underline" disabled={busy||retrying} onClick={()=>void retryCatalog()}>{text('Повторить обновление','Retry refresh')}</button>
 </div>}
 {section==='teams'?<TeamsDirectory data={data} ru={ru} own={own} busy={actionsDisabled} headingLevel={headingLevel===1?2:3} onSubmit={submit} onAction={mutate} onJoined={refreshCatalog} onExpired={expireSession}/>:null}
 {section==='tournaments'&&organizerView&&<section id="organizer-overview" className={card+' scroll-mt-24 space-y-3'}>
 <h3 className="font-bold">{text('Требует внимания','Needs attention')}</h3>
 {managedEvents.length?<label>{text('Турнир для обзора','Tournament for overview')}<select className={field} value={attentionEvent?.id??''} onChange={e=>setAttentionTournament(e.target.value)}>
 <option value="">{text('Выберите турнир','Choose a tournament')}</option>
 {managedEvents.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
 </select></label>:<p>{text('Нет турниров для обзора.','No tournaments to review.')}</p>}
 {attentionEvent&&<OrganizerAttention key={attentionEvent.id+":"+attentionEvent.status+":"+data.engineIds.includes(attentionEvent.id)} event={attentionEvent} ru={ru} launched={data.engineIds.includes(attentionEvent.id)}
  pending={data.entries.filter(e=>e.tournament_id===attentionEvent.id&&e.status==='pending').length}
  onOpen={task=>openAttentionTask(attentionEvent.id,task)}/>}
 </section>}
 {section==='tournaments'&&organizerView&&<section id="organizer-entries" className={card+' scroll-mt-24 space-y-3'}>
 <h3 className="font-bold">{text('Заявки и допуск','Entries and admission')}</h3>
 {managedEvents.length?<label>{text('Турнир для проверки заявок','Tournament for entry review')}<select className={field} value={entryEvent?.id??''} onChange={e=>setEntryTournament(e.target.value)}>
 <option value="">{text('Выберите турнир','Choose a tournament')}</option>
 {managedEvents.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
 </select></label>:<p>{text('Нет доступных турниров.','No tournaments available.')}</p>}
 {entryEvent&&<button type="button" className={button+' min-h-11'} onClick={()=>openTournamentSection(entryEvent.id,'entries')}>{text('Открыть заявки','Open entries')}</button>}
 </section>}
 {section==='tournaments'&&organizerView&&<section id="organizer-launch" className={card+' scroll-mt-24 space-y-3'}>
 <h3 className="font-bold">{text('Check-in и запуск','Check-in and launch')}</h3>
 {managedEvents.length?<label>{text('Турнир для запуска','Tournament to launch')}<select className={field} value={launchEvent?.id??''} onChange={e=>setLaunchTournament(e.target.value)}>
 <option value="">{text('Выберите турнир','Choose a tournament')}</option>
 {managedEvents.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
 </select></label>:<p>{text('Нет доступных турниров.','No tournaments available.')}</p>}
 {launchEvent&&<>
 <p>{text('Допущено заявок','Approved entries')} · {approvedForLaunch}</p>
 {launchEvent.status==='finished'?<p>{text('Турнир завершён.','The tournament is finished.')}</p>:launched?<p>{text('Сетка уже запущена.','The bracket has already launched.')}</p>:<>
 {pendingForLaunch&&<p>{text('До запуска рассмотрите оставшиеся заявки.','Review the remaining entries before launch.')}</p>}
 {(approvedForLaunch<2||approvedForLaunch>64)&&<p>{text('Для запуска сетки нужно от 2 до 64 допущенных заявок.','The bracket requires 2 to 64 approved entries.')}</p>}
 {legacyMatches&&<p>{text('Есть матчи, назначенные вручную. Они блокируют запуск сетки.','Manually scheduled matches block bracket launch.')}</p>}
 <p>{text('Проверьте готовность игроков в check-in. Окончательную проверку при запуске выполняет сервер.','Check player readiness in Check-in. The server verifies all requirements at launch.')}</p>
 </>}
 <div className="flex flex-wrap gap-2">
 <button type="button" className={button+' min-h-11'} onClick={()=>openTournamentSection(launchEvent.id,'checkin')}>{text('Открыть check-in','Open check-in')}</button>
 <button type="button" className={button+' min-h-11'} onClick={()=>openTournamentSection(launchEvent.id,'launch')}>{text('Открыть этапы и сетку','Open stages and bracket')}</button>
 </div></>}
 </section>}
 {section==='tournaments'&&organizerView&&<section id="organizer-schedule" className={card+' scroll-mt-24 space-y-3'}>
 <h3 className="font-bold">{text('Расписание и сетка','Schedule and bracket')}</h3>
 {managedEvents.length?<label>{text('Турнир для расписания','Tournament for the schedule')}<select className={field} value={scheduleEvent?.id??''} onChange={e=>setScheduleTournament(e.target.value)}>
 <option value="">{text('Выберите турнир','Choose a tournament')}</option>
 {managedEvents.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
 </select></label>:<p>{text('Нет доступных турниров.','No tournaments available.')}</p>}
 {scheduleEvent&&<>
 <p>{hasSchedule?text('Время матчей назначено.','Match times are scheduled.'):!timetable||invalidSchedule?text('Данные о расписании недоступны.','Schedule data is unavailable.'):text('Время матчей ещё не назначено.','No match times have been set.')}</p>
 <p>{bracketExists?text('Сетка создана.','The bracket has been created.'):text('Сетка ещё не создана.','No bracket has been created yet.')}</p>
 <button type="button" className={button+' min-h-11'} onClick={()=>openTournamentSection(scheduleEvent.id,bracketExists?'schedule':'launch')}>{bracketExists?text('Открыть расписание и сетку','Open schedule and bracket'):text('Открыть этапы и сетку','Open stages and bracket')}</button>
 </>}
 </section>}
 {section==='tournaments'&&organizerView&&<section id="organizer-disputes" tabIndex={-1} className={card+' scroll-mt-24 space-y-3'}>
 <h3 className="font-bold">{text('Матчи и результаты → Споры','Matches and results → Disputes')}</h3>
 {disputeEvents.length?<label>{text('Турнир','Tournament')}<select className={field} value={disputeEvent?.id??''} onChange={e=>setDisputeTournament(e.target.value)}>
 <option value="">{text('Выберите турнир','Choose a tournament')}</option>
 {disputeEvents.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
 </select></label>:<p>{text('Нет турниров с запущенной сеткой.','No tournaments have a launched bracket.')}</p>}
 {disputeEvent&&<TournamentOperations key={disputeEvent.id} id={disputeEvent.id} owner={canManage(disputeEvent)} ru={ru} status={disputeEvent.status} locked entries={[]} name={teamName} onSaved={refreshCatalog} disputesOnly/>}
 </section>}
 {section==='tournaments'?<>{organizerView&&<section id="organizer-rules" aria-labelledby="organizer-rules-title" className={card+' scroll-mt-24 space-y-3'}>
 <h3 id="organizer-rules-title" className="font-bold">{text('Регламенты','Rules')}</h3>
 {canCreateDraft&&<DotaCupDrafts key={data.userId} ru={ru} onPublished={refreshCatalog} detailsRef={draftPanel} id={draftId}/>}
 <p className="font-semibold">{text('Опубликованные регламенты','Published rules')}</p>
 {visibleTournaments.some(t=>t.rules.trim())?<ul className="flex flex-wrap gap-2">
 {visibleTournaments.filter(t=>t.rules.trim()).map(t=><li key={t.id}>
 <button type="button" className="min-h-11 rounded-lg border border-white/15 px-3 text-left text-primary focus-visible:outline-2 focus-visible:outline-primary" onClick={()=>{
  const card=document.getElementById('tournament-'+t.id);
  const event=card?.querySelector<HTMLDetailsElement>('[data-tournament-body]');
  const rules=event?.querySelector<HTMLDetailsElement>('[data-event-rules]');
  if(!event||!rules)return;
  event.open=true;
  rules.open=true;
  rules.querySelector('summary')?.focus({preventScroll:true});
  rules.scrollIntoView({block:'center',behavior:'instant'});
 }}>{t.title}</button></li>)}
 </ul>:<p>{text('В выбранном списке нет опубликованных регламентов.','There are no published rules in the current selection.')}</p>}
 </section>}{gameFilter}<div className="flex flex-wrap gap-3"><label className="flex-1">{text('Поиск по названию турнира','Search by tournament name')}<input className={field} type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>{data.organizer?<details className={card}><summary className="cursor-pointer font-bold">{text('Организатор: создать турнир','Organizer: create tournament')}</summary><form className="mt-5 grid gap-4" onSubmit={submit}><input type="hidden" name="action" value="create_tournament"/><label>{text('Название','Title')}<input className={field} name="title" minLength={3} maxLength={100} required/></label><label>{text('Игра','Game')}<select className={field} name="game" value={creationGame} onChange={e=>setCreationGame(e.target.value)}>{games}</select></label><label>{text('Начало (ваше местное время)','Start (your local time)')}<input className={field} name="starts_at" type="datetime-local" required/></label><label>{text('Игроков в составе','Roster size')}<input className={field} key={creationGame} name="roster_size" type="number" min="1" max="10" defaultValue={creationGame==='fc'?1:5} readOnly={creationGame==='fc'} required/></label><label>{text('Регламент, критерии участия и контакт организатора','Rules, eligibility and organizer contact')}<textarea className={field} name="rules" minLength={20} maxLength={12000} rows={6} required/></label><p className="text-sm text-white/50">{text('Публикуйте только реальные события. Платежи пока отключены.','Publish real events only. Payments are disabled for now.')}</p><button disabled={actionsDisabled} className={button}>{text('Опубликовать турнир','Publish tournament')}</button></form></details>:null}
 {visibleTournaments.map(t=>{const approved=data.entries.filter(e=>e.tournament_id===t.id&&e.status==='approved');return <article data-tournament-card="" className={card+' space-y-4'} key={t.id} id={`tournament-${t.id}`}>{t.game==='dota2'&&t.roster_size===1?<DotaDuelBanner title={t.title} startsAt={t.starts_at} ru={ru}/>:null}<details data-tournament-body=""><summary><span data-event-name=""><small>{t.game.toUpperCase()} · {status(t.status)}</small><strong>{t.title}</strong></span><span data-event-date="">{(Number.isFinite(Date.parse(t.starts_at))?utcDateTime.format(new Date(t.starts_at)):new Date(t.starts_at).toLocaleString(locale,{timeZone:'UTC'}))+' UTC'}{localTime(t.starts_at)} · {t.roster_size} {t.roster_size===1?text('игрок','player'):text('игроков','players')}</span><span data-event-action="">{text('Открыть','Open')}</span></summary><div className="mt-4 space-y-4">{t.game==='dota2'&&t.roster_size===1?<p className="text-sm leading-6 text-slate-300">{text('Соло 1×1: в составе должен быть только один игрок.','Solo 1×1: your roster must contain exactly one player.')} <Link href="/team" className="text-primary underline underline-offset-4">{text('Создать свой состав','Create your roster')}</Link></p>:null}<details data-event-rules=""><summary className="cursor-pointer text-primary">{organizerView&&t.rules.trim()?text('Опубликованный регламент','Published rules'):text('Правила турнира','Tournament rules')}</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-white/70">{t.rules}</p></details>{t.status==='open'&&t.game==='fc'?(data.entries.some(e=>e.tournament_id===t.id&&e.player_id===data.userId)?<p role="status" className="text-sm text-white/60">{text('Вы уже подали заявку за себя. Её статус указан ниже.','You have already entered on your own. See your entry status below.')}</p>:<FcRegistrationForm ru={ru} busy={actionsDisabled} tournamentId={t.id} rulesVersion={t.rules_version} onSubmit={submit}/>):null}{t.status==='open'&&t.game!=='fc'?<form id={'register-'+t.id} tabIndex={-1} onSubmit={submit} className="space-y-4 border-t border-white/10 pt-4"><input type="hidden" name="action" value="register"/><input type="hidden" name="tournament_id" value={t.id}/><input type="hidden" name="rules_version" value={t.rules_version}/><label className="block">{text('Команда, в которой вы капитан','Team you captain')}<select className={field} name="team_id" required><option value="">{text('Выберите команду','Choose team')}</option>{myTeams.filter(x=>x.captain_id===data.userId&&x.game===t.game).map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="accepted" required className="mt-1"/>{text('Я прочитал правила и принимаю их от имени команды. Организатор проверит заявку.','I have read and accept the rules on behalf of my team. The organizer will review the entry.')}</label><button disabled={actionsDisabled} className={button}>{text('Подать заявку','Submit entry')}</button></form>:null}<div><h4 className="font-bold">{text('Заявки','Entries')}</h4>{data.entries.filter(e=>e.tournament_id===t.id).map(e=><div className="mt-3 flex flex-wrap items-center gap-3 text-sm" key={e.id}><span>{teamName(e.id)} · {e.status==='pending'?text('Заявка на проверке','Entry under review'):e.status==='approved'?text('Допущено к участию','Approved to play'):e.status==='rejected'?text('Заявка отклонена','Entry declined'):status(e.status)}{e.skill_level?` · ${fcLevelLabel(e.skill_level,ru)} (${text('самооценка','self-assessed')})`:''}</span>{canManage(t)&&e.status==='pending'?<><button disabled={actionsDisabled} onClick={()=>void mutate({action:'review_entry',entry_id:e.id,status:'approved'})} className="text-primary">{text('Допустить','Approve')}</button><button disabled={actionsDisabled} onClick={()=>void mutate({action:'review_entry',entry_id:e.id,status:'rejected'})} className="text-red-300">{text('Отклонить','Reject')}</button></>:null}</div>)}</div>{canManage(t)&&!data.engineIds.includes(t.id)?<><button disabled={actionsDisabled||t.status!=='open'} onClick={()=>void mutate({action:'close_tournament',tournament_id:t.id})} className="text-sm text-primary">{text('Закрыть регистрацию','Close registration')}</button><button disabled={actionsDisabled||t.status==='finished'} onClick={()=>void mutate({action:'finish_tournament',tournament_id:t.id})} className="ml-4 text-sm text-primary">{text('Завершить турнир','Finish tournament')}</button><details><summary className="cursor-pointer text-primary">{text('Назначить матч','Schedule match')}</summary><form className="mt-4 grid gap-4" onSubmit={submit}><input type="hidden" name="action" value="create_match"/><input type="hidden" name="tournament_id" value={t.id}/>{['entry_a','entry_b'].map((name,index)=><label key={name}>{text('Команда','Team')} {index+1}<select className={field} name={name} required><option value="">—</option>{approved.map(e=><option key={e.id} value={e.id}>{teamName(e.id)}</option>)}</select></label>)}<label>{text('Время матча','Match time')}<input className={field} name="starts_at" type="datetime-local" required/></label><button className={button} disabled={actionsDisabled}>{text('Назначить','Schedule')}</button></form></details></>:null}<TournamentOperations dota5={t.game==="dota2"&&t.roster_size===5} id={t.id} owner={canManage(t)} ru={ru} status={t.status} locked={data.engineIds.includes(t.id)} entries={data.entries.filter(e=>e.tournament_id===t.id)} name={teamName} onSaved={refreshCatalog} focusCheckin={jump?.id===t.id&&jump.target==='checkin'} onCheckinFocused={()=>setJump(null)} focusEntries={jump?.id===t.id&&jump.target==='entries'} onEntriesFocused={()=>setJump(null)}/><TournamentEngine id={t.id} rosterSize={t.roster_size} game={t.game} owner={canManage(t)} ru={ru} approved={approved.map(e=>e.id)} name={teamName} onSaved={refreshCatalog} initial={data.engines.find(e=>e.tournament_id===t.id)||null}/>{Array.isArray(data.matches)?matchList(data.matches.filter(m=>m.tournament_id===t.id)):<div role="status">{text('Нет данных о назначенных матчах.','Match schedule unavailable.')} <button className="min-h-11 text-primary" onClick={retry}>{text('Повторить','Retry')}</button></div>}</div></details></article>;})}
 {!visibleTournaments.length?<p role="status" className={card}>{data.tournaments.length?text('Турниров по этому запросу нет. Измените поиск или сбросьте фильтры.','No tournaments match. Try a different search or reset the filters.'):text('Опубликованных турниров пока нет.','No tournaments have been published yet.')}</p>:null}
 <div className="flex flex-wrap items-center gap-4 text-sm"><p role="status">{text('Найдено турниров: ','Tournaments found: ')}{visibleTournaments.length}</p>{game!=='all'||query?<button type="button" className="min-h-11 text-primary underline focus-visible:outline-2 focus-visible:outline-primary" onClick={()=>{setQuery('');setGame('all');}}>{text('Сбросить фильтры','Reset filters')}</button>:null}</div></>:null}
 {section==='matches'?<>{!own&&data.siteMatchNotices?.length?<MatchNotices notices={data.siteMatchNotices} ru={ru}/>:null}{!own?<LiveMatches matches={data.matches} ru={ru} teamName={teamName} tournamentName={tournamentName}/>:null}{own?<p className="text-sm leading-6 text-slate-300">{text('Здесь только подтверждённые матчи, где вы были в заявке. Подпись рядом с датой показывает, что известно о времени встречи.','These are confirmed matches from entries you were part of. The date label tells you which time is available.')}</p>:null}{!own&&nonLiveMatches.length>0?<h2 className="text-lg font-bold">{text('Расписание и результаты','Schedule and results')}</h2>:null}{(own||data.matches.length===0||nonLiveMatches.length>0)&&matchList(own?ownMatchHistory(data.matches,data.ownEntryIds):nonLiveMatches)}</>:null}
 {section==='stats'?<><div data-profile-tools="" className="grid gap-3 sm:grid-cols-2"><SeasonRankingStatus ru={ru}/><ProfileAwards ru={ru}/></div><dl data-stat-metrics="">{[[text('Матчи','Matches'),data.stats.matches],[text('Победы','Wins'),data.stats.wins],[text('Поражения','Losses'),data.stats.matches-data.stats.wins-(data.stats.draws||0)],['WIN',data.stats.matches?Math.round(data.stats.wins/data.stats.matches*100)+'%':'—']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="text-sm leading-6 text-white/50">{text('Учитываются только подтверждённые организатором матчи DeafHub с вашим составом на момент заявки. Внешняя история Steam/Dota/CS2 пока не импортируется.','Only organizer-confirmed DeafHub matches with your registered roster are counted. External Steam/Dota/CS2 history is not imported yet.')}</p>{matchList(data.matches.filter(m=>m.status==='finished'&&(ownIds.has(m.entry_a)||ownIds.has(m.entry_b))))}{profileShowcase?<ProfileHonors data={data} ru={ru}/>:null}</>:null}
 </div>;
}

