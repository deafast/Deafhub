import { z } from 'zod';
import type { createClient } from '@/lib/supabase/server';

export const organizerGame = z.enum(['dota2', 'cs2', 'fc']);
const accessSchema = z.object({
 kind: z.enum(['owner', 'scoped', 'legacy', 'none']),
 games: z.array(organizerGame).max(3),
}).refine(value => value.kind === 'none' ? value.games.length === 0 : new Set(value.games).size === value.games.length);

export type OrganizerAccess = z.infer<typeof accessSchema>;
type Client = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export async function readOrganizerAccess(client: Client): Promise<OrganizerAccess | null> {
 const { data, error } = await client.rpc('hub_my_organizer_access');
 const result = accessSchema.safeParse(data);
 return !error && result.success ? result.data : null;
}

export function allowsOrganizerGame(access: OrganizerAccess, game: string) {
 return access.games.some(allowed => allowed === game);
}
