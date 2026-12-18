import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {readHistoryCursor,writeHistoryCursor} from '@/lib/match-history-cursor';
import {fcHistoryOutcome} from '@/lib/tournament/fc-history-outcome';
import type {State} from '@/lib/tournament/engine';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const pageSize=20;
export async function GET(request:NextRequest){
 const client=await createClient();if(!client)return NextResponse.json({error:'Unavailable'},{status:503,headers});
 const {data:{user},error}=await client.auth.getUser();if(error||!user)return NextResponse.json({error:'Sign in required'},{status:401,headers});
 let cursor;try{cursor=readHistoryCursor(request.nextUrl.searchParams.get('cursor'));}catch{return NextResponse.json({error:'Invalid cursor'},{status:400,headers});}
 const {data,error:dbError}=await client.rpc('hub_player_match_history',{before_at:cursor?.at??null,before_key:cursor?.key??null,page_size:pageSize});
 if(dbError)return NextResponse.json({error:'Match history unavailable'},{status:503,headers});
 const rows=data||[],page=rows.slice(0,pageSize),last=page.at(-1);
 // Cursor changes position only; the RPC always determines the caller from auth.uid().
 const nextCursor=rows.length>pageSize&&last?writeHistoryCursor({at:last.sort_at,key:last.sort_key}):null;
 const fcTournamentIds=[...new Set<string>(page.filter((row:{game:string;source:string})=>row.game==='fc'&&row.source==='engine').map((row:{tournament_id:string})=>row.tournament_id))];
 const states=new Map<string,State>();
 const ownEntries=new Set<string>();
 if(fcTournamentIds.length){
  const [engines,roster]=await Promise.all([
   client.from('hub_engines').select('tournament_id,state').in('tournament_id',fcTournamentIds),
   client.from('hub_entry_players').select('entry_id,hub_entries!inner(tournament_id)').eq('user_id',user.id).in('hub_entries.tournament_id',fcTournamentIds),
  ]);
  if(!engines.error&&!roster.error){
   for(const engine of engines.data??[])states.set(engine.tournament_id,engine.state as State);
   for(const player of roster.data??[])ownEntries.add(player.entry_id);
  }
 }
 const items=page.map(({sort_at:_,sort_key:__,...item}:{sort_at:string;sort_key:string;[key:string]:unknown})=>{void _;void __;return item.game==='fc'&&item.source==='engine'&&typeof item.match_id==='string'&&typeof item.tournament_id==='string'?{...item,outcome:fcHistoryOutcome(states.get(item.tournament_id),item.match_id,item.tournament_id,ownEntries)}:item;});
 return NextResponse.json({items,nextCursor},{headers});
}
