import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isSteamSessionEmail } from '@/lib/steam/session-email';
import { declaredBodyTooLarge, readBoundedJson } from '@/lib/request-body';

const payload = z.strictObject({ email: z.string().trim().max(254).email() });
const accountId = z.uuid();
const maxBytes = 2048;

function reply(body: { id: string | null } | { error: string }, status = 200) {
 return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
 if (request.headers.get('origin') !== request.nextUrl.origin) return reply({ error: 'Forbidden' }, 403);
 if (declaredBodyTooLarge(request, maxBytes)) return reply({ error: 'Request too large' }, 413);
 try {
  const client = await createClient();
  if (!client) return reply({ error: 'Unavailable' }, 503);
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) return reply({ error: 'Sign in required' }, 401);

  const owner = await client.rpc('hub_is_site_owner');
  if (owner.error) return reply({ error: 'Unavailable' }, 503);
  if (owner.data !== true) return reply({ error: 'Forbidden' }, 403);

  const body = await readBoundedJson(request, maxBytes);
  if (body.tooLarge) return reply({ error: 'Request too large' }, 413);
  const parsed = payload.safeParse(body.value);
  if (!parsed.success) return reply({ error: 'Invalid email' }, 400);
  if (isSteamSessionEmail(parsed.data.email)) return reply({ id: null });

  const result = await client.rpc('hub_lookup_organizer_account', { lookup_email: parsed.data.email });
  if (result.error) {
   if (result.error.code === '42501') return reply({ error: 'Forbidden' }, 403);
   return reply({ error: 'Unavailable' }, 503);
  }
  if (result.data === null) return reply({ id: null });
  const id = accountId.safeParse(result.data);
  return id.success ? reply({ id: id.data }) : reply({ error: 'Unavailable' }, 503);
 } catch {
  return reply({ error: 'Unavailable' }, 503);
 }
}
