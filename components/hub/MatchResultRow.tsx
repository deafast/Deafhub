'use client';
import {Dialog,DialogTrigger,DialogContent,DialogTitle,DialogDescription,DialogClose} from '@/components/ui/dialog';
import DotaImportedMatch from './DotaImportedMatch';
type FootballScore={a:number;b:number;penalties?:{a:number;b:number}|null};

type Props={footballScore?:FootballScore;game:string;tournament:string;playerA:string;playerB:string;score:string;date:string;label:string;outcome?:string;ru:boolean;dotaMatch?:{tournament:string;match:string}};
export default function MatchResultRow({footballScore,game,tournament,playerA,playerB,score,date,label,outcome='neutral',ru,dotaMatch}:Props){
 const text=(r:string,e:string)=>ru?r:e;
 const gameName=game==='dota2'?'Dota 2':game==='fc'?'EA Sports FC':game==='cs2'?'CS2':text('Игра','Game');
 const shootout=footballScore&&footballScore.a===footballScore.b?footballScore.penalties:null;
 const scoreForWinner=shootout??footballScore;
 const winner=scoreForWinner&&scoreForWinner.a!==scoreForWinner.b?(scoreForWinner.a>scoreForWinner.b?playerA:playerB):null;
 return <article><Dialog><DialogTrigger asChild><button type="button" data-match-row="" data-outcome={outcome} aria-label={text('Итоги матча: ','Match results: ')+playerA+' — '+playerB+', '+score}>
  <span data-match-logo="" data-game={game} role="img" aria-label={gameName}/><span data-match-outcome="">{label}</span><span data-match-identity=""><span data-match-title="">{playerA} — {playerB}</span><span data-match-subtitle="">{tournament}</span></span><strong data-match-score="">{score}</strong><span data-match-date="" title={date}>{date}</span>
 </button></DialogTrigger><DialogContent className="!w-[calc(100%-2rem)] !max-w-3xl max-h-[85dvh] overflow-y-auto border-[#294451] bg-[#0c1720] text-foreground" showCloseButton={false}>
  <header className="flex items-start justify-between gap-4"><div><DialogTitle>{text('Итоги матча','Match results')}</DialogTitle><DialogDescription className="mt-2 text-[#9bb6c3]">{gameName} · {tournament}</DialogDescription></div><DialogClose asChild><button type="button" className="min-h-11 min-w-11 rounded-lg border border-white/15 px-3 text-lg" aria-label={text('Закрыть итоги матча','Close match results')}>×</button></DialogClose></header>
  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 py-5 text-center"><strong className="break-words text-base sm:text-xl">{playerA}</strong>{footballScore?<div className="text-center">
   <p className="text-sm">{text('Голы','Goals')}</p>
   <strong className="text-3xl text-primary">{footballScore.a} : {footballScore.b}</strong>
   {shootout&&<p className="mt-2 text-sm">{text('Пенальти','Penalties')} · {shootout.a} : {shootout.b}</p>}
  </div>:dotaMatch?<div className="text-center"><p className="text-sm">{text('Счёт серии','Series score')}</p><strong className="whitespace-nowrap text-3xl text-primary sm:text-4xl">{score}</strong></div>:<strong className="whitespace-nowrap text-3xl text-primary sm:text-4xl">{score}</strong>}<strong className="break-words text-base sm:text-xl">{playerB}</strong></div>
  {winner&&<p className="break-words text-sm">{text('Победитель','Winner')} · {winner}</p>}
  <p className="text-sm text-[#9bb6c3]">{date}</p><p className="text-sm text-[#9bb6c3]">{text('Результат подтверждён на DeafHub.','Result confirmed on DeafHub.')}</p>
  {dotaMatch?<DotaImportedMatch {...dotaMatch} ru={ru} teamA={playerA} teamB={playerB}/>:null}
  {!dotaMatch&&game!=='fc'?<div className="border-t border-white/10 pt-4 text-sm leading-6 text-[#9bb6c3]">{text('Для этого матча доступен только подтверждённый счёт. Игровой статистики нет.','Only the confirmed score is available for this match. There are no in-game stats.')}</div>:null}
 </DialogContent></Dialog></article>;
}
