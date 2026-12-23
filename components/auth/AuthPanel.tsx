
'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import EmailAuth from './EmailAuth';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useLanguageStore } from '@/store/useLanguageStore';
import { Button } from '@/components/ui/button';
import { steamOnboardingPath, steamReturnPath } from '@/lib/steam/onboarding-path';

const steamErrors = {
    popup: ['Разрешите всплывающие окна для сайта и нажмите кнопку Steam ещё раз.', 'Allow popups for this site and select the Steam button again.'],
    incomplete: ['Вход не завершён. Попробуйте ещё раз.', 'Sign-in was not completed. Please try again.'],
    verify: ['Не удалось проверить вход. Попробуйте ещё раз.', 'Could not verify sign-in. Please try again.'],
    start: ['Не удалось начать вход. Попробуйте ещё раз.', 'Could not start sign-in. Please try again.'],
} as const;

export default function AuthPanel({ steamOnly = false }: { steamOnly?: boolean }) {
    const ru = useLanguageStore((state) => state.language === 'ru');
    const router = useRouter();
    const stopWaiting = useRef<(() => void) | null>(null);
    useEffect(() => () => stopWaiting.current?.(), []);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<keyof typeof steamErrors | ''>('');
    const [formBusy, setFormBusy] = useState(false);
    const locked = busy || formBusy;
    const [steamEnabled, setSteamEnabled] = useState(false);
    useEffect(() => { let active = true; void fetch('/auth/steam/status').then(r => r.json()).then(d => { if (active) setSteamEnabled(d.enabled === true); }).catch(() => {}); return () => { active = false; }; }, []);

    async function steamSignIn() {
        setError('');
        const supabase = createClient();
        if (!supabase || !steamEnabled) return;
        // Open synchronously from the click so popup blockers can recognise the gesture.
        const popup = window.open('about:blank', 'deafhub-provider-login', 'popup=yes,width=500,height=680');
        if (!popup) {
            setError('popup');
            return;
        }
        setBusy(true);
        stopWaiting.current?.();
        let cancelled = false;
        const request = new AbortController();
        let timer: ReturnType<typeof setInterval> | undefined;
        const stop = () => { cancelled = true; request.abort(); if (timer) clearInterval(timer); popup.close(); };
        stopWaiting.current = stop;
        try {
            popup.sessionStorage.setItem('deafhub-auth-popup', '1');
            if (cancelled) return;
            const next = new URLSearchParams(window.location.search).get('next');
            popup.location.href = '/auth/steam?next='+encodeURIComponent(steamReturnPath(next));
            const started = Date.now();
            let checking = false;
            timer = setInterval(async () => {
                if (cancelled) return;
                try {
                    const returned = new URL(popup.location.href);
                    if (returned.origin === window.location.origin && returned.pathname === '/sign-in' && returned.searchParams.get('error') === 'steam') {
                        stop();
                        setBusy(false);
                        setError('incomplete');
                        return;
                    }
                } catch { /* Steam remains cross-origin until its callback returns. */ }
                if (checking) return;
                checking = true;
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (cancelled) return;
                    let complete = Boolean(user);
                    if (user) {
                        const result = await fetch('/auth/steam/status', { cache: 'no-store', signal: request.signal });
                        complete = result.ok && Boolean((await result.json()).linked);
                    }
                    if (cancelled) return;
                    if (complete) {
                        stop();
                        setBusy(false);
                        window.dispatchEvent(new Event('deafhub:auth-complete'));
                        router.replace(steamOnly ? '/profile' : steamOnboardingPath(next));
                        router.refresh();
                    } else if (Date.now() - started > 180000) {
                        stop();
                        setBusy(false);
                        setError('incomplete');
                    }
                } catch {
                    if (Date.now() - started > 180000 && !cancelled) {
                        stop();
                        setBusy(false);
                        setError('verify');
                    }
                } finally { checking = false; }
            }, 2000);
        } catch {
            stop();
            setError('start');
            setBusy(false);
        }
    }

    return <div className="grid gap-4">
        {!steamOnly ? <div className="flex items-center gap-3 text-xs text-white/45"><span className="h-px flex-1 bg-white/10" /><span>{ru ? 'Войти через' : 'Sign in with'}</span><span className="h-px flex-1 bg-white/10" /></div> : null}
        <div className={steamOnly ? "flex justify-start" : "grid"}>
            <Button type="button" aria-label={ru ? (steamOnly ? 'Привязать Steam' : 'Войти через Steam') : (steamOnly ? 'Link Steam' : 'Sign in with Steam')} disabled={locked || !steamEnabled} onClick={() => void steamSignIn()} className="h-12 min-w-0 w-fit shrink-0 gap-2 rounded-[10px] border border-[#23456A] bg-[#0C2340] px-3 text-white hover:bg-[#123456]">
                <Image src="/auth/steam.svg" width={88} height={27} alt="Steam" className="h-auto w-[88px] shrink-0" />
                {steamOnly ? <span>{ru ? 'Привязать' : 'Link'}</span> : null}
            </Button>
        </div>
        {busy ? <div role="status" className="flex items-center justify-between gap-2 text-xs text-white/60"><span>{ru ? 'Ожидание входа…' : 'Waiting for sign-in…'}</span><button type="button" onClick={() => { stopWaiting.current?.(); setBusy(false); }} className="text-primary hover:underline">{ru ? 'Отменить' : 'Cancel'}</button></div> : null}
        {!steamEnabled ? <p className="text-xs text-white/50">{ru ? (steamOnly ? 'Привязка Steam сейчас недоступна.' : 'Вход через Steam сейчас недоступен. Можно войти по почте.') : (steamOnly ? 'Steam linking is currently unavailable.' : 'Steam sign-in is currently unavailable. You can sign in by email.')}</p> : null}
        {error ? <p role="alert" className="text-sm text-red-300">{steamErrors[error][ru ? 0 : 1]}</p> : null}
        {!steamOnly ? <>
            <div className="flex items-center gap-3 text-xs text-white/40"><span className="h-px flex-1 bg-white/10" /><span>{ru ? 'или' : 'or'}</span><span className="h-px flex-1 bg-white/10" /></div>
            <EmailAuth disabled={busy} onPendingChange={setFormBusy} />
        </> : null}
    </div>;
}
