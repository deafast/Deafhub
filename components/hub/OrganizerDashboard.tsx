'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, ClipboardList, FileText, GitFork, LayoutGrid, Plus, Scale, ShieldCheck, Trophy } from 'lucide-react';
import { GAME_OPTIONS, type GameFilter } from '@/lib/tournament-filters';
import type { HubTournament } from '@/lib/hub-types';
import styles from './OrganizerDashboard.module.css';
import OrganizerRights from './OrganizerRights';

const brands = {
 dota2: { image: '/branding/game-logos/dota2-steam-icon.jpg', mode: ['Турниры', 'Tournaments'], logo: 'dota2-logo.webp' },
 cs2: { image: '/branding/game-logos/cs2-cabinet.png', mode: ['Турниры и черновики', 'Tournaments and drafts'], logo: 'cs2-logo.webp' },
 fc: { image: '/branding/game-logos/ea-sports-fc-cabinet.png', mode: ['1×1 · Турниры и черновики', '1×1 · Tournaments and drafts'], logo: 'fc27-logo.webp' },
};

type Props = {
 ru: boolean;
 nickname: string;
 owner: boolean;
 games: string[];
 canManage: (tournament: HubTournament) => boolean;
 game: GameFilter;
 setGame: (game: GameFilter) => void;
 query: string;
 setQuery: (query: string) => void;
 tournaments: HubTournament[];
 date: (value: string) => string;
 status: (value: string) => string;
 onBack: () => void;
 createForm: ReactNode;
 drafts: ReactNode;
 renderTournament: (tournament: HubTournament) => ReactNode;
};

export default function OrganizerDashboard({ru,nickname,owner,games,canManage,game,setGame,query,setQuery,tournaments,date,status,onBack,createForm,drafts,renderTournament}:Props) {
 const [view,setView] = useState<'overview'|'tournaments'|'drafts'|'rights'>('overview');
 const availableGames=GAME_OPTIONS.filter(option=>games.includes(option.id));
 const hasDrafts=games.includes('cs2')||games.includes('fc');
 const showRights=owner&&view==='rights';
 const [statusFilter,setStatusFilter] = useState('');
 const [selectedId,setSelectedId] = useState('');
 const creation = useRef<HTMLDetailsElement>(null);
 const detail = useRef<HTMLDivElement>(null);
 const id = useId();
 const text = (r:string,e:string) => ru?r:e;
 const gameName = (value:string) => GAME_OPTIONS.find(option=>option.id===value)?.name??value;
 const filtered = tournaments.filter(t=>(game==='all'||game===t.game)&&(!statusFilter||statusFilter===t.status)
  &&t.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 const selected = filtered.find(t=>t.id===selectedId);
 const tools = [
  { key:'entries', label:text('Заявки и допуск','Entries and eligibility'), Icon:ClipboardList },
  { key:'bracket', label:text('Матчи и сетка','Matches and bracket'), Icon:GitFork },
  { key:'judging', label:text('Споры и судейство','Disputes and refereeing'), Icon:Scale },
  { key:'rules', label:text('Регламенты','Rules'), Icon:FileText },
 ];
 function goToTool(key:string){
  const target=detail.current?.querySelector<HTMLElement>(`[data-organizer-tool="${key}"]`);
  if(!target)return;
  for(let parent:HTMLElement|null=target;parent&&parent!==detail.current;parent=parent.parentElement)
   if(parent instanceof HTMLDetailsElement)parent.open=true;
  const control=target.querySelector<HTMLElement>('summary')??target;
  control.focus();
  control.scrollIntoView({block:'start'});
 }
 function openCreation(){
  if(!creation.current)return;
  creation.current.open=true;
  creation.current.querySelector('summary')?.focus();
  creation.current.scrollIntoView({block:'start'});
 }
 const nav = [
  {key:'overview',label:text('Обзор','Overview'),Icon:LayoutGrid},
  {key:'tournaments',label:text('Турниры','Tournaments'),Icon:Trophy},
  {key:'drafts',label:text('Черновики','Drafts'),Icon:FileText},
 ] as const;
 return <section className={styles.shell} aria-labelledby={id}>
  <aside className={styles.sidebar}>
   <div className={styles.identity}><span aria-hidden="true">{Array.from(nickname||'O')[0]}</span><div><strong>{nickname||text('Организатор','Organizer')}</strong><small>{owner?text('Владелец','Site owner'):text('Организатор','Organizer')}</small></div></div>
   <nav aria-label={text('Разделы кабинета','Organizer sections')}>
    {nav.filter(item=>item.key!=='drafts'||hasDrafts).map(({key,label,Icon})=><button type="button" key={key} aria-current={view===key?'page':undefined} onClick={()=>setView(key)}><Icon aria-hidden="true"/>{label}</button>)}
    {owner&&<button type="button" aria-current={showRights?'page':undefined} onClick={()=>setView('rights')}><ShieldCheck aria-hidden="true"/>{text('Организаторы и права','Organizers and permissions')}</button>}
    <p>{text('После выбора турнира','After selecting a tournament')}</p>
    {tools.map(({key,label,Icon})=><button type="button" key={key} disabled={!selected||!canManage(selected)||view==='drafts'||showRights} onClick={()=>goToTool(key)}><Icon aria-hidden="true"/>{label}</button>)}
   </nav>
   <button type="button" className={styles.back} onClick={onBack}><ArrowLeft aria-hidden="true"/>{text('Профиль игрока','Player profile')}</button>
  </aside>
  <div className={styles.content}>
   <div className={styles.heading}>
    <div><h1 id={id}>{text('Кабинет организатора','Organizer workspace')}</h1><p>{text('Управляйте своими турнирами и черновиками.','Manage your tournaments and drafts.')}</p></div>
    {!showRights&&<button type="button" className={styles.primary} onClick={openCreation}><Plus aria-hidden="true"/>{text('Создать турнир','Create tournament')}</button>}
   </div>
   {view==='overview'&&<div className={styles.disciplines}>
    {availableGames.map(({id:gameId,name})=><button type="button" key={gameId} className={owner?styles.panorama:undefined} aria-label={owner?text(`Турниры ${name}`,`${name} tournaments`):undefined} aria-pressed={game===gameId} data-game={gameId} onClick={()=>{setGame(gameId);setView('tournaments');}}>
     {owner?<>{gameId==='dota2'&&<span className={styles.infernalFace} aria-hidden="true"/>}
      <img className={styles.fullBrand} src={`/branding/owner-game-tiles/${brands[gameId].logo}`} alt=""/>
     </>:<>
      <span className={styles.brand}><img src={brands[gameId].image} alt="" width="34" height="34"/></span>
      <span><strong>{name}</strong><small>{brands[gameId].mode[ru?0:1]}</small></span>
     </>}<ChevronRight aria-hidden="true"/>
    </button>)}
   </div>}
   {!showRights&&<details ref={creation} className={styles.card}>
    <summary>{text('Новый турнир','New tournament')}</summary>{createForm}
   </details>}
   {showRights?<section className={styles.card}><h2>{text('Организаторы и права','Organizers and permissions')}</h2><OrganizerRights ru={ru}/></section>:view==='drafts'&&hasDrafts?<section className={styles.card}><h2>{text('Черновики','Drafts')}</h2>{drafts}</section>:<>
    <div className={styles.work}>
     <section className={styles.card}>
      <div className={styles.tableHead}><h2>{owner?text('Все турниры','All tournaments'):text('Мои турниры','My tournaments')}</h2>
       <select aria-label={text('Статус турнира','Tournament status')} value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>
        <option value="">{text('Все статусы','All statuses')}</option>
        {['open','closed','finished'].map(value=><option key={value} value={value}>{status(value)}</option>)}
       </select>
      </div>
      <div className={styles.filters}>
       <div role="group" aria-label={text('Фильтр по игре','Filter by game')}>
        <button type="button" aria-pressed={game==='all'} onClick={()=>setGame('all')}>{text('Все игры','All games')}</button>
        {availableGames.map(option=><button type="button" key={option.id} aria-pressed={game===option.id} onClick={()=>setGame(option.id)}>{option.name}</button>)}
       </div>
       <input type="search" aria-label={text('Поиск по названию','Search by title')} placeholder={text('Поиск по названию','Search by title')} value={query} onChange={event=>setQuery(event.target.value)}/>
      </div>
      {filtered.length?<table className={styles.table}>
       <thead><tr>{[text('Турнир','Tournament'),text('Дисциплина','Game'),text('Начало','Start'),text('Статус','Status')].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
       <tbody>{filtered.map(t=><tr key={t.id}>
        <th scope="row"><button type="button" aria-expanded={t.id===selected?.id} onClick={()=>setSelectedId(t.id===selected?.id?'':t.id)}>{t.title}</button></th>
        <td>{gameName(t.game)}</td><td>{date(t.starts_at)}</td><td>{status(t.status)}</td>
       </tr>)}</tbody>
      </table>:<div className={styles.empty} role="status"><Trophy aria-hidden="true"/>
       <strong>{tournaments.length?text('По этому фильтру турниров нет','No tournaments match these filters'):text('Турниров пока нет','No tournaments yet')}</strong>
       <p>{tournaments.length?text('Измените игру, статус или запрос.','Change the game, status or search.'):text('Создайте турнир, чтобы открыть его заявки и сетку.','Create a tournament to manage entries and its bracket.')}</p>
      </div>}
     </section>
     <aside className={styles.card}>
      <h2>{text('Ближайшие действия','Next actions')}</h2>
      <button type="button" className={styles.next} onClick={openCreation}><Plus aria-hidden="true"/>{text('Создать турнир','Create tournament')}</button>
      {hasDrafts&&<button type="button" className={styles.next} onClick={()=>setView('drafts')}><FileText aria-hidden="true"/>{text('Открыть черновики','Open drafts')}</button>}
     </aside>
    </div>
    <section className={styles.card}>
     <div className={styles.tableHead}><h2>{text('Инструменты турнира','Tournament tools')}</h2><p>{selected?.title??text('Турнир не выбран','No tournament selected')}</p></div>
     <div className={styles.tools}>{tools.map(({key,label,Icon})=><button type="button" key={key} disabled={!selected||!canManage(selected)} onClick={()=>goToTool(key)}><Icon aria-hidden="true"/><strong>{label}</strong>{!selected&&<small>{text('После выбора турнира','After selecting a tournament')}</small>}</button>)}</div>
     {selected&&!canManage(selected)&&<p>{text('Турнир другого организатора доступен для просмотра.','Another organizer’s tournament is available to view.')}</p>}
    </section>
    {selected&&<div ref={detail} className={styles.detail}>{renderTournament(selected)}</div>}
   </>}
  </div>
 </section>;
}
