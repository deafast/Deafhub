import { redirect } from 'next/navigation';
import SteamOnboarding from '@/components/auth/SteamOnboarding';
import { createClient } from '@/lib/supabase/server';
import { steamReturnPath } from '@/lib/steam/onboarding-path';
import { steamContactProof } from '@/lib/steam/onboarding.server';
import { getSteamPublicProfile } from '@/lib/steam/profile.server';
import { isSteamSessionEmail } from '@/lib/steam/session-email';

export const dynamic='force-dynamic';

export default async function CompleteSteamPage({searchParams}:{
 searchParams:Promise<{next?:string|string[]}>;
}) {
 const {next}=await searchParams;
 const target=steamReturnPath(typeof next==='string'?next:null);
 const client=await createClient();
 if (!client) redirect(target);
 const {data:{user},error}=await client.auth.getUser();
 if (error || !user || !isSteamSessionEmail(user.email)) redirect(target);
 const proof=await steamContactProof(client,user);
 if (proof==='verified'||proof==='not-needed') redirect(target);
 const {data:account}=await client.from('steam_accounts').select('steam_id').eq('user_id',user.id).maybeSingle();
 if (!account) redirect(target);
 const result=await getSteamPublicProfile(account.steam_id,process.env.STEAM_WEB_API_KEY);
 return <SteamOnboarding target={target} profile={result.status==='available'
  ?{name:result.profile.name,avatar:result.profile.avatar}:null}/>;
}
