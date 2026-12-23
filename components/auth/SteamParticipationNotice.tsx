'use client';

import Link from 'next/link';
import {steamOnboardingPath} from '@/lib/steam/onboarding-path';

export default function SteamParticipationNotice({error,ru}:{error:string;ru:boolean}) {
 const next=typeof window==='undefined'?undefined:window.location.pathname+window.location.search+window.location.hash;
 return <p role="alert" className="rounded-xl border border-amber-400/40 p-4 text-amber-200">
  {error==='Steam contact email required'
   ?<>{ru?'Подтвердите контактную почту, чтобы продолжить.':'Confirm your contact email to continue.'}{' '}
    <Link href={steamOnboardingPath(next)} className="inline-flex min-h-11 items-center underline underline-offset-4">
     {ru?'Завершить регистрацию':'Finish registration'}
    </Link></>
   :ru?'Не удалось проверить почту. Попробуйте ещё раз.':'Could not check your contact email. Try again.'}
 </p>;
}
