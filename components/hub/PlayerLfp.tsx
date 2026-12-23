'use client';

import SteamParticipationNotice from '@/components/auth/SteamParticipationNotice';
import {isSteamParticipationError} from '@/lib/steam/onboarding-path';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { UserRoundPlus, Users } from 'lucide-react';

type Game='dota2'|'cs2';
type Listing={id:string;game:Game;nickname:string;position:string;note:string;updatedAt:string;mine:boolean};
type Board={listings:Listing[];mine:{id:string;game:Game;position:string;note:string}[];incoming:{id:string;teamId:string;teamName:string;game:Game;createdAt:string}[];outgoing:{id:string;listingId:string;teamId:string;game:Game}[];teams:{id:string;game:Game;name:string;canInvite:boolean}[];nextCursor:string|null};
type Action='publish'|'withdraw'|'invite'|'accept'|'decline';
type Props={game:string;ru:boolean;headingLevel:2|3;onJoined:()=>Promise<void>;onExpired:()=>void};
const field='mt-2 block min-h-11 w-full rounded-xl border border-white/20 bg-background p-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const button='inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-background disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const errors:Record<string,[string,string]>={
 'Sign in required':['Войдите снова, чтобы пользоваться поиском игроков.','Sign in again to use player search.'],
 'Save your player nickname first':['Сначала сохраните игровой ник в профиле.','Save your player nickname in your profile first.'],
 'Already on a team':['Вы уже состоите в команде этой игры.','You already belong to a team in this game.'],
 'Listing unavailable':['Объявление больше недоступно.','This listing is no longer available.'],
 'Captain and matching game required':['Пригласить игрока может только капитан команды в той же игре.','Only a team captain in the same game can invite this player.'],
 'Roster locked during tournament participation':['Состав заблокирован на время турнира.','The roster is locked during tournament participation.'],
 'Roster full':['В команде больше нет мест.','The team has no open places.'],
 'Invitation already pending':['У игрока уже есть это приглашение. Дождитесь ответа.','The player already has this invitation. Wait for their reply.'],
 'Invitation limit reached':['Достигнут лимит приглашений. Попробуйте позже.','Invitation limit reached. Please try later.'],
 'Invitation unavailable':['Приглашение больше недоступно.','This invitation is no longer available.'],
 'Check all fields':['Проверьте поля объявления.','Check the listing fields.'],
 'Refresh failed':['Данные пока не обновились. Нажмите «Повторить».','The list could not refresh. Select Retry.'],
 'Save unconfirmed':['Не удалось подтвердить сохранение. Нажмите «Повторить», чтобы обновить список и проверить результат.','Saving could not be confirmed. Select Retry to refresh the list and check the result.'],
};
const notices:Record<Action,[string,string]>={publish:['Объявление опубликовано.','Listing published.'],withdraw:['Объявление снято.','Listing withdrawn.'],invite:['Приглашение отправлено игроку.','Invitation sent to the player.'],accept:['Приглашение принято. Вы вступили в команду.','Invitation accepted. You joined the team.'],decline:['Приглашение отклонено.','Invitation declined.']};

export default function PlayerLfp({game,ru,headingLevel,onJoined,onExpired}:Props){
 const Heading=headingLevel===2?'h2':'h3',Subheading=headingLevel===2?'h3':'h4';
 const [board,setBoard]=useState<Board|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState<Action|null>(null);
 const [listingGame,setListingGame]=useState<Game>(game==='cs2'?'cs2':'dota2'),[position,setPosition]=useState(''),[note,setNote]=useState('');
 const active=useRef(false),generation=useRef(0),session=useRef(0),reading=useRef<AbortController|null>(null),posting=useRef<AbortController|null>(null),saving=useRef(false);
 const onJoinedRef=useRef(onJoined);useEffect(()=>{onJoinedRef.current=onJoined;},[onJoined]);
 const onExpiredRef=useRef(onExpired);useEffect(()=>{onExpiredRef.current=onExpired;},[onExpired]);
 const gameParam=game==='dota2'||game==='cs2'?game:'';
 const pending=useRef<'saved'|'unknown'|null>(null);
 const [needsRefresh,setNeedsRefresh]=useState(false);
 const markSync=useCallback((value:typeof pending.current)=>{
  pending.current=value;
  setNeedsRefresh(value!==null);
 },[]);
 const expire=useCallback(()=>{
  session.current++;
  markSync(null);
  setBoard(null);
  setNotice(null);
  setError('Sign in required');
  onExpiredRef.current();
 },[markSync]);
 const cancelRead=useCallback(()=>{
  generation.current++;
  reading.current?.abort();
  reading.current=null;
 },[]);
 const load=useCallback(async(cursor:string|null=null)=>{
  cancelRead();
  const controller=new AbortController();reading.current=controller;const currentGeneration=generation.current;
  const current=()=>active.current&&!controller.signal.aborted&&generation.current===currentGeneration;
  setLoading(true);setError('');
  try{
   const params=new URLSearchParams();if(gameParam)params.set('game',gameParam);if(cursor)params.set('cursor',cursor);
   const response=await fetch('/api/lfp'+(params.size?'?'+params.toString():''),{cache:'no-store',signal:controller.signal});
   if(!current())return;
   if(response.status===401){expire();return;}
   if(!response.ok)throw Error('Unavailable');
   const value:Board=await response.json();if(!current())return;
   setBoard(previous=>cursor&&previous?{...value,listings:[...previous.listings,...value.listings.filter(item=>!previous.listings.some(old=>old.id===item.id))]}:value);
   if(!cursor)markSync(null);
  }catch{
   if(current())setError(pending.current==='saved'?'Refresh failed':pending.current==='unknown'?'Save unconfirmed':'Unavailable');
  }finally{
   if(current()){
    reading.current=null;
    setLoading(false);
   }
  }
 },[gameParam,cancelRead,expire,markSync]);
 const loadRef=useRef(load);useEffect(()=>{loadRef.current=load;},[load]);
 useEffect(()=>{active.current=true;return()=>{active.current=false;cancelRead();posting.current?.abort();};},[cancelRead]);
 useEffect(()=>{let current=true;void Promise.resolve().then(()=>{if(current){setBoard(null);setNotice(null);void load();}});return()=>{current=false;cancelRead();};},[load,cancelRead]);

 function retry(){
  if(!reading.current&&!saving.current)void load();
 }

 async function mutate(action:Action,payload:Record<string,string>){
  if(!active.current||saving.current||pending.current)return;
  saving.current=true;
  setBusy(true);setError('');setNotice(null);
  const currentSession=session.current,controller=new AbortController();
  posting.current=controller;
  const current=()=>active.current&&!controller.signal.aborted&&session.current===currentSession;
  try{
   const response=await fetch('/api/lfp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload}),signal:controller.signal});
   if(!current())return;
   if(response.status===401){cancelRead();setLoading(false);expire();return;}
   const result=await response.json();
   if(!current())return;
   if(response.status>=400&&response.status<500&&response.status!==408){
    setError(typeof result?.error==='string'?result.error:'Unavailable');
    return;
   }
   if(!response.ok||result?.saved!==true)throw Error('Save unconfirmed');

   markSync('saved');
   setNotice(action);
   await loadRef.current();
   if(current()&&action==='accept')void onJoinedRef.current().catch(()=>{});
  }catch{
   if(current()){
    cancelRead();
    setLoading(false);
    markSync('unknown');
    setError('Save unconfirmed');
   }
  }finally{
   saving.current=false;
   if(active.current)setBusy(false);
  }
 }
 const mutationsDisabled=busy||needsRefresh;
 function publish(event:FormEvent<HTMLFormElement>){event.preventDefault();void mutate('publish',{game:listingGame,position,note});}
 const text=(r:string,e:string)=>ru?r:e;
 const errorText=errors[error]?.[ru?0:1]||text('Не удалось обновить поиск игроков. Нажмите «Повторить», чтобы загрузить список.','Could not update player search. Select Retry to reload the list.');
 const visible=game==='fc'?[]:board?.listings||[];
 return <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
  <div className="flex items-center gap-3"><Users size={20} aria-hidden="true" className="text-primary"/><Heading className="text-lg font-black uppercase italic">{text('Свободные игроки','Free agents')}</Heading></div>
  <p className="mt-3 text-sm leading-6 text-slate-400">{text('Здесь игроки ищут команду. Капитан может пригласить игрока прямо из объявления.','Players post here to find a team. Captains can invite them from their listings.')}</p>
  {isSteamParticipationError(error)?<SteamParticipationNotice error={error} ru={ru}/>:error?<div role="alert" className="mt-4 text-sm text-red-300">{errorText}{error==='Sign in required'?<Link href="/sign-in" className="ml-2 text-primary underline">{text('Войти','Sign in')}</Link>:error==='Save your player nickname first'?<Link href="/profile/settings" className="ml-2 text-primary underline">{text('Открыть профиль','Open profile')}</Link>:null}</div>:null}
  {notice?<p role="status" className="mt-4 text-sm text-primary">{notices[notice][ru?0:1]}</p>:null}
  {loading?<p role="status" className="mt-4 text-sm text-slate-400">{text('Загрузка…','Loading…')}</p>:null}
  {!loading&&error&&error!=='Sign in required'?<button type="button" className="mt-3 min-h-11 text-sm text-primary underline" disabled={busy} onClick={retry}>{text('Повторить','Retry')}</button>:null}
  {board?.incoming.length?<div className="mt-5 space-y-3"><Subheading className="font-bold">{text('Вас пригласили в команду','Teams that invited you')}</Subheading>{board.incoming.map(invite=><article key={invite.id} className="rounded-xl border border-primary/25 p-3"><p className="break-words font-bold">{invite.teamName}</p><p className="mt-1 text-xs uppercase text-slate-400">{invite.game==='dota2'?'Dota 2':'CS2'}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={mutationsDisabled} className={button} onClick={()=>void mutate('accept',{invitation_id:invite.id})}>{text('Принять','Accept')}</button><button type="button" disabled={mutationsDisabled} className="min-h-11 px-3 text-sm text-slate-300 underline disabled:opacity-40" onClick={()=>void mutate('decline',{invitation_id:invite.id})}>{text('Отклонить','Decline')}</button></div></article>)}</div>:null}
  {board&&!loading&&game==='fc'?<p className="mt-5 text-sm text-slate-400">{text('Для FC доступны индивидуальные турниры.','FC tournaments are individual.')}</p>:null}
  {board&&!loading&&game!=='fc'&&!visible.length?<p role="status" className="mt-5 text-sm text-slate-400">{text('Объявлений о поиске команды пока нет.','No team search listings yet.')}</p>:null}
  {visible.length?<div className="mt-5 space-y-3">{visible.map(player=>{
   const team=board?.teams.find(item=>item.game===player.game&&item.canInvite)||board?.teams.find(item=>item.game===player.game);
   const pending=team&&board?.outgoing.some(item=>item.listingId===player.id&&item.teamId===team.id);
   return <article key={player.id} className="rounded-xl border border-white/10 p-3"><div className="flex items-start gap-3"><span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 font-bold">{Array.from(player.nickname.trim())[0]?.toLocaleUpperCase()}</span><div className="min-w-0 flex-1"><p className="break-words font-bold">{player.nickname}</p><p className="mt-1 break-words text-xs text-primary">{player.game==='dota2'?'Dota 2':'CS2'} · {player.position}</p>{player.note?<p className="mt-2 break-words text-sm text-slate-400">{player.note}</p>:null}</div>{player.mine?<span className="text-xs text-slate-400">{text('Вы','You')}</span>:team?<button type="button" disabled={mutationsDisabled||Boolean(pending)||!team.canInvite} aria-label={pending?text('Приглашение ожидает ответа','Invitation pending'):text(`Пригласить ${player.nickname}`,`Invite ${player.nickname}`)} title={pending?text('Ожидает ответа','Pending'):!team.canInvite?text('Состав закрыт или заполнен','Roster is locked or full'):text(`Пригласить в ${team.name}`,`Invite to ${team.name}`)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 text-primary disabled:opacity-40" onClick={()=>void mutate('invite',{listing_id:player.id,team_id:team.id})}><UserRoundPlus size={18} aria-hidden="true"/></button>:null}</div></article>;
  })}</div>:null}
  {board?.nextCursor&&game!=='fc'?<button type="button" disabled={loading||mutationsDisabled} className="mt-4 min-h-11 text-sm text-primary underline disabled:opacity-40" onClick={()=>{if(!reading.current&&!saving.current&&!pending.current)void load(board.nextCursor);}}>{text('Показать ещё','Show more')}</button>:null}
  {board?.mine.length?<div className="mt-5 space-y-2"><Subheading className="font-bold">{text('Мои объявления','My listings')}</Subheading>{board.mine.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{item.game==='dota2'?'Dota 2':'CS2'} · {item.position}</span><button type="button" disabled={mutationsDisabled} className="min-h-11 text-slate-300 underline disabled:opacity-40" onClick={()=>void mutate('withdraw',{listing_id:item.id})}>{text('Снять','Withdraw')}</button></div>)}</div>:null}
  {board?<details className="mt-5 rounded-xl border border-dashed border-white/25 p-3"><summary className="min-h-11 cursor-pointer py-3 text-center text-sm font-bold text-primary">{text('Опубликовать объявление','Post a listing')}</summary><form onSubmit={publish} className="mt-3 space-y-3 border-t border-white/10 pt-4"><label className="block text-sm">{text('Игра','Game')}<select className={field} value={listingGame} onChange={e=>setListingGame(e.target.value as Game)}><option value="dota2">Dota 2</option><option value="cs2">CS2</option></select></label><label className="block text-sm">{text('Позиция или роль','Position or role')}<input className={field} value={position} onChange={e=>setPosition(e.target.value)} required maxLength={40}/></label><label className="block text-sm">{text('Коротко о себе','Short note')}<textarea className={field} value={note} onChange={e=>setNote(e.target.value)} maxLength={180}/></label><p className="text-xs leading-5 text-slate-400">{text('Другие игроки увидят ваш ник, роль и текст объявления после входа. Контакты из профиля останутся скрыты.','Other signed-in players can see your nickname, role and note. Your profile contacts stay private.')}</p><button className={button} disabled={mutationsDisabled}>{text('Опубликовать','Publish')}</button></form></details>:null}
 </section>;
}
