import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { organizerGame, readOrganizerAccess } from '@/lib/organizer-access';
import { declaredBodyTooLarge, readBoundedJson } from '@/lib/request-body';
import { createClient } from '@/lib/supabase/server';

const assignment = z.object({ email: z.string().trim().email().max(254), game: organizerGame }).strict();
const reply = (data: unknown, status: number) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: NextRequest) {
 if (request.headers.get('origin') !== request.nextUrl.origin) return reply({ code: 'forbidden' }, 403);
 if (declaredBodyTooLarge(request, 2048)) return reply({ code: 'invalid' }, 413);
 const client = await createClient();
 if (!client) return reply({ code: 'unavailable' }, 503);
 const { data: { user }, error } = await client.auth.getUser();
 if (error || !user) return reply({ code: 'sign-in' }, 401);
 const access = await readOrganizerAccess(client);
 if (!access) return reply({ code: 'unavailable' }, 503);
 if (access.kind !== 'owner') return reply({ code: 'forbidden' }, 403);
 const body = await readBoundedJson(request, 2048);
 if (body.tooLarge) return reply({ code: 'invalid' }, 413);
 const parsed = assignment.safeParse(body.value);
 if (!parsed.success) return reply({ code: 'invalid' }, 400);
 const result = await client.rpc('hub_assign_scoped_organizer', {
  confirmed_email: parsed.data.email, target_game: parsed.data.game,
 });
 if (result.error?.code === '42501') return reply({ code: 'forbidden' }, 403);
 if (result.error?.code === '22023') {
  return reply({ code: result.error.message === 'Legacy organizer assignment unchanged' ? 'legacy' : 'ineligible' }, 400);
 }
 return !result.error && result.data?.saved === true ? reply({ saved: true }, 200) : reply({ code: 'unavailable' }, 503);
}
