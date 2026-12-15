'use client';
import {useState} from 'react';
import {createClient} from '@/lib/supabase/client';
type Row={game:'dota2'|'cs2';place:number;nickname:string;matches:number;wins:number};

export default function SeasonRankingStatus({ru}:{ru:boolean}){
 const [rows,setRows]=useState<Row[]|null>(null);
 const [status,setStatus]=useState<'idle'|'loading'|'error'>('idle');
 const text=(r:string,e:string)=>ru?r:e;
 async function load(){
  const client=createClient();
  if(!client){setStatus('error');return;}
  setStatus('loading');
  try{
   const {data,error}=await client.rpc('hub_confirmed_leaderboards');
   if(error)throw error;
   setRows(data??[]);setStatus('idle');
  }catch{setRows(null);setStatus('error');}
 }
 return <details className="rounded-2xl border border-white/10 bg-popover p-5">
  <summary className="min-h-11 cursor-pointer font-bold">{text('Топ-10 DEAF|HUB','DEAF|HUB top 10')}</summary>
  <p className="text-sm text-white/70">{text('За всё время. Сначала больше побед. При равенстве выше игрок с меньшим числом матчей. Учитываются завершённые сыгранные матчи DEAF|HUB.','All time. More wins rank first, with fewer matches as the tiebreaker. Only completed, played DEAF|HUB matches count.')}</p>
  <button type="button" className="min-h-11 text-primary" disabled={status==='loading'} onClick={()=>void load()}>{status==='error'?text('Повторить загрузку','Retry loading'):rows?text('Обновить','Refresh'):text('Показать рейтинг','Show rankings')}</button>
  <p role="status">{status==='loading'?text('Загружаем рейтинг…','Loading rankings…'):status==='error'?text('Не удалось загрузить рейтинги Dota 2 и CS2.','Could not load the Dota 2 and CS2 rankings.'):''}</p>
  {rows?(['dota2','cs2'] as const).map(game=>{
   const list=rows.filter(row=>row.game===game);
   return <section key={game} className="mt-4"><h4 className="font-bold">{game==='dota2'?'Dota 2':'CS2'}</h4>
    {list.length?<ol>{list.map(row=><li key={row.place} className="break-words">{row.place}. {row.nickname} · {row.wins} {text('побед','wins')} / {row.matches} {text('матчей','matches')}</li>)}</ol>:<p>{text('Подтверждённых результатов пока нет.','No confirmed results yet.')}</p>}
   </section>;
  }):null}
  <p className="mt-4 text-sm text-white/70">MMR Dota 2 / CS2 Premier / FACEIT — {text('нет данных из проверенного источника','no data from a verified source')}.</p>
 </details>;
}
