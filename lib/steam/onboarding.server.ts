import 'server-only';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { createClient } from '@/lib/supabase/server';
import { isSteamSessionEmail } from './session-email';

type Client = NonNullable<Awaited<ReturnType<typeof createClient>>>;
type Actor = {id:string;email?:string|null};

export async function steamContactProof(client:Client, user:Actor) {
 if (!isSteamSessionEmail(user.email)) return 'not-needed';
 try {
  const {data,error} = await client.auth.getClaims();
  const session = z.uuid().safeParse(data?.claims?.session_id);
  if (error || data?.claims?.sub !== user.id || !session.success) return 'unavailable';
  const admin = createAdminClient();
  if (!admin) return 'unavailable';
  const proof = await admin.rpc('hub_steam_contact_email_status',{actor:user.id,active_session:session.data});
  if (proof.error || typeof proof.data !== 'boolean') return 'unavailable';
  return proof.data ? 'verified' : 'required';
 } catch { return 'unavailable'; }
}

export async function previewParticipationBlock(client:Client, user:Actor) {
 if (process.env.VERCEL_ENV !== 'preview' ||
     process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://ztjyrakxhlggucoygwop.supabase.co') return null;
 const proof = await steamContactProof(client,user);
 if (proof === 'required') return {error:'Steam contact email required',status:403};
 if (proof === 'unavailable') return {error:'Steam contact email unavailable',status:503};
 return null;
}
