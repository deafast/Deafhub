import type {State} from './engine';
type Report={is_current:boolean;id:string;match_id:string;result:{kind:'played';a:number;b:number;penalties?:{a:number;b:number}};evidence:string;decided_by:string|null;decision_reason:string|null};
type Vote={report_id:string;entry_id:string;accepted:boolean;reason:string};
export type TournamentReportData={rules:{require_confirmation:boolean}|null;referees:{user_id:string}[];reports:Report[];confirmations:Vote[];captainEntries:string[];userId:string};

export type ReportPlayer={user_id:string;entry_id:string;nickname:string};
export function openDisputes(data:TournamentReportData|null,state:State|null,owner:boolean,players:ReportPlayer[]){
 return data&&state&&(owner||data.referees.some(r=>r.user_id===data.userId))
  ?data.reports.filter(report=>{
   const match=state.matches.find(m=>m.id===report.match_id&&m.a&&m.b&&['ready','finished'].includes(m.status));
   return match&&report.is_current&&!report.decided_by
    &&!players.some(p=>p.user_id===data.userId&&[match.a,match.b].includes(p.entry_id))
    &&data.confirmations.some(v=>v.report_id===report.id&&!v.accepted);
  }):[];
}
