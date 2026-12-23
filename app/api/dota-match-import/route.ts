import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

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
