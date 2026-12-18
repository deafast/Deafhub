'use client';

import {useEffect,useState} from 'react';
import {openDisputes,type ReportPlayer,type TournamentReportData} from '@/lib/tournament/open-disputes';
import type {State} from '@/lib/tournament/engine';
import type {HubTournament} from '@/lib/hub-types';

type Task='disputes'|'entries'|'checkin';
type Snapshot={disputes:number;checkin:number;checkinUntil:number|null};
type Checkin={
 window:{enabled:boolean;opens_at:string;closes_at:string}|null;
 roster:{admission:string;checkin_enabled:boolean;checked_in:boolean}[];
};

async function read<T>(path:string,id:string,signal:AbortSignal):Promise<T>{
 const response=await fetch('/api/'+path+'?id='+encodeURIComponent(id),{cache:'no-store',signal});
 if(!response.ok)throw Error();
 return response.json();
}

export default function OrganizerAttention({event,ru,launched,pending,onOpen}:{
 event:HubTournament;ru:boolean;launched:boolean;pending:number;onOpen:(task:Task)=>void;
}){
 const [attempt,retry]=useState(0);
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [failed,setFailed]=useState(false);
 const t=(r:string,e:string)=>ru?r:e;
 const checkinEligible=!launched&&event.status!=='finished';
 const button='inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3 text-primary focus-visible:outline-2 focus-visible:outline-primary';

 useEffect(()=>{
  const controller=new AbortController();
  const {signal}=controller;
  let timer:ReturnType<typeof setTimeout>;
  const disputes=launched?Promise.all([
   read<TournamentReportData>('tournament-results',event.id,signal),
   read<{state:State|null}>('tournament-engine',event.id,signal),
   read<{players:ReportPlayer[]}>('tournament-operations',event.id,signal),
  ]).then(([reports,engine,operations])=>{
   if(!engine.state||!Array.isArray(operations.players))throw Error();
   return openDisputes(reports,engine.state,true,operations.players).length;
  }):Promise.resolve(0);
  const checkin=checkinEligible?read<Checkin>('tournament-checkin',event.id,signal).then(({window,roster})=>{
   if(!Array.isArray(roster))throw Error();
   const now=Date.now();
   const until=Date.parse(window?.closes_at??'');
   const open=window?.enabled&&Date.parse(window.opens_at)<=now&&now<until;
   return {checkin:open?roster.filter(p=>p.admission==='approved'&&p.checkin_enabled===true&&p.checked_in===false).length:0,checkinUntil:open?until:null};
  }):Promise.resolve({checkin:0,checkinUntil:null});
  void Promise.all([disputes,checkin]).then(([count,readiness])=>{
   if(signal.aborted)return;
   setSnapshot({disputes:count,...readiness});
   if(readiness.checkinUntil!==null){
    timer=setTimeout(()=>setSnapshot(current=>current?{...current,checkin:0}:null),
     Math.min(readiness.checkinUntil-Date.now(),2_147_483_647));
   }
  }).catch(()=>{if(!signal.aborted)setFailed(true);});
  return ()=>{controller.abort();clearTimeout(timer);};
 },[event.id,launched,checkinEligible,attempt]);

 if(failed)return <div><p role="alert">{t('Не удалось проверить задачи турнира.','Could not check tournament tasks.')}</p>
  <button type="button" className={button} onClick={()=>{setFailed(false);setSnapshot(null);retry(n=>n+1);}}>{t('Повторить','Retry')}</button></div>;
 if(!snapshot)return <p role="status">{t('Проверяем задачи турнира…','Checking tournament tasks…')}</p>;
 const tasks:{id:Task;count:number;label:string;action:string}[]=[
  {id:'disputes',count:snapshot.disputes,label:t('Открытые споры','Open disputes'),action:t('Перейти к спорам','Go to disputes')},
  {id:'entries',count:pending,label:t('Заявки на проверке','Entries to review'),action:t('Перейти к заявкам','Go to entries')},
  {id:'checkin',count:snapshot.checkin,label:t('Ждут check-in','Players yet to check in'),action:t('Открыть готовность турнира','Open tournament readiness')},
 ];
 const active=tasks.filter(task=>task.count>0);
 if(!active.length)return <p role="status">{t('Нет задач.','No tasks.')}</p>;
 return <div className="space-y-2">
  <ul>{active.map(task=><li key={task.id}>{task.label} · {task.count}</li>)}</ul>
  <button type="button" className={button} onClick={()=>onOpen(active[0].id)}>{active[0].action}</button>
 </div>;
}
