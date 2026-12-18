'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import MatchResultRow from './MatchResultRow';
import {useLanguageStore} from '@/store/useLanguageStore';
import {historyDate,historyScore,type HistoryPage} from '@/lib/match-history';
async function fetchPage(cursor:string|null,signal:AbortSignal):Promise<HistoryPage>{
 const response=await fetch('/api/match-history'+(cursor?'?cursor='+encodeURIComponent(cursor):''),{cache:'no-store',signal});
 if(!response.ok)throw Error(response.status===401?'auth':'unavailable');
 return response.json();
}
export default function MatchHistory({initialGame=''}:{initialGame?:string}={}){
 const [game,setGame]=useState(initialGame);
 const ru=useLanguageStore(s=>s.language==='ru'),text=(r:string,e:string)=>ru?r:e;
 const [page,setPage]=useState<HistoryPage & {addedFrom?:number}>({items:[],nextCursor:null}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null);
 const retryCursor=useRef<string|null>(null);
 useEffect(()=>{const request=new AbortController();controller.current=request;
  void fetchPage(null,request.signal).then(value=>{if(!request.signal.aborted){setPage(value);setError('');setLoading(false);}}).catch(e=>{if(!request.signal.aborted){setError(e.message);setLoading(false);}});
  return()=>controller.current?.abort();
 },[]);
 async function load(cursor:string|null){
  retryCursor.current=cursor;
  controller.current?.abort();const request=new AbortController();controller.current=request;setLoading(true);setError('');
  try{const value=await fetchPage(cursor,request.signal);if(!request.signal.aborted)setPage(current=>{
   if(!cursor)return value;
   const seen=new Set(current.items.map(m=>m.match_id));
   const items=[...current.items];
   for(const match of value.items){
    if(seen.has(match.match_id))continue;
    seen.add(match.match_id);
    items.push(match);
   }
   return {items,nextCursor:value.nextCursor,addedFrom:current.items.length};
  });}
  catch(e){if(!request.signal.aborted){const message=e instanceof Error?e.message:'unavailable';setError(message);if(message==='auth'){setPage({items:[],nextCursor:null});retryCursor.current=null;}}}
  finally{if(!request.signal.aborted)setLoading(false);}
 }
 return <section className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">{text('История матчей DEAF|HUB','DEAF|HUB match history')}</h2><button type="button" disabled={loading} onClick={()=>void load(null)} className="min-h-11 rounded-xl border border-white/15 px-4 py-3 text-sm disabled:opacity-40">{text('Обновить','Refresh')}</button></div>
 <p className="text-sm leading-6 text-white/60">{text('Здесь только подтверждённые матчи, где вы были в заявке. Выберите игру или откройте матч, чтобы посмотреть итог. Подпись рядом с датой показывает, что именно известно о времени встречи.','This is your history of confirmed matches from entries you were part of. Choose a game or open a match to see the result. The date label tells you which time is available.')}</p>
 {error?<div role="alert" className="space-y-3 rounded-2xl border border-white/10 p-5"><p>{error==='auth'?text('Войдите, чтобы посмотреть свою историю.','Sign in to view your history.'):text('Не удалось загрузить историю. Нажмите «Повторить».','Could not load match history. Select Retry.')}</p>{error==='auth'?<Link href="/sign-in" className="inline-flex min-h-11 items-center text-primary">{text('Войти','Sign in')}</Link>:<button type="button" disabled={loading} onClick={()=>void load(retryCursor.current)} className="min-h-11 text-primary">{text('Повторить','Retry')}</button>}</div>:null}
 <label className="flex flex-wrap items-center gap-3">{text('Фильтр по игре','Filter by game')}<select className="min-h-11 max-w-full rounded-xl bg-[#0B1220] px-4" value={game} onChange={e=>setGame(e.target.value)}>
 <option value="">{text('Все игры','All games')}</option>
 {[...new Set(['dota2','cs2','fc',...page.items.map(m=>m.game),game])].filter(Boolean).map(id=><option key={id} value={id}>{id==='dota2'?'Dota 2':id==='fc'?'EA SPORTS FC':id.toUpperCase()}</option>)}
 </select></label>
 {game&&!loading&&!error&&page.items.length>0&&!page.items.some(m=>m.game===game)?<p role="status">{page.nextCursor?text('Среди загруженных матчей этой игры нет. Нажмите «Загрузить ещё».','No matches for this game on the pages loaded so far. Select “Load more”.'):text('Нет матчей по этой игре.','No matches for this game.')}</p>:null}
 {page.items.filter(m=>!game||m.game===game).map(match=><MatchResultRow key={match.match_id} game={match.game} ru={ru} tournament={match.tournament_title} playerA={match.player_a} playerB={match.player_b} score={historyScore(match,ru)} footballScore={match.game==='fc'&&match.result_kind==='played'&&match.score_a!==null&&match.score_b!==null?{a:match.score_a,b:match.score_b,penalties:match.penalties}:undefined} dotaMatch={match.game==='dota2'&&match.source==='engine'?{tournament:match.tournament_id,match:match.match_id.split('/').at(-1)!}:undefined} date={historyDate(match,ru)} outcome={match.game==='fc'?match.outcome:undefined} label={match.game==='fc'&&match.outcome==='win'?text('Победа','Victory'):match.game==='fc'&&match.outcome==='loss'?text('Поражение','Defeat'):text('Подтверждён','Confirmed')}/>)}

 {loading?<p role="status" className="text-sm text-white/60">{text('Загрузка истории…','Loading history…')}</p>:!error&&!page.items.length?<p role="status" className="rounded-2xl border border-white/10 p-5 text-white/60">{text('Подтверждённых матчей пока нет.','No confirmed matches yet.')}</p>:null}
 {!loading&&!error&&page.addedFrom!==undefined&&page.items.length>0&&
  page.items.some(m=>!game||m.game===game)&&!page.items.slice(page.addedFrom).some(m=>!game||m.game===game)?
  <p role="status">{game?text('На этой странице нет новых матчей по выбранной игре.','No new matches for this game on this page.'):text('На этой странице нет новых матчей.','No new matches on this page.')}</p>:null}
 {page.nextCursor?<button type="button" disabled={loading} onClick={()=>void load(page.nextCursor)} className="min-h-11 rounded-xl bg-primary px-4 py-3 font-bold text-background disabled:opacity-40">{text('Загрузить ещё','Load more')}</button>:null}
 </section>;
}
