import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { readBoundedJson } from '@/lib/request-body';
import { parseDotaMatchId, publicDotaMatch, verifyDotaMatch } from '@/lib/tournament/dota-import';
import { fetchOpenDotaMatch } from '@/lib/tournament/opendota.server';

const query = z.object({
 tournament: z.uuid(),
 match: z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/),
});
const response = z.object({
 captain: z.boolean(),
 judge: z.boolean(),
 roster_status: z.enum(['ready', 'snapshot_unavailable', 'incomplete_roster']),
 cards: z.array(z.object({
  matchId: z.string().regex(/^[1-9][0-9]{0,18}$/),
  map: z.number().int().min(1).max(3),
  status: z.enum(['waiting', 'review', 'verified']),
 })).max(3),
});
const reply = (data: unknown, status = 200) =>
 NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

const claim = query.extend({ id: z.string().regex(/^[0-9]{1,19}$/), map: z.number().int().min(1).max(3) }).strict();
const prepared = z.object({
 status: z.literal('ready'), revision: z.number().int(),
 a: z.array(z.string()).length(5), b: z.array(z.string()).length(5),
 earliestStart: z.number().int(), latestStart: z.number().int(),
});
const outcomes = z.enum(['verified', 'review', 'conflict', 'changed', 'forbidden', 'unavailable', 'waiting']);

export async function POST(request: NextRequest) {
 if (request.headers.get('origin') !== request.nextUrl.origin) return reply({status:'forbidden'},403);
 const client = await createClient();
 if (!client) return reply({status:'unavailable'},503);
 const {data:{user},error} = await client.auth.getUser();
 if (error || !user) return reply({status:'sign_in'},401);
 const body = await readBoundedJson(request,4096);
 if (body.tooLarge) return reply({status:'invalid'},413);
 const input = claim.safeParse(body.value);
 const id = input.success && parseDotaMatchId(input.data.id);
 if (!input.success || !id) return reply({status:'invalid'},400);
 const admin = createAdminClient();
 if (!admin) return reply({status:'unavailable'},503);
 const args = {tid:input.data.tournament,mid:input.data.match,actor:user.id,dota_match:id,slot:input.data.map};
 const preflight = await admin.rpc('hub_dota_import_card',args);
 if (preflight.error) return reply({status:'unavailable'},503);
 const context = prepared.safeParse(preflight.data);
 if (!context.success) {
  const status = outcomes.safeParse(preflight.data?.status);
  return status.success?reply({status:status.data},status.data==='forbidden'?403:200):reply({status:'unavailable'},503);
 }
 const remote = await fetchOpenDotaMatch(id);
 if(remote.status!=='ok')return reply({status:remote.status==='waiting'?'waiting':'unavailable',retryAfter:remote.retryAfter});
 const decision = verifyDotaMatch(remote.data,{...context.data,matchId:id,lobbyTypes:[1]});
 if(decision.status!=='verified')return reply({status:decision.status});
 const result = await admin.rpc('hub_dota_import_card',{
  ...args,expected_revision:context.data.revision,verified_stats:publicDotaMatch(decision.match),
 });
 const status = outcomes.safeParse(result.data?.status);
 return result.error||!status.success?reply({status:'unavailable'},503):reply({status:status.data},status.data==='forbidden'?403:200);
}

export async function GET(request: NextRequest) {
 const client = await createClient();
 if (!client) return reply({ error: 'unavailable' }, 503);
 const { data: { user }, error } = await client.auth.getUser();
 if (error || !user) return reply({ error: 'sign_in' }, 401);

 const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
 if (!parsed.success) return reply({ error: 'invalid' }, 400);
 const admin = createAdminClient();
 if (!admin) return reply({ error: 'unavailable' }, 503);
 const result = await admin.rpc('hub_dota_import_status', {
  tid: parsed.data.tournament,
  mid: parsed.data.match,
  actor: user.id,
 }).maybeSingle();
 if (result.error) return reply({ error: 'unavailable' }, 503);
 if (!result.data) return reply({ error: 'forbidden' }, 403);
 const status = response.safeParse(result.data);
 return status.success ? reply(status.data) : reply({ error: 'unavailable' }, 503);
}
