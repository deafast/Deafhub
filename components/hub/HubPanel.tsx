'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import MatchResultRow from './MatchResultRow';
import TournamentEngine from './TournamentEngine';
import TournamentOverview from './TournamentOverview';
import ProfileHonors from './ProfileHonors';
import DotaDuelBanner from './DotaDuelBanner';
import DotaCupTile from './DotaCupTile';
import DotaPublicMatchGuide from './DotaPublicMatchGuide';
import LiveMatches from './LiveMatches';
import MatchNotices from './MatchNotices';
import TeamsDirectory from './TeamsDirectory';
import FcRegistrationForm from './FcRegistrationForm';
import SeasonRankingStatus from './SeasonRankingStatus';
import GameFilter, { useGameFilter } from './GameFilter';
import { filterTournaments } from '@/lib/tournament-filters';
import {fcLevelLabel} from '@/lib/tournament/fc-levels';
import { ownMatchHistory,matchDateLabel } from '@/lib/hub-history';
import TournamentOperations,{ProfileAwards} from './TournamentOperations';
import PrivateTournamentDrafts from './PrivateTournamentDrafts';
import OrganizerDashboard from './OrganizerDashboard';
import { useLanguageStore } from '@/store/useLanguageStore';
import type { HubData, HubMatch, HubTournament } from '@/lib/hub-types';
const field='mt-2 block w-full rounded-xl border border-white/15 bg-[#0A0F14] p-3 text-white';
const card='rounded-2xl border border-white/10 bg-[#0D131A] p-5';
const button='rounded-xl bg-[#22D3EE] px-4 py-3 font-bold text-[#0A0F14] disabled:opacity-40';
type Section='teams'|'tournaments'|'matches'|'stats';
export default function HubPanel({section,own=false,headingLevel=2,profileShowcase=false,organizerView}:{section:Section;own?:boolean;headingLevel?:1|2;profileShowcase?:boolean;organizerView?:{nickname:string;onBack:()=>void}}) {
 const Heading=headingLevel===1?'h1':'h2';
 const management=Boolean(organizerView);
 const ru=useLanguageStore(s=>s.language==='ru');
 const [data,setData]=useState<HubData|null>(null);
 const [error,setError]=useState(''); const [notice,setNotice]=useState(false);
 const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(true); const [unauth,setUnauth]=useState(false);
 const [creationGame,setCreationGame]=useState('dota2');
 const [query,setQuery]=useState(''); const [game,setGame]=useGameFilter();
 const livePage=section==='matches'&&!own;
 const [refreshFailed,setRefreshFailed]=useState(false),[refreshing,setRefreshing]=useState(false);
 const [pendingCatalog,setPendingCatalog]=useState<'saved'|'unknown'|null>(null);
 const pending=useRef<'saved'|'unknown'|null>(null);
 const markCatalog=useCallback((value:'saved'|'unknown'|null)=>{pending.current=value;setPendingCatalog(value);},[]);
 const loadGeneration=useRef(0);
 const sessionGeneration=useRef(0);
 const mutating=useRef(false);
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
  const search=new URLSearchParams();
  if(management)search.set('view','organizer');
  else if(selected)search.set('tournament',selected);
  return fetch('/api/hub'+(search.size?'?'+search.toString():''),{cache:'no-store',signal:controller.signal})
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
 },[livePage,management,expireSession,markCatalog]);
 const refreshCatalog=useCallback(()=>load(true),[load]);
 useEffect(()=>{
  active.current=true;
  void load();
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
  event.preventDefault(); const values:Record<string,unknown>=Object.fromEntries(new FormData(event.currentTarget));
  if(values.starts_at) {const date=new Date(String(values.starts_at)); if(!Number.isFinite(date.getTime())) {setError(ru?'Проверьте дату':'Check the date');return;} values.starts_at=date.toISOString();}
  for(const key of ['roster_size','score_a','score_b']) if(key in values) values[key]=Number(values[key]);
  if('accepted' in values) values.accepted=true;
  await mutate(values);
 }
 const text=(r:string,e:string)=>ru?r:e;
 const organizerGames=data?.organizerGames??[];
 const creationGames=organizerGames.includes(creationGame)?creationGame:(organizerGames[0]??'');
 const games=(['dota2','cs2','fc'] as const).filter(game=>section==='teams'||organizerGames.includes(game))
  .map(game=><option key={game} value={game}>{({dota2:'Dota 2',cs2:'CS2',fc:'EA Sports FC'})[game]}</option>);
 const canManage=(tournament:HubTournament)=>Boolean(data?.organizer&&organizerGames.includes(tournament.game)&&(data.siteOwner||tournament.organizer_id===data.userId));
 const title={teams:text('Центр команд','Team center'),tournaments:text('Турниры','Tournaments'),matches:text('Матчи и результаты','Matches and results'),stats:text('Моя статистика DeafHub','My DeafHub statistics')}[section];
 const utcDateTime=new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
 const filteredTournaments=data?filterTournaments(data,game,query,own).filter(t=>
  t.game!=='dota2'||t.roster_size!==1||!/^DEAFHUB TEST\s*·\s*Dota 2 1[×x]1\s*·\s*Сезон 1$/iu.test(t.title.trim())
 ):[];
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
 const cupTile=game==='dota2'?<DotaCupTile status={seasonCup?.status} label={cupLabel} ru={ru} onRegister={openCupRegistration}/>:null;
 const gameFilter=section==='tournaments'&&!organizerView?<>{game==='all'?<GameFilter value={game} onChange={setGame} ru={ru}/>:null}<TournamentOverview controls={game!=='all'?<GameFilter value={game} onChange={setGame} ru={ru} hideAll/>:undefined} game={game} data={data} tournaments={filteredTournaments} ru={ru} cupTile={cupTile}/></>:null;
 if(loading) return <div className="space-y-6">{headingLevel===1?<Heading className={section==='tournaments'?'text-3xl font-bold':'sr-only'}>{title}</Heading>:null}{gameFilter}<p role="status">{text('Загрузка…','Loading…')}</p></div>;
 if(!data) return <div className="space-y-6">{section==='tournaments'?<Heading className="text-3xl font-bold">{title}</Heading>:null}{gameFilter}<div className={card}>{section==='tournaments'?<h2 className="text-xl font-bold">{text('Каталог соревнований','Competition catalog')}</h2>:<Heading className="text-xl font-bold">{title}</Heading>}{section==='teams'?<><p className="mt-4 text-base leading-7 text-slate-300">{text('Создайте команду или вступите по приглашению капитана. Составы и коды доступны после входа.', 'Create a team or join with a captain’s invitation. Sign in to view rosters and invitation tools.')}</p><p className="mt-3 text-sm text-[#22D3EE]">Dota 2 · CS2 · EA Sports FC</p></>:null}<p role="status" className="mt-4 text-white/60">{unauth?text('Войдите, чтобы видеть составы, заявки и результаты.','Sign in to view rosters, entries and results.'):text('Не удалось загрузить данные. Попробуйте позже.','Could not load data. Please try later.')}</p>{unauth?<Link href="/sign-in" className="mt-5 inline-block text-[#22D3EE]">{text('Войти','Sign in')}</Link>:<button className="mt-5 text-[#22D3EE]" onClick={()=>void load()}>{text('Повторить','Retry')}</button>}</div></div>;
 const scheduledAndFinished=section==='matches'&&!own?data.matches.filter(match=>match.status!=='live'):[];
 const myTeams=data.teams.filter(t=>data.members.some(m=>m.team_id===t.id&&m.user_id===data.userId));
 const ownIds=new Set(data.ownEntryIds);
 const visibleTournaments=filteredTournaments;
 const tournamentName=(id:string)=>data.tournaments.find(t=>t.id===id)?.title||'—';
 const teamName=(entryId:string)=>{const entry=data.entries.find(e=>e.id===entryId);return entry?.player_nickname||data.teams.find(t=>t.id===entry?.team_id)?.name||'—';};
 const status=(s:string)=>({pending:text('На проверке','Pending review'),approved:text('Допущена','Approved'),rejected:text('Отклонена','Rejected'),open:text('Регистрация открыта','Registration open'),closed:text('Регистрация закрыта','Registration closed'),finished:text('Завершён','Finished'),scheduled:text('Запланирован','Scheduled')}[s]||s);
 const matchList=(list:HubMatch[])=><div className="grid gap-4">{list.length?list.map(m=>own&&m.status==='finished'?(()=>{const game=data.tournaments.find(t=>t.id===m.tournament_id)?.game||'';const a=m.penalties&&m.score_a===m.score_b?m.penalties.a:m.score_a,b=m.penalties&&m.score_a===m.score_b?m.penalties.b:m.score_b;const known=m.result_kind!=='forfeit'&&a!==null&&b!==null&&a!==b;const won=known&&((a!>b!&&ownIds.has(m.entry_a))||(b!>a!&&ownIds.has(m.entry_b)));return <MatchResultRow key={m.id} game={game} ru={ru} outcome={known?(won?'win':'loss'):'neutral'} label={known?(won?text('Победа','Victory'):text('Поражение','Defeat')):text('Подтверждён','Confirmed')} tournament={tournamentName(m.tournament_id)} playerA={teamName(m.entry_a)} playerB={teamName(m.entry_b)} score={m.result_kind==='forfeit'?text('Тех.','Forfeit'):m.score_a===null||m.score_b===null?'—':`${m.score_a} : ${m.score_b}`} date={matchDateLabel(m,ru)}/>;})():<article key={m.id} className={card}><p className="text-xs text-[#22D3EE]"><Link href={`/tournaments?tournament=${encodeURIComponent(m.tournament_id)}#tournament-${encodeURIComponent(m.tournament_id)}`} className="underline underline-offset-4">{tournamentName(m.tournament_id)}</Link> · {status(m.status)}</p><h3 className="mt-3 text-xl font-bold">{teamName(m.entry_a)} — {teamName(m.entry_b)}</h3><p className="mt-3 text-white/60">{matchDateLabel(m,ru)} · {m.status==='finished'?(m.result_kind==='forfeit'?text('Техническое поражение','Forfeit'):m.score_a===null||m.score_b===null?text('Счёт не указан','Score unavailable'):`${m.score_a} : ${m.score_b}${m.penalties?` (${text('пен.','pens')} ${m.penalties.a}:${m.penalties.b})`:''}`):text('Счёт ещё не подтверждён','Score not yet confirmed')}</p>{m.status==='scheduled'&&!m.engine_match&&data.tournaments.some(t=>t.id===m.tournament_id&&canManage(t))?<form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3"><input type="hidden" name="action" value="finish_match"/><input type="hidden" name="match_id" value={m.id}/><label>{text('Счёт A','Score A')}<input className={field} type="number" min="0" max="1000" name="score_a" required/></label><label>{text('Счёт B','Score B')}<input className={field} type="number" min="0" max="1000" name="score_b" required/></label><button disabled={actionsDisabled} className={button}>{text('Подтвердить результат','Confirm result')}</button><p className="text-xs text-white/50">{text('Результат будет записан в историю. Ничья не поддерживается.','The result will be recorded in history. Draws are not supported.')}</p></form>:null}</article>):<p className="text-white/50">{text('Матчей пока нет.','No matches yet.')}</p>}</div>;
 const createTournamentForm=<form className="mt-5 grid gap-4" onSubmit={submit}><input type="hidden" name="action" value="create_tournament"/><label>{text('Название','Title')}<input className={field} name="title" minLength={3} maxLength={100} required/></label><label>{text('Игра','Game')}<select className={field} name="game" value={creationGames} onChange={e=>setCreationGame(e.target.value)}>{games}</select></label><label>{text('Начало (ваше местное время)','Start (your local time)')}<input className={field} name="starts_at" type="datetime-local" required/></label><label>{text('Игроков в составе','Roster size')}<input className={field} key={creationGames} name="roster_size" type="number" min="1" max="10" defaultValue={creationGames==='fc'?1:5} readOnly={creationGames==='fc'} required/></label><label>{text('Регламент, критерии участия и контакт организатора','Rules, eligibility and organizer contact')}<textarea className={field} name="rules" minLength={20} maxLength={12000} rows={6} required/></label><p className="text-sm text-white/50">{text('Публикуйте только реальные события. Платежи пока отключены.','Publish real events only. Payments are disabled for now.')}</p><button disabled={actionsDisabled} className={button}>{text('Опубликовать турнир','Publish tournament')}</button></form>;
 const renderTournament=(t:HubTournament)=>{const approved=data.entries.filter(e=>e.tournament_id===t.id&&e.status==='approved');return <article data-tournament-card="" className={card+' space-y-4'} key={t.id} id={`tournament-${t.id}`}>{t.game==='dota2'&&t.roster_size===1?<DotaDuelBanner title={t.title} startsAt={t.starts_at} ru={ru}/>:null}<details data-tournament-body="" open={organizerView?true:undefined}><summary><span data-event-name=""><small>{t.game.toUpperCase()} · {status(t.status)}</small><strong>{t.title}</strong></span><span data-event-date="">{(Number.isFinite(Date.parse(t.starts_at))?utcDateTime.format(new Date(t.starts_at)):new Date(t.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'}))+' UTC'} · {t.roster_size} {t.roster_size===1?text('игрок','player'):text('игроков','players')}</span><span data-event-action="">{text('Открыть','Open')}</span></summary><div className="mt-4 space-y-4">{t.game==='dota2'&&t.roster_size===1?<p className="text-sm leading-6 text-slate-300">{text('Соло 1×1: в составе должен быть только один игрок.','Solo 1×1: your roster must contain exactly one player.')} <Link href="/team" className="text-[#22D3EE] underline underline-offset-4">{text('Создать свой состав','Create your roster')}</Link></p>:null}<details data-organizer-tool="rules"><summary className="cursor-pointer text-[#22D3EE]">{text('Правила турнира','Tournament rules')}</summary><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-white/70">{t.rules}</p></details>{!management&&t.status==='open'&&t.game==='fc'?(data.entries.some(e=>e.tournament_id===t.id&&e.player_id===data.userId)?<p role="status" className="text-sm text-white/60">{text('Ваша индивидуальная заявка подана.','Your individual entry has been submitted.')}</p>:<FcRegistrationForm ru={ru} busy={busy} tournamentId={t.id} rulesVersion={t.rules_version} onSubmit={submit}/>):null}{!management&&t.status==='open'&&t.game==='dota2'&&<DotaPublicMatchGuide ru={ru}/>} {!management&&t.status==='open'&&t.game!=='fc'?<form id={'register-'+t.id} tabIndex={-1} onSubmit={submit} className="space-y-4 scroll-mt-24 border-t border-white/10 pt-4"><input type="hidden" name="action" value="register"/><input type="hidden" name="tournament_id" value={t.id}/><input type="hidden" name="rules_version" value={t.rules_version}/><label className="block">{text('Команда капитана','Your team as captain')}<select className={field} name="team_id" required><option value="">{text('Выберите команду','Choose team')}</option>{myTeams.filter(x=>x.captain_id===data.userId&&x.game===t.game).map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="accepted" required className="mt-1"/>{text('Я прочитал регламент и подтверждаю согласие команды. Заявка поступит организатору на проверку.','I have read the rules and confirm team agreement. The organizer will review the application.')}</label><button disabled={actionsDisabled} className={button}>{text('Подать заявку','Submit entry')}</button></form>:null}<div data-organizer-tool="entries" tabIndex={-1}><h4 className="font-bold">{text('Заявки','Entries')}</h4>{data.entries.filter(e=>e.tournament_id===t.id).map(e=><div className="mt-3 flex flex-wrap items-center gap-3 text-sm" key={e.id}><span>{teamName(e.id)} · {status(e.status)}{e.skill_level?` · ${fcLevelLabel(e.skill_level,ru)} (${text('самооценка','self-assessed')})`:''}</span>{canManage(t)&&e.status==='pending'?<><button disabled={actionsDisabled} onClick={()=>void mutate({action:'review_entry',entry_id:e.id,status:'approved'})} className="text-[#22D3EE]">{text('Допустить','Approve')}</button><button disabled={actionsDisabled} onClick={()=>void mutate({action:'review_entry',entry_id:e.id,status:'rejected'})} className="text-red-300">{text('Отклонить','Reject')}</button></>:null}</div>)}</div>{canManage(t)&&!data.engineIds.includes(t.id)?<><button disabled={busy||t.status!=='open'} onClick={()=>void mutate({action:'close_tournament',tournament_id:t.id})} className="text-sm text-[#22D3EE]">{text('Закрыть регистрацию','Close registration')}</button><button disabled={busy||t.status==='finished'} onClick={()=>void mutate({action:'finish_tournament',tournament_id:t.id})} className="ml-4 text-sm text-[#22D3EE]">{text('Завершить турнир','Finish tournament')}</button><details><summary className="cursor-pointer text-[#22D3EE]">{text('Назначить матч','Schedule match')}</summary><form className="mt-4 grid gap-4" onSubmit={submit}><input type="hidden" name="action" value="create_match"/><input type="hidden" name="tournament_id" value={t.id}/>{['entry_a','entry_b'].map((name,index)=><label key={name}>{text('Команда','Team')} {index+1}<select className={field} name={name} required><option value="">—</option>{approved.map(e=><option key={e.id} value={e.id}>{teamName(e.id)}</option>)}</select></label>)}<label>{text('Время матча','Match time')}<input className={field} name="starts_at" type="datetime-local" required/></label><button className={button} disabled={actionsDisabled}>{text('Назначить','Schedule')}</button></form></details></>:null}<div data-organizer-tool="judging"><TournamentOperations game={t.game} id={t.id} owner={canManage(t)} ru={ru} status={t.status} rosterSize={t.roster_size} locked={data.engineIds.includes(t.id)} entries={data.entries.filter(e=>e.tournament_id===t.id)} name={teamName} onSaved={refreshCatalog}/></div><div data-organizer-tool="bracket"><TournamentEngine id={t.id} game={t.game} owner={canManage(t)} ru={ru} approved={approved.map(e=>e.id)} name={teamName} onSaved={refreshCatalog} initial={data.engines.find(e=>e.tournament_id===t.id)||null}/></div>{matchList(data.matches.filter(m=>m.tournament_id===t.id))}</div></details></article>;};
 return <div className="space-y-6">{!organizerView&&<Heading className={section==='teams'?'text-3xl font-black uppercase italic tracking-tight sm:text-4xl':'text-2xl font-bold'}>{title}</Heading>}{livePage&&refreshFailed?<div className="rounded-xl border border-white/15 p-4">
 <p role="status">{text('Не удалось обновить матчи. Показаны последние загруженные данные.','Could not update matches. Showing the last loaded data.')}</p>
 <button type="button" className="min-h-11 text-[#22D3EE] underline focus-visible:outline-2" disabled={refreshing} onClick={refreshLive}>{refreshing?text('Обновляем…','Updating…'):text('Повторить обновление','Retry update')}</button>
 </div>:null}{pendingCatalog&&!busy?<div className="rounded-xl border border-white/15 p-4">
 <p role="status">{pendingCatalog==='saved'?text('Сохранено, но список пока не обновился.','Saved, but the list could not be refreshed yet.'):text('Результат сохранения не подтверждён. Обновите список и проверьте его.','Saving could not be confirmed. Refresh the list and check the result.')}</p>
 <button type="button" className="min-h-11 text-[#22D3EE] underline" onClick={()=>{if(!reading.current)void load();}}>{text('Повторить обновление списка','Retry list refresh')}</button>
 </div>:null}{error?<p role="alert" className="rounded-xl border border-red-400/30 p-4 text-red-300">{error==='Captain confirmations require tournament engine'?text('Для турнира с подтверждениями капитанов используйте сетку и протоколы матчей. Ручная запись результата недоступна.','Use the tournament bracket and match reports when captain confirmation is required. Manual result entry is unavailable.'):error==='Save your player nickname first'?text('Сначала сохраните игровой ник в настройках профиля.','Save your player nickname in profile settings first.'):error==='Roster size does not match tournament'?text('Число игроков не соответствует турниру. Для соло 1×1 нужен состав ровно из одного игрока.','Roster size does not match. Solo 1×1 requires exactly one player.'):error}</p>:null}{data.organizer&&!organizerView?<p className="rounded-xl border border-[#22D3EE]/30 p-4 text-sm text-[#22D3EE]">{text('Аккаунт организатора: заявки и матчи находятся в разделе «Турниры».','Organizer account: entries and matches are in Tournaments.')}</p>:null}{notice?<p role="status" className="text-[#22D3EE]">{text('Сохранено.','Saved.')}</p>:null}
 {section==='teams'?<TeamsDirectory data={data} ru={ru} own={own} busy={actionsDisabled} headingLevel={headingLevel===1?2:3} onSubmit={submit} onAction={mutate} onJoined={refreshCatalog} onExpired={expireSession}/>:null}
 {organizerView?(data.organizer&&data.userId?<OrganizerDashboard key={data.userId} ru={ru} nickname={organizerView.nickname}
  game={organizerGames.includes(game)?game:'all'} setGame={setGame} query={query} setQuery={setQuery}
  tournaments={data.tournaments}
  owner={data.siteOwner===true} games={organizerGames} canManage={canManage}
  date={value=>Number.isFinite(Date.parse(value))?utcDateTime.format(new Date(value))+' UTC':'—'}
  status={status} onBack={organizerView.onBack} createForm={createTournamentForm}
  drafts={<div className="space-y-3">
   {organizerGames.includes('cs2')&&<PrivateTournamentDrafts game="cs2" ru={ru} onPublished={refreshCatalog}/>}
   {organizerGames.includes('fc')&&<PrivateTournamentDrafts game="fc" ru={ru} onPublished={refreshCatalog}/>}
  </div>} renderTournament={renderTournament}/>:<p role="status">{text('Доступ организатора недоступен.','Organizer access is unavailable.')}</p>):null}
 {section==='tournaments'&&!organizerView?<>{gameFilter}{own&&data.organizer&&data.userId?<div className="space-y-3">
 <PrivateTournamentDrafts key={data.userId+':cs2'} game="cs2" ru={ru} onPublished={refreshCatalog}/>
 <PrivateTournamentDrafts key={data.userId+':fc'} game="fc" ru={ru} onPublished={refreshCatalog}/>
 </div>:null}<div className="flex flex-wrap gap-3"><label className="flex-1">{text('Поиск','Search')}<input className={field} type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>{data.organizer?<details className={card}><summary className="cursor-pointer font-bold">{text('Организатор: создать турнир','Organizer: create tournament')}</summary>{createTournamentForm}</details>:null}
 {visibleTournaments.map(renderTournament)}
 {!visibleTournaments.length?<p role="status" className={card}>{data.tournaments.length?text('По выбранным условиям турниров нет. Измените или сбросьте фильтры.','No tournaments match. Change or reset the filters.'):text('Турниров пока нет. Организатор опубликует событие с регламентом.','No tournaments yet. An organizer will publish an event with its rules.')}</p>:null}
 <div className="flex flex-wrap items-center gap-4 text-sm"><p role="status">{text('Найдено турниров: ','Tournaments found: ')}{visibleTournaments.length}</p>{game!=='all'||query?<button type="button" className="min-h-11 text-[#22D3EE] underline focus-visible:outline-2 focus-visible:outline-[#22D3EE]" onClick={()=>{setQuery('');setGame('all');}}>{text('Сбросить фильтры','Reset filters')}</button>:null}</div></>:null}
 {section==='matches'?<>{!own&&data.siteMatchNotices?.length?<MatchNotices notices={data.siteMatchNotices} ru={ru}/>:null}{!own?<LiveMatches matches={data.matches} ru={ru} teamName={teamName} tournamentName={tournamentName}/>:null}{own?<p className="text-sm leading-6 text-slate-300">{text('История подтверждённых матчей DEAF|HUB с вашим составом на момент регистрации. Дата начала турнира не является временем окончания матча.','Confirmed DEAF|HUB matches with your registered roster. Tournament start is not the match completion time.')}</p>:null}{!own&&scheduledAndFinished.length>0?<h2 className="text-lg font-bold">{text('Расписание и результаты','Schedule and results')}</h2>:null}{own?matchList(ownMatchHistory(data.matches,data.ownEntryIds)):(scheduledAndFinished.length>0||data.matches.length===0)?matchList(scheduledAndFinished):null}</>:null}
 {section==='stats'?<>{!profileShowcase?<div data-profile-tools="" className="grid gap-3 sm:grid-cols-2"><SeasonRankingStatus ru={ru}/><ProfileAwards ru={ru}/></div>:null}<dl data-stat-metrics="">{[[text('Матчи','Matches'),data.stats.matches],[text('Победы','Wins'),data.stats.wins],[text('Поражения','Losses'),data.stats.matches-data.stats.wins-(data.stats.draws||0)],['WIN',data.stats.matches?Math.round(data.stats.wins/data.stats.matches*100)+'%':'—']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="text-sm leading-6 text-white/50">{text('Учитываются только подтверждённые организатором матчи DeafHub с вашим составом на момент заявки. Внешняя история Steam/Dota/CS2 пока не импортируется.','Only organizer-confirmed DeafHub matches with your registered roster are counted. External Steam/Dota/CS2 history is not imported yet.')}</p>{matchList(data.matches.filter(m=>m.status==='finished'&&(ownIds.has(m.entry_a)||ownIds.has(m.entry_b))))}{profileShowcase?<ProfileHonors data={data} ru={ru}/>:null}</>:null}
 </div>;
}

