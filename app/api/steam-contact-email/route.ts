import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { declaredBodyTooLarge, readBoundedJson } from '@/lib/request-body';
import { isSteamSessionEmail } from '@/lib/steam/session-email';
import { requestSteamContactEmail, verifySteamContactEmail } from '@/lib/steam/contact-email.server';
import { createSteamEmailMailer } from '@/lib/steam/contact-mailer.server';

export const runtime = 'nodejs';
const uuid = z.uuid();
const maxBytes = 2048;
const payload = z.discriminatedUnion('action', [
 z.strictObject({ action: z.literal('request'), email: z.string().max(254) }),
 z.strictObject({ action: z.literal('verify'), token: z.string().max(43) }),
 z.strictObject({ action: z.literal('status') }),
]);

function reply(status: string, code = 200) {
 return NextResponse.json({ status }, { status: code, headers: {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
 } });
}

export async function POST(request: NextRequest) {
 if (request.headers.get('origin') !== request.nextUrl.origin) return reply('forbidden', 403);
 if (declaredBodyTooLarge(request, maxBytes)) return reply('invalid', 413);
 try {
  const client = await createClient();
  if (!client) return reply('unavailable', 503);
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError || !user) return reply('expired', 401);
  if (!isSteamSessionEmail(user.email)) return reply('forbidden', 403);
  const claims = await client.auth.getClaims();
  const identity = claims.data?.claims;
  const sessionId = uuid.safeParse(identity?.session_id);
  if (claims.error || identity?.sub !== user.id || !sessionId.success) return reply('expired', 401);

  const body = await readBoundedJson(request, maxBytes);
  if (body.tooLarge) return reply('invalid', 413);
  const parsed = payload.safeParse(body.value);
  if (!parsed.success) return reply('invalid', 400);

  const admin = createAdminClient();
  if (!admin) return reply('unavailable', 503);
  const actor = { id: user.id, sessionId: sessionId.data, email: user.email };
  const rpc = async (name: string, parameters: Record<string, string>) => {
   const response = await admin.rpc(name, parameters);
   if (response.error || typeof response.data !== 'boolean') throw new Error('Verification unavailable');
   return response.data;
  }
  if (parsed.data.action === 'status') {
   const verified = await rpc('hub_steam_contact_email_status', { actor: user.id, active_session: sessionId.data });
   if (verified) return reply('verified');
   return createSteamEmailMailer() ? reply('unverified') : reply('unavailable', 503);
  }

  const store = {
   prepare: (input: Record<string, string>) => rpc('hub_prepare_steam_contact_email', input),
   verify: (input: Record<string, string>) => rpc('hub_verify_steam_contact_email', input),
  };
  if (parsed.data.action === 'request') {
   const status = await requestSteamContactEmail(actor, parsed.data.email, store, createSteamEmailMailer());
   return reply(status, status === 'unavailable' ? 503 : status === 'invalid' ? 400 : status === 'forbidden' ? 403 : 200);
  }
  const status = await verifySteamContactEmail(actor, parsed.data.token, store);
  return reply(status, status === 'unavailable' ? 503 : status === 'invalid' ? 400 : status === 'forbidden' ? 403 : 200);
 } catch {
  return reply('unavailable', 503);
 }
}
