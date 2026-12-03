import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { readBoundedJson, declaredBodyTooLarge } from '@/lib/request-body';
import { normalizeDotaAccount, parseDotaMatchId, publicDotaMatch, verifyDotaMatch } from '@/lib/tournament/dota-import';
import { approvedDotaRoster, confirmedDotaSeries } from '@/lib/tournament/dota-series';
import { dotaCatalog } from '@/lib/tournament/opendota-catalog.server';
import { fetchOpenDotaMatch } from '@/lib/tournament/opendota.server';
import type { State } from '@/lib/tournament/engine';

const key = z.object({ tournament: z.string().uuid(), match: z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/) });
const id = z.string().regex(/^[0-9]{1,19}$/);
const base = key.extend({ id });
const actions = z.discriminatedUnion('action', [
 base.extend({ action: z.literal('claim'), map: z.number().int().min(1).max(5), replacements: z.array(z.object({
  team: z.enum(['a','b']), outgoing: z.string().regex(/^[0-9]{1,20}$/), incoming: z.string().regex(/^[0-9]{1,20}$/),
  reason: z.string().trim().min(3).max(200),
 })).max(10).default([]) }),
 base.extend({ action: z.literal('retry') }),
 base.extend({ action: z.literal('discard') }),
 base.extend({ action: z.literal('mvp'), player: z.number().int().min(0).max(9) }),
]);
type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Player = { id: string; label: string };
type PublicStats = ReturnType<typeof publicDotaMatch> & { labels: string[] };
type Row = { dota_id:string; map_no:number; entry_a:string; entry_b:string; a:Player[]; b:Player[];
 status:'waiting'|'verified'|'review'|'discarded'; stats:PublicStats|null; reason:string; attempts:number;
 next_attempt:string; starts_after:number; starts_before:number; mvp_index:number|null };
const reply = (data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const cast = <T>(value:unknown)=>value as T;

async function context(db:Admin,tournament:string,match:string,uid?:string) {
 const [t,e]=await Promise.all([
  db.from('hub_tournaments').select('id,game,roster_size,organizer_id').eq('id',tournament).maybeSingle(),
  db.from('hub_engines').select('state').eq('tournament_id',tournament).maybeSingle(),
 ]);
 if(t.error||e.error) throw Error('unavailable');
 const state=cast<State|null>(e.data?.state??null), m=state?.matches.find(x=>x.id===match);
 if(t.data?.game!=='dota2'||t.data.roster_size!==5||!state||!m?.a||!m.b||!['ready','finished'].includes(m.status)) return null;
 const a=m.a,b=m.b;
 let captainEntry:string|undefined,judge=false;
 if(uid) {
  const [rosters,entries,referee,organizer]=await Promise.all([
   db.from('hub_entry_players').select('entry_id,user_id').in('entry_id',[a,b]).eq('user_id',uid),
   db.from('hub_entries').select('id,team_id').eq('tournament_id',tournament).in('id',[a,b]).eq('status','approved'),
   db.from('hub_referees').select('user_id').eq('tournament_id',tournament).eq('user_id',uid).maybeSingle(),
   db.from('hub_organizers').select('user_id').eq('user_id',uid).maybeSingle(),
  ]);
  if([rosters,entries,referee,organizer].some(x=>x.error)) throw Error('unavailable');
  const ownEntries=new Set((rosters.data??[]).map(x=>x.entry_id));
  const teamIds=(entries.data??[]).filter(x=>ownEntries.has(x.id)&&x.team_id).map(x=>x.team_id);
  if(teamIds.length) {
   const teams=await db.from('hub_teams').select('id').in('id',teamIds).eq('captain_id',uid);
   if(teams.error)throw Error('unavailable');
   captainEntry=(entries.data??[]).find(x=>ownEntries.has(x.id)&&teams.data?.some(y=>y.id===x.team_id))?.id;
  }
  judge=!ownEntries.size&&Boolean(referee.data||(organizer.data&&t.data.organizer_id===uid));
 }
 return {m,a,b,bestOf:state.config.bestOf,captain:Boolean(captainEntry),captainEntry,judge};
}

async function cards(db:Admin,tournament:string,match:string,a:string,b:string) {
 const r=await db.from('hub_dota_maps').select('dota_id,map_no,entry_a,entry_b,a,b,status,stats,reason,attempts,next_attempt,starts_after,starts_before,mvp_index')
  .eq('tournament_id',tournament).eq('match_id',match).eq('entry_a',a).eq('entry_b',b).neq('status','discarded').order('map_no');
 if(r.error) throw Error('unavailable');
 return cast<Row[]>(r.data??[]);
}
const tally = (rows:Row[],bestOf:1|3|5)=>confirmedDotaSeries(rows.filter(r=>r.status==='verified'&&r.stats).map(r=>({id:r.dota_id,winner:r.stats!.winner,confirmed:true})),bestOf);
function published(rows:Row[], ctx: NonNullable<Awaited<ReturnType<typeof context>>>) {
 const result=ctx.m.result, series=tally(rows,ctx.bestOf);
 if(ctx.m.status!=='finished'||result?.kind!=='played'||series.status!=='finished'||series.a!==result.a||series.b!==result.b) return [];
 return rows.filter(r=>r.status==='verified'&&r.stats).map(r=>({ number:r.map_no, ...r.stats!, mvp:r.mvp_index }));
}

async function session() {
 const client=await createClient();
 return client ? (await client.auth.getUser()).data.user?.id : undefined;
}

export async function GET(req:NextRequest) {
 if(req.nextUrl.searchParams.get('job')==='retry')return runRetryJob(req);
 const parsed=key.safeParse(Object.fromEntries(req.nextUrl.searchParams)); if(!parsed.success) return reply({error:'invalid'},400);
 const db=createAdminClient(); if(!db) return reply({error:'unavailable'},503);
 const {tournament,match}=parsed.data;
 try {
  const uid=req.nextUrl.searchParams.get('manage')==='1'?await session():undefined;
  const ctx=await context(db,tournament,match,uid);
  if(!ctx)return reply({maps:[]});
  const rows=await cards(db,tournament,match,ctx.a,ctx.b);
  const verified=published(rows,ctx);
  const names=verified.length?await dotaCatalog():null;
  const maps=verified.map(map=>({...map,players:map.players.map(p=>({...p,heroName:p.hero?names?.heroes[p.hero]:undefined,itemNames:p.items.map(i=>i?names?.items[i]??'':null)}))}));
  if(!ctx.captain&&!ctx.judge)return reply({maps});
  return reply({maps,captain:ctx.captain,captainEntry:ctx.captainEntry,judge:ctx.judge,closed:ctx.m.status==='finished',bestOf:ctx.bestOf,
   series:tally(rows,ctx.bestOf),
   claims:rows.map(r=>({id:r.dota_id,number:r.map_no,status:r.status,reason:r.reason,next:r.next_attempt,players:r.stats?.labels??[],mvp:r.mvp_index})),
  });
 } catch {return reply({error:'unavailable'},503);}
}

async function retry(db:Admin,row:Row, ctx:NonNullable<Awaited<ReturnType<typeof context>>>, tournament:string, match:string) {
 if(row.status!=='waiting'||Date.parse(row.next_attempt)>Date.now()) return;
 // Conditional lease prevents a reload or several captains from calling the provider together.
 const lease=new Date(Date.now()+20_000).toISOString();
 const locked=await db.from('hub_dota_maps').update({next_attempt:lease,attempts:row.attempts+1})
  .eq('dota_id',row.dota_id).eq('status','waiting').eq('next_attempt',row.next_attempt).select('dota_id').maybeSingle();
 if(locked.error)throw Error('unavailable'); if(!locked.data)return;
 const provider=await fetchOpenDotaMatch(row.dota_id);
 const verdict=provider.status==='ok'?verifyDotaMatch(provider.data,{
  matchId:row.dota_id,a:row.a.map(x=>x.id),b:row.b.map(x=>x.id),
  earliestStart:row.starts_after,latestStart:row.starts_before,lobbyTypes:[1],
 }):null;
 let status:'waiting'|'review'|'verified'='waiting', stats:PublicStats|null=null, reason:string=verdict&&verdict.status!=='verified'?verdict.reason:provider.status;
 if(verdict?.status==='verified'){
  // A later game must follow the preceding map, not only match the same ten players.
  const current=await cards(db,tournament,match,ctx.a,ctx.b);
  const previous=current.find(x=>x.map_no===row.map_no-1);
  if(row.map_no>1&&(!previous?.stats||verdict.match.startsAt<previous.stats.startsAt+previous.stats.duration)){
   status='review'; reason='map_order';
  } else {
   const labels=new Map([...row.a,...row.b].map(x=>[normalizeDotaAccount(x.id),x.label]));
   stats={...publicDotaMatch(verdict.match),labels:verdict.match.players.map(x=>labels.get(x.accountId)??'')};
   status='verified';reason='';
  }
 } else if(verdict?.status==='review'||row.attempts>=7){status='review';if(row.attempts>=7&&verdict?.status!=='review')reason='source_pending';}
 const delay=provider.status==='ok'?45:(provider.retryAfter??60);
 const saved=await db.from('hub_dota_maps').update({status,stats,reason,next_attempt:new Date(Date.now()+1000*delay).toISOString()})
  .eq('dota_id',row.dota_id).eq('status','waiting').eq('next_attempt',lease);
 if(saved.error)throw Error('unavailable');
}

export async function POST(req:NextRequest) {
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'forbidden'},403);
 if(declaredBodyTooLarge(req,10000))return reply({error:'invalid'},413);
 const body=await readBoundedJson(req,10000); if(body.tooLarge)return reply({error:'invalid'},413);
 const parsed=actions.safeParse(body.value);if(!parsed.success)return reply({error:'invalid'},400);
 const p=parsed.data, did=parseDotaMatchId(p.id);if(!did)return reply({error:'invalid'},400);
 const uid=await session(),db=createAdminClient();if(!uid)return reply({error:'sign_in'},401);if(!db)return reply({error:'unavailable'},503);
 try{
  const ctx=await context(db,p.tournament,p.match,uid);
  if(!ctx||(!ctx.captain&&!ctx.judge))return reply({error:'forbidden'},403);
  let rows=await cards(db,p.tournament,p.match,ctx.a,ctx.b), row=rows.find(x=>x.dota_id===did);
  if(p.action==='mvp'){
   if(!ctx.judge||!row?.stats?.players[p.player])return reply({error:'forbidden'},403);
   const r=await db.from('hub_dota_maps').update({mvp_index:p.player,mvp_actor:uid}).eq('dota_id',did).eq('status','verified');
   return r.error?reply({error:'unavailable'},503):reply({ok:true});
  }
  if(ctx.m.status!=='ready')return reply({error:'closed'},409);
  if(p.action==='discard'){
   if(!ctx.judge||!row||row.status==='verified')return reply({error:'forbidden'},403);
   const r=await db.from('hub_dota_maps').update({status:'discarded',stats:null}).eq('dota_id',did).in('status',['waiting','review']);
   return r.error?reply({error:'unavailable'},503):reply({ok:true});
  }
  if(p.action==='claim'&&(!row||(ctx.judge&&row.status==='review'&&p.replacements.length>0))){
   if(p.replacements.length&&!ctx.judge)return reply({error:'forbidden'},403);
   const previous=rows.filter(x=>x.dota_id!==did);
   if(p.map>ctx.bestOf||p.map!==previous.length+1||previous.some(x=>x.status!=='verified')||tally(previous,ctx.bestOf).status!=='active')return reply({error:'map_order'},409);
   const startsAt=ctx.m.scheduledAt?Date.parse(ctx.m.scheduledAt):NaN;
   if(!Number.isFinite(startsAt))return reply({error:'schedule_first'},409);
   const src=await db.from('hub_entry_players').select('entry_id,user_id,nickname').in('entry_id',[ctx.a,ctx.b]);
   if(src.error||!src.data)return reply({error:'unavailable'},503);
   const steam=await db.from('steam_accounts').select('user_id,steam_id').in('user_id',src.data.map(x=>x.user_id));
   if(steam.error)return reply({error:'unavailable'},503);
   const labels=new Map<string,string>(), start={a:[] as string[],b:[] as string[]};
   for(const player of src.data){
    const value=normalizeDotaAccount(steam.data?.find(x=>x.user_id===player.user_id)?.steam_id);
    if(!value)return reply({error:'missing_steam'},409);
    labels.set(value,String(player.nickname??'').slice(0,80));
    start[player.entry_id===ctx.a?'a':'b'].push(value);
   }
   for(const sub of p.replacements){
    const incoming=normalizeDotaAccount(sub.incoming);
    if(!incoming)return reply({error:'roster_mismatch'},409);
    labels.set(incoming,'');
   }
   const roster=approvedDotaRoster(start,p.replacements);
   if(!roster)return reply({error:'roster_mismatch'},409);
   const make=(values:readonly string[])=>values.map(id=>({id,label:labels.get(id)||''}));
   const snapshot={entry_a:ctx.a,entry_b:ctx.b,actor_id:uid,a:make(roster.a),b:make(roster.b),substitutions:p.replacements,
    starts_after:Math.floor(startsAt/1000)-1800,starts_before:Math.floor(startsAt/1000)+43200};
   const saved=row?await db.from('hub_dota_maps').update({...snapshot,reason:'',status:'waiting',attempts:0,next_attempt:new Date().toISOString()})
    .eq('dota_id',did).eq('status','review').eq('entry_a',ctx.a).eq('entry_b',ctx.b):
    await db.from('hub_dota_maps').insert({dota_id:did,tournament_id:p.tournament,match_id:p.match,map_no:p.map,...snapshot});
   if(saved.error&&saved.error.code!=='23505')return reply({error:'unavailable'},503);
   rows=await cards(db,p.tournament,p.match,ctx.a,ctx.b);row=rows.find(x=>x.dota_id===did);
   if(!row)return reply({error:'already_used'},409);
  }
  if(!row)return reply({error:'not_found'},404);
  if(p.action==='claim'&&p.map!==row.map_no)return reply({error:'already_used'},409);
  await retry(db,row,ctx,p.tournament,p.match);
  return reply({ok:true});
 }catch{return reply({error:'unavailable'},503);}
}


async function runRetryJob(req: NextRequest) {
 const secret=process.env.CRON_SECRET;
 if(!secret)return reply({error:'not_found'},404);
 const a=Buffer.from(req.headers.get('authorization')??''),b=Buffer.from('Bearer '+secret);
 if(a.length!==b.length||!timingSafeEqual(a,b))return reply({error:'forbidden'},403);
 const db=createAdminClient();if(!db)return reply({error:'unavailable'},503);
 const due=await db.from('hub_dota_maps').select('tournament_id,match_id,dota_id')
  .eq('status','waiting').lte('next_attempt',new Date().toISOString()).order('next_attempt').limit(4);
 if(due.error)return reply({error:'unavailable'},503);
 const results=await Promise.allSettled((due.data??[]).map(async job=>{
  const ctx=await context(db,job.tournament_id,job.match_id);
  const rows=ctx?.m.status==='ready'?await cards(db,job.tournament_id,job.match_id,ctx.a,ctx.b):[];
  const row=rows.find(x=>x.dota_id===job.dota_id);
  if(ctx&&row)await retry(db,row,ctx,job.tournament_id,job.match_id);
  else {
   const result=await db.from('hub_dota_maps').update({status:'review',reason:'match_changed'})
    .eq('dota_id',job.dota_id).eq('status','waiting');
   if(result.error)throw Error('unavailable');
  }
 }));
 return reply({processed:results.length-failures(results),failed:failures(results)});
}
const failures=(results: PromiseSettledResult<unknown>[])=>results.filter(r=>r.status==='rejected').length;
