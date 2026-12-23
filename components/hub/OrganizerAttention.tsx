'use client';

import {useEffect,useRef,useState} from 'react';
import {openDisputes,type ReportPlayer,type TournamentReportData} from '@/lib/tournament/open-disputes';
import type {State} from '@/lib/tournament/engine';
import type {HubTournament} from '@/lib/hub-types';

type Task='disputes'|'entries'|'checkin';
type Snapshot={disputes:number;checkin:number};
type Checkin={
 window:{enabled:boolean;opens_at:string;closes_at:string}|null;
 roster:{admission:string;checkin_enabled:boolean;checked_in:boolean}[];
};

async function read<T>(path:string,id:string,signal:AbortSignal):Promise<T>{
 const response=await fetch('/api/'+path+'?id='+encodeURIComponent(id),{cache:'no-store',signal});
 if(response.status===401)throw new Error('Sign in required');
 if(!response.ok)throw Error();
 return response.json();
}

export default function OrganizerAttention({event,ru,launched,pending,onOpen}:{
 event:HubTournament;ru:boolean;launched:boolean;pending:number;onOpen:(task:Task)=>void;
}){
 const reload=useRef<()=>void>(()=>{});
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [failure,setFailure]=useState<'unavailable'|'signed-out'|null>(null);
 const t=(r:string,e:string)=>ru?r:e;
 const checkinEligible=!launched&&event.status!=='finished';
 const button='inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3 text-primary focus-visible:outline-2 focus-visible:outline-primary';

 useEffect(()=>{
  let active=true;
  let request:AbortController|null=null;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const visible=()=>typeof document==='undefined'||document.visibilityState==='visible';

  function atBoundary(boundary:number){
   const remaining=boundary-Date.now();
   if(remaining<=0){refresh();return;}
   timer=setTimeout(()=>atBoundary(boundary),Math.min(remaining,2_147_483_647));
  }

  function refresh(){
   if(!active||request||!visible())return;
   clearTimeout(timer);
   const controller=new AbortController();
   request=controller;
   const {signal}=controller;
   setFailure(null);
   setSnapshot(null);
   const disputes=launched?Promise.all([
    read<TournamentReportData>('tournament-results',event.id,signal),
    read<{state:State|null}>('tournament-engine',event.id,signal),
    read<{players:ReportPlayer[]}>('tournament-operations',event.id,signal),
   ]).then(([reports,engine,operations])=>{
    if(!engine.state||!Array.isArray(operations.players))throw Error();
    return openDisputes(reports,engine.state,true,operations.players).length;
   }):Promise.resolve(0);
   const checkin=checkinEligible?read<Checkin>('tournament-checkin',event.id,signal):Promise.resolve(null);
   void Promise.all([disputes,checkin]).then(([count,readiness])=>{
    if(signal.aborted)return;
    const window=readiness?.window;
    let checkin=0;
    let nextBoundary:number|null=null;
    if(readiness&&!Array.isArray(readiness.roster))throw Error();
    if(window?.enabled&&readiness){
     const now=Date.now(),opens=Date.parse(window.opens_at),closes=Date.parse(window.closes_at);
     if(!Number.isFinite(opens)||!Number.isFinite(closes)||opens>=closes)throw Error();
     if(now<opens)nextBoundary=opens;
     else if(now<closes){
      checkin=readiness.roster.filter(p=>p.admission==='approved'&&p.checkin_enabled===true&&p.checked_in===false).length;
      nextBoundary=closes;
     }
    }
    request=null;
    setSnapshot({disputes:count,checkin});
    if(nextBoundary!==null)atBoundary(nextBoundary);
   }).catch((error:unknown)=>{
    if(signal.aborted)return;
    controller.abort();
    request=null;
    setFailure(error instanceof Error&&error.message==='Sign in required'?'signed-out':'unavailable');
   });
  }

  reload.current=refresh;
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',refresh);
  refresh();
  return ()=>{
   active=false;
   request?.abort();
   clearTimeout(timer);
   if(typeof document!=='undefined')document.removeEventListener('visibilitychange',refresh);
  };
 },[event.id,launched,checkinEligible]);

 if(failure)return <div><p role="alert">{failure==='signed-out'
  ?t('Войдите снова, чтобы видеть задачи турнира.','Sign in again to view tournament tasks.')
  :t('Не удалось проверить задачи турнира.','Could not check tournament tasks.')}</p>
  <button type="button" className={button} onClick={()=>reload.current()}>{t('Повторить','Retry')}</button></div>;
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
