'use client';
import {useState,useEffect} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {openProviderWindow} from '@/lib/provider-window';
import {Wallet,Pencil,ArrowUpRight,ChevronDown,Shield,Gamepad2,Trophy,Share2,Activity,Clock,TriangleAlert} from 'lucide-react';
import MatchHistory from '@/components/hub/MatchHistory';
import HubPanel from '@/components/hub/HubPanel';
import AuthPanel from './AuthPanel';
import SteamProfile from './SteamProfile';
import DotaPublicMatchGuide from '@/components/hub/DotaPublicMatchGuide';
import {useLanguageStore} from '@/store/useLanguageStore';
import type {PlayerProfile} from '@/lib/profile';
import type {HubData} from '@/lib/hub-types';
import type {OpenDotaMedal} from '@/lib/tournament/opendota-medal.server';
import type {HistoryPage} from '@/lib/match-history';
import {ProfileAwards} from '@/components/hub/TournamentOperations';
import SeasonRankingStatus from '@/components/hub/SeasonRankingStatus';
import styles from './PlayerDashboard.module.css';

type Game={id:string;name:string;verifiedRank?:string;verifiedPremier?:string;verifiedFaceit?:string};
type Props={profile:PlayerProfile;googleConnected:boolean;steamId:string|null;games?:Game[];dotaMedal?:OpenDotaMedal|null};
const dotaTiers = [
 ['Рекрут','Herald'], ['Страж','Guardian'], ['Рыцарь','Crusader'], ['Герой','Archon'],
 ['Легенда','Legend'], ['Властелин','Ancient'], ['Божество','Divine'], ['Титан','Immortal'],
] as const;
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
export default function PlayerDashboard({profile,googleConnected,steamId,games:links=[],dotaMedal}:Props){
 const gamesById=new Map(links.filter(g=>g.id.trim()&&g.name.trim()).map(g=>[g.id,g]));
 const dotaTier=dotaMedal&&dotaTiers[dotaMedal.tier-1];
 if(dotaTier&&!gamesById.has('dota2'))gamesById.set('dota2',{id:'dota2',name:'Dota 2'});
 const games=Array.from(gamesById.values());
 const ru=useLanguageStore(s=>s.language==='ru');
 const t=(r:string,e:string)=>ru?r:e;
 const [active,setActive]=useState<'overview'|'history'|'organization'>('overview');
 const [game,select]=useState<string|null>(null);
 const hub=usePrivateData<HubData>('/api/hub');
 const history=usePrivateData<HistoryPage>('/api/match-history');
 const data=hub.value,stats=data?.stats;
 const teams=data?.teams.filter(team=>data.members.some(m=>m.team_id===team.id&&m.user_id===data.userId))||[];
 const team=teams.length===1?teams[0]:null;
 const canManage=data?.organizer===true;
 const entries=data?.entries.filter(e=>data.ownEntryIds.includes(e.id)&&e.status==='approved')||[];
 const mine=data?.tournaments.filter(event=>['open','closed'].includes(event.status)&&
   (entries.some(e=>e.tournament_id===event.id)||(canManage&&event.organizer_id===data.userId)))||[];
 const scheduled=data?.matches.filter(m=>m.status==='scheduled'&&mine.some(t=>t.id===m.tournament_id)&&entries.some(e=>e.id===m.entry_a||e.id===m.entry_b)).sort((a,b)=>Date.parse(a.scheduled_at||a.starts_at)-Date.parse(b.scheduled_at||b.starts_at));
 const ready=scheduled?.[0];
 const current=data?.tournaments.find(t=>t.id===ready?.tournament_id)||mine[0];
 const url=current?'/tournaments?tournament='+encodeURIComponent(current.id)+'#tournament-'+encodeURIComponent(current.id):'';
 const selectedGame=game??(dotaTier?'dota2':'');
 const selected=games.find(g=>g.id===selectedGame);
 const count=history.value?.items.filter(m=>m.game===selectedGame).length;
 const percent=stats?.matches?Math.round(stats.wins*100/stats.matches):null;
 const [shared,setShared]=useState('');
 const [expanded,expand]=useState(false);
 const [wallet,showWallet]=useState(false);
 const recent=history.value?.items[0];
 const series=history.value?.items.filter(m=>m.confirmed_at).slice(0,8).reverse()||[];

 const gameIcon=(id:string)=>id==='dota2'||id==='cs2'||id==='fc'?<Image width={34} height={34} alt="" src={'/branding/game-logos/'+(id==='fc'?'ea-sports-fc.svg':id==='cs2'?'cs2.svg':'dota2-steam-icon.jpg')}/>:<Gamepad2 size={22}/>;
 async function share(){
  try{await navigator.clipboard.writeText(profile.nickname);setShared(t('Ник скопирован','Nickname copied'))}
  catch{setShared(t('Не удалось скопировать ник','Could not copy nickname'))}
 }
 const loading=t('Загрузка…','Loading…');
 const failure=(retry:()=>void)=><div role="alert">{t('Ошибка загрузки','Loading failed')} <button onClick={retry}>{t('Повторить','Retry')}</button></div>;
 const walletControl=<>
 <button className={styles.walletToggle} aria-expanded={wallet} onClick={()=>showWallet(!wallet)}><Wallet size={17}/>{t('Кошелёк','Wallet')}</button>
 {wallet&&<p className={styles.walletNote}>{t('Кошелёк пока недоступен','Wallet currently unavailable')}</p>}
 </>;
 return <section className={styles.profile} data-player-profile="">
 <div className={styles.inner}>
 {!(active==='organization'&&canManage)&&<nav className={active==='overview'?styles.overviewTabs:undefined} aria-label={t('Профиль','Profile')}>
 {(['overview','history'] as const).map(key=><button key={key} aria-current={active===key?'page':undefined} onClick={()=>setActive(key)}>{key==='overview'?t('Обзор','Overview'):t('История матчей','Match history')}</button>)}
 </nav>}
 {active==='history'?<MatchHistory/>:active==='organization'&&canManage?<HubPanel section="tournaments" own organizerView={{nickname:profile.nickname,onBack:()=>setActive('overview')}}/>:<div className={styles.grid}>
 <section className={styles.identity}>
 <div className={styles.mobileWallet}>{walletControl}</div>
 <div className={styles.avatar} aria-hidden="true">{Array.from(profile.nickname||'?')[0]}</div>
 <div className={styles.profileName}>
 <h1 translate="no">{profile.nickname||t('Игрок','Player')}</h1>
 {canManage&&<span className={styles.organizerBadge}>{t('Организатор','Organizer')}</span>}
 </div>
 <small className={styles.status}><Shield size={16}/> {t('Проверка DEAF|HUB · нет данных','DEAF|HUB verification · unavailable')}</small>
 {(team||current||!canManage)&&<div className={styles.roles}>{(!canManage||current)&&<strong>{!canManage&&<><Trophy size={17}/> {t('Игрок','Player')}</>}{current&&<Link className={styles.roleEvent} href={url}>{current.title} <ArrowUpRight size={15}/></Link>}</strong>}
 {team&&<Link href="/team"><span className={styles.teamMark} aria-hidden="true">{Array.from(team.name.trim())[0]}</span>{team.name}</Link>}</div>}
 <h2>{t('Аккаунты и контакты','Accounts and contacts')}</h2>
   <div className={styles.accountStrip} role="group" aria-label={t('Аккаунты и контакты','Accounts and contacts')}>
   {steamId?<div className={styles.stripProvider}><SteamProfile key={steamId} steamId={steamId} ru={ru}/></div>:<Link href="#steam-account" className={styles.stripProvider} aria-label={t('Steam — не привязан. Настроить подключение.','Steam — not connected. Set up connection.')} title={t('Привязать Steam','Link Steam')}><Image src="/auth/steam-mark.svg" width={32} height={32} alt=""/></Link>}
   {googleConnected?<div className={styles.stripProvider} role="img" aria-label={t('Google — подключён','Google — connected')}><Image src="/auth/google.svg" width={28} height={28} alt=""/></div>:null}
   <a href={profile.vk?'https://vk.com/'+profile.vk:'https://vk.com/'} target="_blank" rel="noopener noreferrer" onClick={openProviderWindow} className={styles.stripProvider} aria-label={profile.vk?t('VK — контакт, владение не подтверждено. Открыть в отдельном окне.','VK — contact, ownership not verified. Open in a separate window.'):t('VK — контакт не указан. Открыть сайт в отдельном окне.','VK — no contact provided. Open website in a separate window.')} title={profile.vk?t('VK — контакт','VK — contact'):t('VK — не подключён','VK — not connected')}><Image src="/auth/vk.svg" width={32} height={32} alt=""/></a>
   <a href="https://www.faceit.com/" target="_blank" rel="noopener noreferrer" onClick={openProviderWindow} className={styles.stripProvider} aria-label={t('FACEIT — подключение пока недоступно. Открыть сайт в отдельном окне.','FACEIT — linking is not available yet. Open website in a separate window.')} title={t('FACEIT — не подключён','FACEIT — not connected')}><Image src="/auth/faceit.svg" width={32} height={32} alt=""/></a>
  </div>
 <div className={styles.tools}><Link href="/profile/settings" aria-label={t('Редактировать профиль','Edit profile')}><Pencil size={16}/>{t('Профиль','Edit profile')}</Link>
 <button aria-label={t('Копировать ник','Copy nickname')} onClick={share}><Share2 size={16}/>{t('Копировать ник','Copy nickname')}</button></div>
 {!steamId&&<div id="steam-account" className={styles.steamLink}><AuthPanel steamOnly/></div>}
 {steamId&&<DotaPublicMatchGuide ru={ru} profile/>}
 {shared&&<small role="status">{shared}</small>}
 </section>
 <div className={styles.center}>
 {canManage&&<section className={styles.organizerPanel}>
 <h2><Trophy size={20} aria-hidden="true"/>{t('Кабинет организатора','Organizer workspace')}</h2>
 <button type="button" className={styles.manage} onClick={()=>setActive('organization')}>
 <Trophy className={styles.mobileOrgIcon} size={20} aria-hidden="true"/>
 <span className={styles.desktopOrgText}>{t('Открыть кабинет','Open workspace')}</span>
 <span className={styles.mobileOrgText}>{t('Организация','Organization')}</span>
 <ArrowUpRight size={17} aria-hidden="true"/>
 </button>
 </section>}
 {hub.failed?failure(hub.reload):!data?<p role="status">{loading}</p>:null}
 {current&&ready&&<section className={styles.action}><h2><TriangleAlert size={23}/>{t('Назначен матч','Match assigned')}</h2>
 <p>{(ready.scheduled_at||(!ready.engine_match&&ready.starts_at))?new Date(ready.scheduled_at||ready.starts_at).toLocaleString(ru?'ru-RU':'en-GB',{timeZone:'UTC'})+' UTC':t('Время уточняется','Time pending')}</p>
 <Link href={url}>{data?.engineIds.includes(current.id)?t('Открыть сетку','Open bracket'):t('К турниру','View tournament')}</Link></section>}
 {current&&!ready&&data&&!data.engineIds.includes(current.id)&&entries.some(e=>e.tournament_id===current.id)&&<CheckinLink key={current.id} id={current.id} user={data.userId} url={url} ru={ru}/>}
 {current&&<section className={styles.event}><h2><Activity size={17}/>{t('Текущий турнир','Current tournament')}</h2><Link href={url}>{gameIcon(current.game)}<strong>{current.title}</strong><ArrowUpRight size={18}/></Link></section>}

 <section className={styles.stats}><div className={styles.metrics}>
 <h2><Activity size={19}/>{t('Статистика DEAF|HUB','DEAF|HUB statistics')}<button onClick={()=>setActive('history')}>{t('Все','View all')} ›</button></h2>
 <div className={styles.mobileMetrics}>
 <div>{t('Победы','Win rate')}<strong>{percent===null?'—':percent+'%'}</strong></div>
 <div>{t('Турниры','Events')}<strong>{data?mine.length:'—'}</strong></div>
 <div>{t('Матчи','Matches')}<strong>{stats?.matches??'—'}</strong></div>
 </div>
 {recent&&<button className={styles.latest} onClick={()=>setActive('history')}><Clock size={16}/>{recent.tournament_title} · {recent.player_a} — {recent.player_b} ›</button>}
 {stats&&<div className={styles.numbers}>
 <div className={styles.ring} style={percent===null?undefined:{background:`conic-gradient(#39D6C1 ${percent}%,#31405a 0)`}}>
 <b><small>{t('Винрейт','Win rate')}</small>{percent===null?'—':percent+'%'}
 {percent!==null&&<small>{stats.wins}–{stats.matches-stats.wins-stats.draws}{stats.draws?`–${stats.draws}`:''}</small>}</b>
 </div>
 <dl className={styles.statCounts}>
 {[[t('Матчи','Matches'),stats.matches],[t('Победы','Wins'),stats.wins],[t('Поражения','Losses'),stats.matches-stats.wins-stats.draws]].map(([label,n])=><div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}
 </dl>
 </div>}
 {stats&&percent===null&&<p className={styles.mobileEmptyStats}>{t('Пока нет сыгранных матчей','No games played yet')}</p>}
 </div><div className={styles.lower}>{games.length>0&&<div className={styles.games}>
 {games.length>1&&<button className={styles.toggle} aria-expanded={expanded} onClick={()=>expand(!expanded)}><Gamepad2 size={21}/>{t('Мои игры','My games')}<b>{games.length}</b><ChevronDown size={18}/></button>}
 <div className={games.length===1||expanded?styles.open:styles.closed}>
 {games.map(g=><button key={g.id} aria-label={g.name} aria-pressed={selectedGame===g.id} onClick={()=>select(selectedGame===g.id?'':g.id)}>{g.id==='dota2'?<><Image unoptimized className={styles.dotaGameMark} src="/branding/game-logos/dota2-steam-icon.jpg" width={28} height={28} alt=""/><span>Dota 2</span></>:<>{gameIcon(g.id)}{g.name}</>}<ChevronDown size={16}/></button>)}
 {selected&&<div>{selectedGame==='dota2'&&dotaMedal&&dotaTier?<div className={styles.dotaRank}>
 <span className={styles.medalArt} aria-hidden="true">
 <Image unoptimized src={`/branding/dota-ranks/rank_icon_${dotaMedal.tier}.webp`} width={64} height={64} alt=""/>
 {dotaMedal.stars>0&&dotaMedal.stars<=5&&<Image unoptimized src={`/branding/dota-ranks/rank_star_${dotaMedal.stars}.webp`} width={64} height={64} alt=""/>}
 </span>
 <p><strong>{dotaTier[ru?0:1]}{dotaMedal.stars>0&&<>{' '}<span aria-label={t('Звёзды','Stars')}>{dotaMedal.stars} ★</span></>}</strong><br/>
 {t('Медаль по данным OpenDota от','OpenDota medal as of')}{' '}
 <time dateTime={dotaMedal.observedAt}>{new Intl.DateTimeFormat(ru?'ru-RU':'en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(dotaMedal.observedAt))}</time>
 </p></div>:selectedGame==='cs2'&&(selected.verifiedPremier||selected.verifiedFaceit)?<>{selected.verifiedPremier&&<p>Premier · {selected.verifiedPremier}</p>}{selected.verifiedFaceit&&<p>FACEIT · {selected.verifiedFaceit}</p>}</>:<p>{selected.verifiedRank||t('Ранг недоступен','Rank unavailable')}</p>}
 {count!==undefined&&<p>DEAF|HUB · {t('Матчей','Matches')}: {count}{history.value?.nextCursor?'+':''}</p>}
 <button onClick={()=>setActive('history')}>{t('История матчей','Match history')}</button></div>}
 </div></div>}
 {series.length>1?<div className={styles.chart}><small>{t('Подтверждённые матчи · накопительно','Confirmed matches · cumulative')}</small>
 <svg viewBox="0 0 260 110" role="img" aria-label={t('Число подтверждённых матчей по играм','Confirmed matches by game')}>
 {[20,45,70,95].map(y=><path key={y} d={'M0 '+y+' H260'} stroke="#ffffff1f"/>)}
 {Array.from(new Set(series.map(m=>m.game))).map((id,i)=><polyline key={id} fill="none" stroke={['#39d6c1','#75adff','#ffd07c'][i]} strokeWidth="3" points={series.map((_,j)=>[5+250*j/(series.length-1),100-90*series.slice(0,j+1).filter(m=>m.game===id).length/series.length].join(',')).join(' ')}/>)}
 </svg>
 {Array.from(new Set(series.map(m=>m.game))).map((id,i)=><span key={id} style={{color:['#39d6c1','#75adff','#ffd07c'][i]}}>{id.toUpperCase()} · {series.filter(m=>m.game===id).length} </span>)}
 </div>:<div className={styles.emptyChart}>
 <small>{t('Динамика матчей','Match activity')}</small>
 <p>{history.failed?t('История недоступна','History unavailable'):!history.value?loading:t('Недостаточно данных для графика','Not enough data for a chart')}</p>
 </div>}</div>
 </section>
 </div>
 <aside className={styles.right}>
 <section className={styles.teamPanel}><h2>{t('Команда','Team')}</h2>
 {teams.map(row=><div key={row.id}><strong>{row.name}</strong><div className={styles.roster}>{data?.members.filter(m=>m.team_id===row.id).slice(0,5).map(m=><span key={m.user_id} title={m.nickname} aria-label={m.nickname}>{Array.from(m.nickname||'?')[0]}</span>)}</div></div>)}
 <Link href="/team">{t('Состав и приглашения','Roster and invitations')}</Link></section>
 <section className={styles.desktopWallet}><h2>{t('Кошелёк','Wallet')}</h2>{walletControl}</section>

 <section className={styles.recentPanel}><h2>{t('Последние матчи','Recent matches')}</h2>
 {history.failed?failure(history.reload):!history.value?loading:history.value.items.length?history.value.items.slice(0,2).map(m=><button key={m.match_id} onClick={()=>setActive('history')}><span>{gameIcon(m.game)}</span><span>{m.tournament_title}<small>{m.player_a} · {m.player_b}</small></span>{m.score_a!==null&&m.score_b!==null&&<b>{m.score_a}:{m.score_b}</b>}</button>):<p>{t('Нет подтверждённых матчей','No confirmed matches')}</p>}
 </section>
 <div className={styles.extras}><ProfileAwards ru={ru}/>
 <SeasonRankingStatus ru={ru}/></div>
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
