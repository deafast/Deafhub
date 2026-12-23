import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { isSteamSessionEmail } from './session-email';

type Actor = { id: string; sessionId: string; email?: string | null; emailConfirmedAt?: string | null };
type ChallengeStore = {
 prepare: (input: { actor: string; active_session: string; requested_email: string; digest: string }) => Promise<boolean>;
 verify: (input: { actor: string; active_session: string; digest: string }) => Promise<boolean>;
};
type Mailer = (email: string, token: string) => Promise<void>;
const emailSchema = z.string().trim().max(254).email().transform(value => value.toLowerCase());
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const uuid = z.uuid();
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export function hasConfirmedAuthEmail(actor: Pick<Actor, 'email' | 'emailConfirmedAt'>) {
 const email = emailSchema.safeParse(actor.email);
 return email.success && !email.data.endsWith('.invalid') && !isSteamSessionEmail(email.data)
  && Boolean(actor.emailConfirmedAt && Number.isFinite(Date.parse(actor.emailConfirmedAt)));
}

function validSteamSession(actor: Actor) {
 return isSteamSessionEmail(actor.email) && uuid.safeParse(actor.id).success && uuid.safeParse(actor.sessionId).success;
}

export async function requestSteamContactEmail(actor: Actor, email: unknown, store: ChallengeStore, send?: Mailer) {
 if (!validSteamSession(actor)) return 'forbidden';
 const parsed = emailSchema.safeParse(email);
 if (!parsed.success || parsed.data.endsWith('.invalid')) return 'invalid';
 if (!send) return 'unavailable';
 const token = randomBytes(32).toString('base64url');
 try {
  const prepared = await store.prepare({
   actor: actor.id, active_session: actor.sessionId, requested_email: parsed.data, digest: digest(token),
  });
  if (!prepared) return 'not-sent';
  await send(parsed.data, token);
  return 'sent';
 } catch {
  return 'unavailable';
 }
}

export async function verifySteamContactEmail(actor: Actor, token: unknown, store: ChallengeStore) {
 if (!validSteamSession(actor)) return 'forbidden';
 if (typeof token !== 'string' || token.length !== 43 || !tokenPattern.test(token)) return 'invalid';
 try {
  return await store.verify({ actor: actor.id, active_session: actor.sessionId, digest: digest(token) })
   ? 'verified' : 'invalid';
 } catch {
  return 'unavailable';
 }
}
