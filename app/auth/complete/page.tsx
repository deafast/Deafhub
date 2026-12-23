'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import LocalizedText from '@/components/shared/LocalizedText';
import { steamOnboardingPath } from '@/lib/steam/onboarding-path';

export default function AuthCompletePage() {
    const router = useRouter();
    useEffect(() => {
        let popup = false;
        try {
            popup = sessionStorage.getItem('deafhub-auth-popup') === '1';
            sessionStorage.removeItem('deafhub-auth-popup');
        } catch { /* Continue in this tab when storage is unavailable. */ }
        if (popup) window.close();
        const query = new URLSearchParams(window.location.search);
        const steam = query.get('provider') === 'steam';
        router.replace(steam ? steamOnboardingPath(query.get('next')) : '/profile');
        router.refresh();
    }, [router]);
    return <section className="mx-auto max-w-lg p-8 text-center"><h1 className="text-2xl font-bold">DEAF|HUB</h1><p className="mt-4"><LocalizedText ru="Вы вошли в аккаунт" en="You are signed in" /></p><Link href="/profile" className="mt-6 inline-block text-[#22D3EE]"><LocalizedText ru="Открыть личный кабинет →" en="Open your account →" /></Link></section>;
}
