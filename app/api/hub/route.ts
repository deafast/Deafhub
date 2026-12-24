import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isRetiredDotaTest, retiredDotaTestTitle, retiredSoloMidTitle } from '@/lib/retired-dota-test';
import { retiredTestStats } from '@/lib/retired-dota-test-stats';
import { createClient } from '@/lib/supabase/server';
import {declaredBodyTooLarge,readBoundedJson} from '@/lib/request-body';
import type { State } from '@/lib/tournament/engine';
import type { HubData } from '@/lib/hub-types';
import { scheduledMatchReminders } from '@/lib/tournament/site-match-notices';
import { readOrganizerAccess } from '@/lib/organizer-access';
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
 const management=request.nextUrl.searchParams.get('view')==='organizer';
 const access=await readOrganizerAccess(client);
 if(!access)return NextResponse.json({error:'Organizer access unavailable'},{status:503,headers});
 if(management&&(!access.games.length||access.kind==='none'))return NextResponse.json({error:'Organizer required'},{status:403,headers});
 let managedIds:string[]|null=null;
 if(management){
  let allowed=client.from('hub_tournaments').select('id').in('game',access.games).order('starts_at').order('id');
  if(access.kind!=='owner')allowed=allowed.eq('organizer_id',user.id);
  if(selected)allowed=allowed.eq('id',selected);
  const {data,error:managementError}=await allowed.limit(501);
  if(managementError||!data)return NextResponse.json({error:'Organizer workspace unavailable'},{status:503,headers});
  if(data.length>500)return NextResponse.json({error:'Organizer workspace limit exceeded'},{status:503,headers});
  managedIds=data.map(row=>row.id);
  if(selected&&!managedIds.length)return NextResponse.json({error:'Tournament unavailable'},{status:404,headers});
 }
 // A history link loads its exact tournament instead of relying on the first 500 events.
 const [selectedEntries,ownCaptainTeams]=selected||managedIds?await Promise.all([
  managedIds?(managedIds.length?client.from('hub_entries').select('*').in('tournament_id',managedIds).limit(5000):Promise.resolve({data:[],error:null})):client.from('hub_entries').select('*').eq('tournament_id',selected!).limit(5000),
  management?{data:[],error:null}:client.from('hub_teams').select('id').eq('captain_id',user.id).limit(500),
 ]):[null,null];
 if(selectedEntries?.error||ownCaptainTeams?.error)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 // Include an unregistered captain's team when opening a direct tournament link.
 const selectedTeams=[...new Set([...(selectedEntries?.data||[]).map(e=>e.team_id).filter((id):id is string=>Boolean(id)),...(ownCaptainTeams?.data||[]).map(team=>team.id)])];
 const teamsQuery=client.from('hub_teams').select('*').order('created_at',{ascending:false});
 const tournamentQuery=client.from('hub_tournaments').select('*').order('starts_at');
 const matchesQuery=client.from('hub_matches').select('*').order('starts_at',{ascending:false});
 const enginesQuery=client.from('hub_engines').select('tournament_id,revision,state');
 const empty={data:[],error:null};
 const results=await Promise.all([
  selected||managedIds?(selectedTeams.length?teamsQuery.in('id',selectedTeams).limit(500):empty):teamsQuery.limit(500),
  readMembers(client,selected||managedIds?selectedTeams:null),
  managedIds?(managedIds.length?tournamentQuery.in('id',managedIds).limit(500):empty):(selected?tournamentQuery.eq('id',selected):tournamentQuery).limit(500),
  selectedEntries||client.from('hub_entries').select('*').limit(5000),
  managedIds?(managedIds.length?matchesQuery.in('tournament_id',managedIds).limit(500):empty):(selected?matchesQuery.eq('tournament_id',selected):matchesQuery).limit(500),
  management?empty:client.from('hub_invites').select('*'),
  client.from('hub_entry_players').select('entry_id').eq('user_id',user.id),
  client.from('steam_accounts').select('steam_id').eq('user_id',user.id).maybeSingle(),
  managedIds?(managedIds.length?enginesQuery.in('tournament_id',managedIds).limit(500):empty):(selected?enginesQuery.eq('tournament_id',selected):enginesQuery).limit(500),
  client.from('hub_all_player_stats').select('matches,wins,draws').eq('user_id',user.id).maybeSingle(),
  client.from('hub_tournaments').select('id,game,title,starts_at').eq('game','dota2').in('title',[retiredDotaTestTitle,retiredSoloMidTitle]),
 ]);
 if(results.some(r=>r.error)) return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
 const [teams,members,tournaments,entries,matches,invites,ownEntries,steam,engines,stats,retired]=results;
 const retiredIds=new Set((retired.data??[]).filter(t=>isRetiredDotaTest(t.game,t.title,t.starts_at)).map(t=>t.id));
 const isVisible=(id:string)=>!retiredIds.has(id);
 const ownEntryIds=(ownEntries.data??[]).map(e=>e.entry_id);
 const playerStats=stats.data??{matches:0,wins:0,draws:0};
 if(retiredIds.size&&playerStats.matches>0){
  const retiredMatches:Pick<HubData['matches'][number],'entry_a'|'entry_b'|'score_a'|'score_b'|'status'>[]=[];
  const ids=[...retiredIds];
  const retiredEngines=await client.from('hub_engines').select('state').in('tournament_id',ids);
  if(retiredEngines.error)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
  for(let offset=0;;){
   const page=await client.from('hub_matches').select('entry_a,entry_b,score_a,score_b,status')
    .in('tournament_id',ids).eq('status','finished').order('id').range(offset,offset+199);
   if(page.error||!page.data)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
   if(!page.data.length)break;
   retiredMatches.push(...page.data);
   offset+=page.data.length;
  }
  const excluded=retiredTestStats(retiredMatches,retiredEngines.data??[],ownEntryIds);
  playerStats.matches=Math.max(0,playerStats.matches-excluded.matches);
  playerStats.wins=Math.max(0,playerStats.wins-excluded.wins);
  playerStats.draws=Math.max(0,playerStats.draws-excluded.draws);
 }
 let teamRows=teams.data||[];
 if(!selected&&!management){
  const visibleIds=new Set(teamRows.map(team=>team.id));
  const missingOwn=[...new Set((members.data||[]).filter(member=>member.user_id===user.id&&!visibleIds.has(member.team_id)).map(member=>member.team_id))];
  if(missingOwn.length){
   const ownTeams=await client.from('hub_teams').select('*').in('id',missingOwn).order('created_at',{ascending:false}).limit(missingOwn.length);
   if(ownTeams.error||!ownTeams.data||ownTeams.data.length!==missingOwn.length)return NextResponse.json({error:'Competition setup is not complete'},{status:503,headers});
   teamRows=[...teamRows,...ownTeams.data];
  }
 }
 const visibleEngines=(engines.data??[]).filter(engine=>isVisible(engine.tournament_id));
 const engineMatches=visibleEngines.flatMap(e=>(e.state as State).matches.filter(m=>m.a&&m.b&&['ready','finished'].includes(m.status)).map(m=>({id:`${e.tournament_id}/${m.id}`,tournament_id:e.tournament_id,entry_a:m.a!,entry_b:m.b!,starts_at:tournaments.data?.find(t=>t.id===e.tournament_id)?.starts_at,score_a:m.result?.kind==='played'?m.result.a:null,score_b:m.result?.kind==='played'?m.result.b:null,status:m.status==='ready'?'scheduled':'finished',engine_match:m.id,scheduled_at:m.scheduledAt??null,result_kind:m.result?.kind||null,penalties:m.result?.kind==='played'?m.result.penalties??null:null})));
 const siteMatchNotices=scheduledMatchReminders(engineMatches,(tournaments.data??[]).filter(t=>isVisible(t.id)),(entries.data??[]).filter(e=>isVisible(e.tournament_id)),teamRows,ownEntryIds,user.id,Date.now());
 return NextResponse.json({siteMatchNotices,engines:visibleEngines,engineIds:visibleEngines.map(e=>e.tournament_id),userId:user.id,teams:teamRows,members:members.data,tournaments:(tournaments.data??[]).filter(t=>isVisible(t.id)),entries:(entries.data??[]).filter(e=>isVisible(e.tournament_id)),matches:[...(matches.data??[]).filter(m=>isVisible(m.tournament_id)),...engineMatches],invites:invites.data,ownEntryIds:ownEntries.data?.map(e=>e.entry_id),organizer:access.games.length>0,siteOwner:access.kind==='owner',organizerGames:access.games,steamId:steam.data?.steam_id||null,stats:playerStats},{headers});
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
 const {data,error:rpcError}=parsed.data.action==='register_fc'
  ?await client.rpc('hub_register_fc',{tid:parsed.data.tournament_id,accepted_rules:parsed.data.rules_version,level:parsed.data.skill_level})
  :await client.rpc('hub_action',{action,p});
 if(rpcError) {
  const allowed=['Captain confirmations require tournament engine','FC individual tournament required','Choose your playing level','Complete player confirmations and organizer review first','Use tournament engine','Finish all matches first','Captain cannot leave the team','Membership not found','Captain required','Sign in required','Save your player nickname first','Invitation not found','Roster locked during tournament participation','Roster full','Captain and matching game required','Registration closed','Read and accept current rules','Roster size does not match tournament','A player is already registered','Organizer access required','Choose a future date','Organizer required','Entry is already in a match','Two approved entries required','Result already confirmed','Cannot close tournament'];
  const message=allowed.find(text=>rpcError.message===text);
  return NextResponse.json({error:message || (rpcError.code==='23505'?'This team, membership or entry already exists':'Could not save. Check fields and permissions.')},{status:400,headers});
 }
 return NextResponse.json({saved:true,data},{headers});
}

