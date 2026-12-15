'use client';
import {useState,useEffect} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {openProviderWindow} from '@/lib/provider-window';
import {Users,Wallet,Pencil,ArrowUpRight,ChevronDown,Shield} from 'lucide-react';
import MatchHistory from '@/components/hub/MatchHistory';
import HubPanel from '@/components/hub/HubPanel';
import OrganizerAssignment from './OrganizerAssignment';
import SteamProfile from './SteamProfile';
import {useLanguageStore} from '@/store/useLanguageStore';
import type {PlayerProfile} from '@/lib/profile';
import type {HubData} from '@/lib/hub-types';
import type {HistoryPage} from '@/lib/match-history';
import {ProfileAwards} from '@/components/hub/TournamentOperations';
import SeasonRankingStatus from '@/components/hub/SeasonRankingStatus';
import styles from './PlayerDashboard.module.css';

type Game={id:string;name:string;verifiedRank?:string;verifiedPremier?:string;verifiedFaceit?:string};
type Props={profile:PlayerProfile;googleConnected:boolean;steamId:string|null;organizer?:boolean;siteOwner?:boolean;games?:Game[]};
function usePrivateData<T>(path:string){
 const [value,setValue]=useState<T|null>(null);
 const [failed,setFailed]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  const request=new AbortController();
  fetch(path,{cache:'no-store',signal:request.signal}).then(response=>{
   if(!response.ok)throw Error();
   return response.json();
  }).then(data=>{if(!request.signal.aborted)setValue(data)}).catch(()=>{if(!request.signal.aborted)setFailed(true)});
  return ()=>request.abort();
 },[path,attempt]);
 return {value,failed,reload:()=>{setFailed(false);retry(n=>n+1)}};
}
export default function PlayerDashboard({profile,googleConnected,steamId,organizer=false,siteOwner=false,games=[]}:Props){
 const ru=useLanguageStore(s=>s.language==='ru');
 const t=(r:string,e:string)=>ru?r:e;
 const [active,setActive]=useState<'overview'|'history'|'organization'>('overview');
 const [game,select]=useState('');
 const hub=usePrivateData<HubData>('/api/hub');
 const history=usePrivateData<HistoryPage>('/api/match-history');
 const data=hub.value,stats=data?.stats;
 const teams=data?.teams.filter(team=>data.members.some(m=>m.team_id===team.id&&m.user_id===data.userId))||[];
 const team=teams.length===1?teams[0]:null;
 const canManage=organizer||siteOwner;
 const entries=data?.entries.filter(e=>data.ownEntryIds.includes(e.id)&&e.status==='approved')||[];
 const mine=data?.tournaments.filter(event=>['open','closed'].includes(event.status)&&
   (entries.some(e=>e.tournament_id===event.id)||(canManage&&event.organizer_id===data.userId)))||[];
 const scheduled=data?.matches.filter(m=>m.status==='scheduled'&&mine.some(t=>t.id===m.tournament_id)&&entries.some(e=>e.id===m.entry_a||e.id===m.entry_b)).sort((a,b)=>Date.parse(a.scheduled_at||a.starts_at)-Date.parse(b.scheduled_at||b.starts_at));
 const pending=data?.matches.find(m=>m.status==='scheduled'&&!m.engine_match&&data.tournaments.some(t=>t.id===m.tournament_id&&t.status!=='finished'&&(siteOwner||(organizer&&t.organizer_id===data.userId&&data.organizerGames?.includes(t.game)))));
 const ready=pending||scheduled?.[0];
 const current=data?.tournaments.find(t=>t.id===ready?.tournament_id)||mine[0];
 const url=current?'/tournaments?tournament='+encodeURIComponent(current.id)+'#tournament-'+encodeURIComponent(current.id):'';
 const selected=games.find(g=>g.id===game);
 const count=history.value?.items.filter(m=>m.game===game).length;
 const percent=stats?.matches?Math.round(stats.wins*100/stats.matches):null;
 const loading=t('Загрузка…','Loading…');
 const failure=(retry:()=>void)=><div role="alert">{t('Ошибка загрузки','Loading failed')} <button onClick={retry}>{t('Повторить','Retry')}</button></div>;
 return <section className={styles.profile} data-player-profile="">
 <div className={styles.inner}>
 <nav aria-label={t('Профиль','Profile')}>
 {(['overview','history'] as const).map(key=><button key={key} aria-current={active===key?'page':undefined} onClick={()=>setActive(key)}>{key==='overview'?t('Обзор','Overview'):t('История матчей','Match history')}</button>)}
 </nav>
 {active==='history'?<MatchHistory initialGame={game}/>:active==='organization'&&canManage?<>{siteOwner?<OrganizerAssignment ru={ru}/>:null}<HubPanel section="tournaments" organizerView/></>:<div className={styles.grid}>
 <section className={styles.identity}>
 <div className={styles.avatar} aria-hidden="true">{Array.from(profile.nickname||'?')[0]}</div>
 <h1 translate="no">{profile.nickname||t('Игрок','Player')}</h1>
 <small><Shield size={16}/> {t('Проверка DEAF|HUB · нет данных','DEAF|HUB verification · unavailable')}</small>
 <div className={styles.roles}><strong>{siteOwner?t('Владелец','Owner'):organizer?t('Организатор','Organizer'):t('Игрок','Player')}</strong>
 {team&&<span><Users size={17}/> {team.name}</span>}</div>
 <h2>{t('Аккаунты и контакты','Accounts and contacts')}</h2>
   <div className={styles.accountStrip} role="group" aria-label={t('Аккаунты и контакты','Accounts and contacts')}>
   {steamId?<div className={styles.stripProvider}><SteamProfile key={steamId} steamId={steamId} ru={ru}/></div>:<Link href="/profile/settings#steam-account" className={styles.stripProvider} aria-label={t('Steam — не привязан. Настроить подключение.','Steam — not connected. Set up connection.')} title={t('Привязать Steam','Link Steam')}><Image src="/auth/steam-mark.svg" width={32} height={32} alt=""/></Link>}
   {googleConnected?<div className={styles.stripProvider} role="img" aria-label={t('Google — подключён','Google — connected')}><Image src="/auth/google.svg" width={28} height={28} alt=""/></div>:null}
   <a href={profile.vk?'https://vk.com/'+profile.vk:'https://vk.com/'} target="_blank" rel="noopener noreferrer" onClick={openProviderWindow} className={styles.stripProvider} aria-label={profile.vk?t('VK — контакт, владение не подтверждено. Открыть в отдельном окне.','VK — contact, ownership not verified. Open in a separate window.'):t('VK — контакт не указан. Открыть сайт в отдельном окне.','VK — no contact provided. Open website in a separate window.')} title={profile.vk?t('VK — контакт','VK — contact'):t('VK — не подключён','VK — not connected')}><Image src="/auth/vk.svg" width={32} height={32} alt=""/></a>
   <a href="https://www.faceit.com/" target="_blank" rel="noopener noreferrer" onClick={openProviderWindow} className={styles.stripProvider} aria-label={t('FACEIT — подключение пока недоступно. Открыть сайт в отдельном окне.','FACEIT — linking is not available yet. Open website in a separate window.')} title={t('FACEIT — не подключён','FACEIT — not connected')}><Image src="/auth/faceit.svg" width={32} height={32} alt=""/></a>
  </div>
 <Link href="/profile/settings" aria-label={t('Редактировать профиль','Edit profile')}><Pencil size={16}/>{t('Редактировать профиль','Edit profile')}</Link>
 {canManage&&<button onClick={()=>setActive('organization')}>{t('Организация','Organization')} <ArrowUpRight size={17}/></button>}
 </section>
 <div className={styles.center}>
 {hub.failed?failure(hub.reload):!data?<p role="status">{loading}</p>:null}
 {current&&ready&&<section className={styles.action}><h2>{pending?t('Ожидается результат матча','Match result pending'):t('Назначен матч','Match assigned')}</h2>
 <p>{(ready.scheduled_at||(!ready.engine_match&&ready.starts_at))?new Date(ready.scheduled_at||ready.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'})+' UTC':t('Время уточняется','Time pending')}</p>
 <Link href={pending?url.split('#')[0]+'#result-'+encodeURIComponent(pending.id):url}>{pending?t('Подтвердить результат','Confirm result'):data?.engineIds.includes(current.id)?t('Открыть сетку','Open bracket'):t('К турниру','View tournament')}</Link></section>}
 {current&&!ready&&data&&!data.engineIds.includes(current.id)&&entries.some(e=>e.tournament_id===current.id)&&<CheckinLink key={current.id} id={current.id} user={data.userId} url={url} ru={ru}/>}
 {current&&<section><h2>{t('Текущий турнир','Current tournament')}</h2><Link href={url}>{current.title}<ArrowUpRight size={18}/></Link></section>}

 <section className={styles.stats}>
 <h2>{t('Статистика DEAF|HUB','DEAF|HUB statistics')}</h2>
 {stats&&percent!==null?<div className={styles.numbers}>
 <div className={styles.ring} style={{background:'conic-gradient(#39D6C1 '+percent+'%,#31405a 0)'}}><b>{percent}%<small>{t('побед','wins')}</small></b></div>
 {[[t('Матчи','Matches'),stats.matches],[t('Победы','Wins'),stats.wins],[t('Поражения','Losses'),stats.matches-stats.wins-stats.draws],[t('Ничьи','Draws'),stats.draws]].map(([label,n])=><div key={label}><small>{label}</small><strong>{n}</strong></div>)}
 </div>:stats?<p>{t('Пока нет сыгранных матчей','No games played yet')}</p>:null}
 <details className={styles.games}><summary>{t('Мои игры','My games')} · {games.length}<ChevronDown size={18}/></summary>
 {!games.length?<p>{t('Нет подтверждённых привязок игр','No verified game links')}</p>:games.map(g=><button key={g.id} aria-pressed={game===g.id} onClick={()=>select(g.id)}>{g.name}</button>)}
 {selected&&<div>{game==='cs2'?<><p>Premier · {selected.verifiedPremier||t('Нет данных','Unavailable')}</p><p>FACEIT · {selected.verifiedFaceit||t('Нет данных','Unavailable')}</p></>:<p>{selected.verifiedRank||t('Ранг недоступен','Rank unavailable')}</p>}
 {count!==undefined&&<p>DEAF|HUB · {t('Матчей','Matches')}: {count}{history.value?.nextCursor?'+':''}</p>}
 <button onClick={()=>setActive('history')}>{t('История матчей','Match history')}</button></div>}
 </details>
 <SeasonRankingStatus ru={ru}/>
 </section>
 </div>
 <aside className={styles.right}>
 <section><h2>{t('Команда','Team')}</h2>
 {teams.map(row=><div key={row.id}><strong>{row.name}</strong><div className={styles.roster}>{data?.members.filter(m=>m.team_id===row.id).slice(0,5).map(m=><span key={m.user_id} title={m.nickname} aria-label={m.nickname}>{Array.from(m.nickname||'?')[0]}</span>)}</div></div>)}
 <Link href="/team">{t('Состав и приглашения','Roster and invitations')}</Link></section>
 <section><h2><Wallet size={19}/>{t('Кошелёк','Wallet')}</h2><p>{t('Пока недоступен','Currently unavailable')}</p></section>
 <section><h2>{t('Последние матчи','Recent matches')}</h2>
 {history.failed?failure(history.reload):!history.value?loading:history.value.items.length?history.value.items.slice(0,2).map(m=><button key={m.match_id} onClick={()=>{select(m.game);setActive('history')}}><span>{m.tournament_title}<small>{m.player_a} · {m.player_b}</small></span>{m.score_a!==null&&m.score_b!==null&&<b>{m.score_a}:{m.score_b}</b>}</button>):<p>{t('Нет подтверждённых матчей','No confirmed matches')}</p>}
 </section>
 <ProfileAwards ru={ru}/>
 </aside>
 </div>}
 </div></section>
}

function CheckinLink({id,user,url,ru}:{id:string;user:string;url:string;ru:boolean}){
 const {value}=usePrivateData<{window:{enabled:boolean;opens_at:string;closes_at:string}|null;roster:{user_id:string;admission:string;checked_in:boolean;checkin_enabled:boolean}[]}>('/api/tournament-checkin?id='+encodeURIComponent(id));
 const w=value?.window;
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{
  if(!w?.enabled)return;
  const timer=setInterval(()=>setNow(Date.now()),1000);
  return ()=>clearInterval(timer);
 },[w]);
 if(!w?.enabled||!(Date.parse(w.opens_at)<=now&&now<Date.parse(w.closes_at))||!value?.roster?.some(row=>row.user_id===user&&row.admission==='approved'&&row.checkin_enabled&&!row.checked_in))return null;
 return <section className={styles.action}><h2>{ru?'Подтвердите готовность':'Confirm readiness'}</h2><Link href={url.split('#')[0]+'#check-in'}>{ru?'Пройти check-in':'Check in'}</Link></section>;
}
