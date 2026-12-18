import { redirect } from 'next/navigation';
import OrganizerWorkspace from '@/components/auth/OrganizerWorkspace';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function OrganizationPage() {
 const client = await createClient();
 if (!client) redirect('/sign-in');
 const { data: { user }, error: authError } = await client.auth.getUser();
 if (authError || !user) redirect('/sign-in');

 const { data, error } = await client.rpc('hub_organizer_access');
 const siteOwner = data?.siteOwner === true;
 const assigned = Array.isArray(data?.games) && data.games.some((game: unknown) =>
  game === 'dota2' || game === 'cs2' || game === 'fc'
 );
 if (error || (!siteOwner && !assigned)) redirect('/profile');

 return <OrganizerWorkspace siteOwner={siteOwner} />;
}
