import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { previewParticipationBlock } from '@/lib/steam/onboarding.server';
import {declaredBodyTooLarge,readBoundedJson} from '@/lib/request-body';
import type { State } from '@/lib/tournament/engine';
import type { HubData } from '@/lib/hub-types';
import { scheduledMatchReminders } from '@/lib/tournament/site-match-notices';
const uuid=z.string().uuid();
const game=z.enum(['dota2','cs2','fc']);
const date=z.string().datetime({offset:true});
const actionSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('create_team'),name:z.string().trim().min(2).max(40),game}),
 z.object({action:z.literal('join_team'),code:uuid}),
 z.object({action:z.literal('register_fc'),tournament_id:uuid,rules_version:uuid,skill_level:z.enum(['strong','intermediate','amateur']),accepted:z.literal(true)}),
 z.object({action:z.literal('register'),team_id:uuid,tournament_id:uuid,rules_version:uuid,accepted:z.literal(true)}),
 z.object({action:z.literal('create_tournament'),title:z.string().trim().min(3).max(100),game,starts_at:date,rules:z.string().min(20).max(12000),roster_size:z.number().int().min(1).max(10)}),
 z.object({action:z.literal('review_entry'),entry_id:uuid,status:z.enum(['approved','rejected'])}),
 z.object({action:z.literal('create_match'),tournament_id:uuid,entry_a:uuid,entry_b:uuid,starts_at:date}),
 z.object({action:z.literal('finish_match'),match_id:uuid,score_a:z.number().int().min(0).max(1000),score_b:z.number().int().min(0).max(1000)}),
 z.object({action:z.literal('finish_tournament'),tournament_id:uuid}),
 z.object({action:z.literal('leave_team'),team_id:uuid}),
 z.object({action:z.literal('rotate_invite'),team_id:uuid}),
 z.object({action:z.literal('close_tournament'),tournament_id:uuid}),
]).refine(value=>value.action!=='create_tournament'||value.game!=='fc'||value.roster_size===1,{message:'FC requires an individual 1v1 roster'});
const headers={'Cache-Control':'private, no-store'};
type Client=NonNullable<Awaited<ReturnType<typeof createClient>>>;
// Use the same authenticated client/RLS for every page; keep the existing 5000-row bound.
async function readMembers(client:Client,teamIds:string[]|null){
 const data:HubData['members']=[],seen=new Set<string>();let offset=0;
 if(teamIds&&!teamIds.length)return {data,error:false};
 for(;;){
  let query=client.from('hub_members').select('*').order('team_id').order('user_id').range(offset,Math.min(offset+199,5000));
  if(teamIds)query=query.in('team_id',teamIds);
  const page=await query;
  if(page.error||!page.data)return {data:null,error:true};
  if(!page.data.length)return {data,error:false};
  for(const member of page.data){
   const key=member.team_id+'/'+member.user_id;
   if(seen.has(key)||data.length>=5000)return {data:null,error:true};
   seen.add(key);data.push(member);
  }
  offset+=page.data.length;
 }
}
export async function GET(request:NextRequest) {
 const client=await createClient();
 if(!client) return NextResponse.json({error:'Unavailable'},{status:503,headers});
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user) return NextResponse.json({error:'Sign in required'},{status:401,headers});
 const selected=request?.nextUrl.searchParams.get('tournament')||null;
 if(selected&&!uuid.safeParse(selected).success)return NextResponse.json({error:'Invalid tournament'},{status:400,headers});
 const organizerView=request?.nextUrl.searchParams.get('view')==='organizer';
 const access=organizerView?await client.rpc('hub_organizer_access'):null;
 if(access?.error)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 const organizerGames=game.array().safeParse(access?.data?.games);
 const assignedGames=organizerGames.success?organizerGames.data:[];
 const siteOwner=access?.data?.siteOwner===true;
 if(organizerView&&!siteOwner&&!assignedGames.length)return NextResponse.json({error:'Organizer required'},{status:403,headers});

 const tournamentQuery=client.from('hub_tournaments').select('*').order('starts_at');
 const scopedQuery=organizerView&&!siteOwner?tournamentQuery.eq('organizer_id',user.id).in('game',assignedGames):tournamentQuery;
 const scopedTournaments=organizerView?await (selected?scopedQuery.eq('id',selected):scopedQuery).limit(500):null;
 if(scopedTournaments?.error)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 if(organizerView&&selected&&!scopedTournaments?.data?.length)return NextResponse.json({error:'Organizer required'},{status:403,headers});
 const scopedIds=scopedTournaments?.data?.map(t=>t.id)??[];
 const restrictTeams=Boolean(selected)||organizerView;
 // A history link loads its exact tournament instead of relying on the first 500 events.
 const [selectedEntries,ownCaptainTeams]=restrictTeams?await Promise.all([
  selected?client.from('hub_entries').select('*').eq('tournament_id',selected).limit(5000)
   :scopedIds.length?client.from('hub_entries').select('*').in('tournament_id',scopedIds).limit(5000)
   :Promise.resolve({data:[],error:null}),
  client.from('hub_teams').select('id').eq('captain_id',user.id).limit(500),
 ]):[null,null];
 if(selectedEntries?.error||ownCaptainTeams?.error)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 // Include an unregistered captain's team when opening a direct tournament link.
 const selectedTeams=[...new Set([...(selectedEntries?.data||[]).map(e=>e.team_id).filter((id):id is string=>Boolean(id)),...(ownCaptainTeams?.data||[]).map(team=>team.id)])];
 const teamsQuery=client.from('hub_teams').select('*').order('created_at',{ascending:false});
 const matchesQuery=client.from('hub_matches').select('*').order('starts_at',{ascending:false});
 const enginesQuery=client.from('hub_engines').select('tournament_id,revision,state');
 const results=await Promise.all([
  restrictTeams?(selectedTeams.length?teamsQuery.in('id',selectedTeams).limit(500):Promise.resolve({data:[],error:null})):teamsQuery.limit(500),
  readMembers(client,restrictTeams?selectedTeams:null),
  scopedTournaments||(selected?tournamentQuery.eq('id',selected):tournamentQuery).limit(500),
  selectedEntries||client.from('hub_entries').select('*').limit(5000),
  organizerView?(scopedIds.length?matchesQuery.in('tournament_id',scopedIds).limit(500):Promise.resolve({data:[],error:null})):(selected?matchesQuery.eq('tournament_id',selected):matchesQuery).limit(500),
  client.from('hub_invites').select('*'),
  client.from('hub_entry_players').select('entry_id').eq('user_id',user.id),
  access||client.rpc('hub_organizer_access'),
  client.from('steam_accounts').select('steam_id').eq('user_id',user.id).maybeSingle(),
  organizerView?(scopedIds.length?enginesQuery.in('tournament_id',scopedIds).limit(500):Promise.resolve({data:[],error:null})):(selected?enginesQuery.eq('tournament_id',selected):enginesQuery).limit(500),
  client.from('hub_all_player_stats').select('matches,wins,draws').eq('user_id',user.id).maybeSingle(),
 ]);
 if(results.some(r=>r.error)) return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 const [teams,members,tournaments,entries,matches,invites,ownEntries,organizer,steam,engines,stats]=results;
 let teamRows=teams.data||[];
 if(!restrictTeams){
  const visibleIds=new Set(teamRows.map(team=>team.id));
  const missingOwn=[...new Set((members.data||[]).filter(member=>member.user_id===user.id&&!visibleIds.has(member.team_id)).map(member=>member.team_id))];
  if(missingOwn.length){
   const ownTeams=await client.from('hub_teams').select('*').in('id',missingOwn).order('created_at',{ascending:false}).limit(missingOwn.length);
   if(ownTeams.error||!ownTeams.data||ownTeams.data.length!==missingOwn.length)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
   teamRows=[...teamRows,...ownTeams.data];
  }
 }
 const engineMatches=(engines.data||[]).flatMap(e=>(e.state as State).matches.filter(m=>m.a&&m.b&&['ready','finished'].includes(m.status)).map(m=>({id:`${e.tournament_id}/${m.id}`,tournament_id:e.tournament_id,entry_a:m.a!,entry_b:m.b!,starts_at:tournaments.data?.find(t=>t.id===e.tournament_id)?.starts_at,score_a:m.result?.kind==='played'?m.result.a:null,score_b:m.result?.kind==='played'?m.result.b:null,status:m.status==='ready'?'scheduled':'finished',engine_match:m.id,scheduled_at:m.scheduledAt??null,result_kind:m.result?.kind||null,penalties:m.result?.kind==='played'?m.result.penalties??null:null})));
 const ownEntryIds=(ownEntries.data??[]).map(entry=>entry.entry_id);
 const siteMatchNotices=organizerView?[]:scheduledMatchReminders(
  engineMatches,tournaments.data??[],entries.data??[],teamRows,ownEntryIds,user.id,Date.now(),
 );
 return NextResponse.json({siteMatchNotices,engines:engines.data||[],engineIds:engines.data?.map(e=>e.tournament_id)||[],userId:user.id,teams:teamRows,members:members.data,tournaments:tournaments.data,entries:entries.data,matches:[...(matches.data||[]),...engineMatches],invites:invites.data,ownEntryIds,organizer:Boolean(organizer.data?.siteOwner||organizer.data?.games?.length),siteOwner:organizer.data?.siteOwner===true,organizerGames:organizer.data?.games??[],steamId:steam.data?.steam_id||null,stats:stats.data||{matches:0,wins:0,draws:0}},{headers});
}
export async function POST(request:NextRequest) {
 if(request.headers.get('origin')!==request.nextUrl.origin) return NextResponse.json({error:'Forbidden'},{status:403,headers});
 if(declaredBodyTooLarge(request,100000))return NextResponse.json({error:'Request too large'},{status:413,headers});
 const client=await createClient();
 if(!client) return NextResponse.json({error:'Unavailable'},{status:503,headers});
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user) return NextResponse.json({error:'Sign in required'},{status:401,headers});
 const body=await readBoundedJson(request,100000);if(body.tooLarge)return NextResponse.json({error:'Request too large'},{status:413,headers});
 const parsed=actionSchema.safeParse(body.value);
 if(!parsed.success) return NextResponse.json({error:'Check all fields'},{status:400,headers});
 const {action,...p}=parsed.data;
 if (action==='create_team'||action==='join_team'||action==='register'||action==='register_fc') {
  const block=await previewParticipationBlock(client,user);
  if(block)return NextResponse.json({error:block.error},{status:block.status,headers});
 }
 const {data,error:rpcError}=parsed.data.action==='register_fc'
  ?await client.rpc('hub_register_fc',{tid:parsed.data.tournament_id,accepted_rules:parsed.data.rules_version,level:parsed.data.skill_level})
  :await client.rpc('hub_action',{action,p});
 if(rpcError) {
  if(rpcError.code==='42501'&&rpcError.message==='Steam contact email required')
   return NextResponse.json({error:rpcError.message},{status:403,headers});
  const allowed=['Captain confirmations require tournament engine','FC individual tournament required','Choose your playing level','Complete player confirmations and organizer review first','Use tournament engine','Finish all matches first','Captain cannot leave the team','Membership not found','Captain required','Sign in required','Save your player nickname first','Invitation not found','Roster locked during tournament participation','Roster full','Captain and matching game required','Registration closed','Read and accept current rules','Roster size does not match tournament','A player is already registered','Organizer access required','Choose a future date','Organizer required','Entry is already in a match','Two approved entries required','Result already confirmed','Cannot close tournament'];
  const message=allowed.find(text=>rpcError.message===text);
  return NextResponse.json({error:message || (rpcError.code==='23505'?'This team, membership or entry already exists':'Could not save. Check fields and permissions.')},{status:400,headers});
 }
 return NextResponse.json({saved:true,data},{headers});
}

