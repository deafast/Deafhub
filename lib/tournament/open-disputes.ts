import type {State} from './engine';
type Report={is_current:boolean;id:string;match_id:string;result:{kind:'played';a:number;b:number;penalties?:{a:number;b:number}};evidence:string;decided_by:string|null;decision_reason:string|null};
type Vote={report_id:string;entry_id:string;accepted:boolean;reason:string};
export type TournamentReportData={rules:{require_confirmation:boolean}|null;referees:{user_id:string}[];reports:Report[];confirmations:Vote[];captainEntries:string[];userId:string};

export type ReportPlayer={user_id:string;entry_id:string;nickname:string};
export function openDisputes(data:TournamentReportData|null,state:State|null,owner:boolean,players:ReportPlayer[]){
 if(!data || !state || (!owner && !data.referees.some(r=>r.user_id===data.userId))) return [];

 // Index once per queue calculation, rather than searching the whole bracket
 // and every confirmation for each report. Keep first-match and report order.
 const matches = new Map<string,{a:string;b:string}>();
 for(const match of state.matches){
  if(match.a && match.b && (match.status==='ready' || match.status==='finished') && !matches.has(match.id)){
   matches.set(match.id,{a:match.a,b:match.b});
  }
 }
 const ownEntries = new Set(players.filter(p=>p.user_id===data.userId).map(p=>p.entry_id));
 const rejectedReports = new Set(data.confirmations.filter(v=>!v.accepted).map(v=>v.report_id));

 return data.reports.filter(report=>{
  if(!report.is_current || report.decided_by || !rejectedReports.has(report.id)) return false;
  const match=matches.get(report.match_id);
  return !!match && !ownEntries.has(match.a) && !ownEntries.has(match.b);
 });
}
