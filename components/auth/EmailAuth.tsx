'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLanguageStore } from '@/store/useLanguageStore';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import EmailConfirmationPending from './EmailConfirmationPending';
import {confirmationCallback,startConfirmationCooldown} from '@/lib/auth/email-confirmation';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
type ResetCheck = 'checking' | 'ready' | 'missing' | 'unavailable';

const emailErrors = {
    mismatch: ['Пароли не совпадают.', 'Passwords do not match.'],
    unavailable: ['Вход временно недоступен.', 'Sign-in is temporarily unavailable.'],
    resetSignout: ['Пароль изменён, но не удалось выйти. Повторите выход через меню аккаунта.', 'Password updated, but sign-out failed. Try signing out from the account menu.'],
    rateLimit: ['Слишком много попыток. Повторите позже.', 'Too many attempts. Please try again later.'],
    address: ['Отправка писем на этот адрес пока недоступна в тестовой версии.', 'Email delivery to this address is not available in this preview yet.'],
    weak: ['Выберите более надёжный пароль.', 'Please choose a stronger password.'],
    login: ['Не удалось войти. Проверьте почту, пароль и подтверждение адреса.', 'Could not sign in. Check your email, password and email confirmation.'],
    request: ['Не удалось выполнить запрос. Повторите попытку позже.', 'Could not complete the request. Please try again later.'],
} as const;
const emailNotices = {
    recovery: ['Если для этой почты доступно восстановление, вы получите письмо со ссылкой. Проверьте также папку «Спам».', 'If password recovery is available for this email, you will receive a link. Please also check spam.'],
    reset: ['Пароль изменён. Теперь можно войти с новым паролем.', 'Password updated. You can now sign in with your new password.'],
} as const;

export default function EmailAuth({ reset = false, disabled = false, onPendingChange }: {
    reset?: boolean;
    disabled?: boolean;
    onPendingChange?: (pending: boolean) => void;
}) {
    const ru = useLanguageStore(s => s.language === 'ru');
    const router = useRouter();
    const id = useId();
    const [mode, setMode] = useState<Mode>(reset ? 'reset' : 'login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [visible, setVisible] = useState(false);
    const [pending, setPending] = useState(false);
    const inFlight = useRef(false);
    const [error, setError] = useState<keyof typeof emailErrors | ''>('');
    const [message, setMessage] = useState<keyof typeof emailNotices | ''>('');
    const [awaitingEmail,setAwaitingEmail]=useState('');
    const [confirmationDeadline,setConfirmationDeadline]=useState(0);
    const [resetCheck, setResetCheck] = useState<ResetCheck>('checking');
    const [resetCheckAttempt, setResetCheckAttempt] = useState(0);
    const canReset = resetCheck === 'ready';
    const [resetDone, setResetDone] = useState(false);
    const mounted = useRef(false);
    const locked = disabled || pending;

    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

    useEffect(() => {
        if (!reset) return;
        let active = true;
        async function checkSession() {
            try {
                const client = createClient();
                if (!client) throw new Error('Unavailable');
                const { data, error } = await client.auth.getUser();
                if (!active) return;
                if (!error) setResetCheck(data.user ? 'ready' : 'missing');
                else if (error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403 || error.code === 'session_not_found') setResetCheck('missing');
                else setResetCheck('unavailable');
            } catch {
                if (active) setResetCheck('unavailable');
            }
        }
        void checkSession();
        return () => { active = false; };
    }, [reset, resetCheckAttempt]);

    function changeMode(next: Mode) {
        setMode(next);
        setAwaitingEmail('');
        setPassword('');
        setConfirmation('');
        setVisible(false);
        setError('');
        setMessage('');
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (inFlight.current || locked || (mode === 'reset' && (!canReset || resetDone))) return;
        setError('');
        setMessage('');
        if ((mode === 'signup' || mode === 'reset') && password !== confirmation) {
            setError('mismatch');
            return;
        }
        const client = createClient();
        if (!client) {
            setError('unavailable');
            return;
        }
        inFlight.current = true;
        setPending(true);
        onPendingChange?.(true);
        try {
            const callback = `${window.location.origin}/auth/callback`;
            if (mode === 'forgot') {
                const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${callback}?flow=recovery` });
                if (error) throw error;
                setMessage('recovery');
            } else if (mode === 'signup') {
                const { data, error } = await client.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: confirmationCallback(window.location.origin), data:{locale:ru?'ru':'en'} } });
                if (error) throw error;
                setPassword('');
                setConfirmation('');
                if (data.session) finishSignIn();
                else {
                    const deadline=startConfirmationCooldown();
                    setConfirmationDeadline(deadline);
                    setAwaitingEmail(email.trim());
                }
            } else if (mode === 'reset') {
                const { error } = await client.auth.updateUser({ password });
                if (error) throw error;
                setPassword('');
                setConfirmation('');
                setResetDone(true);
                setMessage('reset');
                try {
                    const { error: signOutError } = await client.auth.signOut();
                    if (signOutError) throw signOutError;
                } catch {
                    setError('resetSignout');
                }
            } else {
                const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
                if (error) throw error;
                setPassword('');
                finishSignIn();
            }
        } catch (caught) {
            const code = typeof caught === 'object' && caught !== null && 'code' in caught ? String(caught.code) : '';
            if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') setError('rateLimit');
            else if (code === 'email_address_not_authorized') setError('address');
            else if (code === 'weak_password') setError('weak');
            else if (mode === 'login') setError('login');
            else setError('request');
        } finally {
            inFlight.current = false;
            setPending(false);
            onPendingChange?.(false);
        }
    }

    function finishSignIn() {
        if (!mounted.current) return;
        window.dispatchEvent(new Event('deafhub:auth-complete'));
        router.replace('/profile');
        router.refresh();
    }

    if(awaitingEmail)return <EmailConfirmationPending email={awaitingEmail} ru={ru} deadline={confirmationDeadline} disabled={disabled} onBack={()=>changeMode('login')}/>;

    const newPassword = mode === 'signup' || mode === 'reset';
    const label = mode === 'signup' ? (ru ? 'Создать аккаунт' : 'Create account') : mode === 'forgot' ? (ru ? 'Отправить ссылку' : 'Send reset link') : mode === 'reset' ? (ru ? 'Сохранить пароль' : 'Save password') : (ru ? 'Войти' : 'Sign in');
    return <div className="grid gap-4">
        {mode === 'forgot' ? <p className="text-sm leading-6 text-white/60">{ru ? 'Укажите почту аккаунта DeafHub. Отправим ссылку для создания нового пароля.' : 'Enter your DeafHub account email. We will send a password reset link.'}</p> : null}
        {(mode === 'signup' || mode === 'forgot') ? <p className="text-xs leading-5 text-white/45">{ru ? 'Тестовая версия: отправка писем доступна только разрешённым адресам.' : 'Preview: emails can only be sent to approved addresses.'}</p> : null}
        {mode === 'signup' ? <p className="text-sm text-white/60">{ru ? 'Создайте аккаунт DeafHub по электронной почте.' : 'Create your DeafHub account with email.'}</p> : null}
        {reset && !resetDone && resetCheck === 'checking' ? <p role="status" className="text-sm leading-6 text-white/60">{ru ? 'Проверяем ссылку для восстановления…' : 'Checking your reset link…'}</p> : null}
        {reset && !resetDone && resetCheck === 'missing' ? <p role="status" className="text-sm leading-6 text-white/60">{ru ? 'Для смены пароля откройте действующую ссылку из письма в браузере, где запросили восстановление.' : 'To reset your password, open a valid email link in the browser where you requested it.'}</p> : null}
        {reset && !resetDone && resetCheck === 'unavailable' ? <div className="grid gap-2">
            <p role="alert" className="text-sm leading-6 text-red-300">{ru ? 'Не удалось проверить ссылку. Попробуйте ещё раз.' : 'Could not check the reset link. Try again.'}</p>
            <Button type="button" onClick={() => { setResetCheck('checking'); setResetCheckAttempt(attempt => attempt + 1); }}>{ru ? 'Повторить проверку' : 'Retry check'}</Button>
        </div> : null}
        {!resetDone && (!reset || canReset) ? <form onSubmit={submit} className="grid gap-4" aria-label={label}>
            {mode !== 'reset' ? <div className="grid gap-2">
                <label htmlFor={`${id}-email`} className="text-sm text-white/75">{ru ? 'Электронная почта' : 'Email'}</label>
                <div className="relative"><Mail aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-white/40" /><Input id={`${id}-email`} name="email" type="email" autoComplete="email" required maxLength={254} placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} disabled={locked} className="h-11 rounded-[10px] bg-transparent pl-10" /></div>
            </div> : null}
            {mode !== 'forgot' ? <div className="grid gap-2">
                <label htmlFor={`${id}-password`} className="text-sm text-white/75">{newPassword ? (ru ? 'Новый пароль' : 'New password') : (ru ? 'Пароль' : 'Password')}</label>
                <div className="relative"><LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-white/40" /><Input id={`${id}-password`} name="password" type={visible ? 'text' : 'password'} autoComplete={newPassword ? 'new-password' : 'current-password'} required minLength={newPassword ? 12 : undefined} maxLength={128} placeholder={ru ? (newPassword ? 'Не менее 12 символов' : 'Введите пароль') : (newPassword ? 'At least 12 characters' : 'Enter password')} value={password} onChange={e => setPassword(e.target.value)} disabled={locked} className="h-11 rounded-[10px] bg-transparent pl-10 pr-11" /><button type="button" disabled={locked} onClick={() => setVisible(v => !v)} aria-label={visible ? (ru ? 'Скрыть пароль' : 'Hide password') : (ru ? 'Показать пароль' : 'Show password')} aria-pressed={visible} className="absolute right-1 top-0 flex size-11 items-center justify-center rounded-lg text-white/45 hover:text-white focus-visible:outline-2 focus-visible:outline-[#22D3EE]">{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>
            </div> : null}
            {newPassword ? <div className="grid gap-2"><label htmlFor={`${id}-confirmation`} className="text-sm text-white/75">{ru ? 'Повторите пароль' : 'Confirm password'}</label><Input id={`${id}-confirmation`} name="password-confirmation" type={visible ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={locked} className="h-11 rounded-[10px] bg-transparent" /></div> : null}
            {mode === 'login' ? <button type="button" onClick={() => changeMode('forgot')} disabled={locked} className="justify-self-end text-xs text-[#22D3EE] hover:underline disabled:opacity-50">{ru ? 'Забыли пароль?' : 'Forgot password?'}</button> : null}
            <Button type="submit" disabled={locked || (reset && !canReset)} className="h-11 w-full rounded-[10px] bg-[#22D3EE] font-semibold text-[#0A0F14] hover:bg-[#67E8F9]">{pending ? (ru ? 'Подождите…' : 'Please wait…') : label}</Button>
        </form> : null}
        {error ? <p role="alert" className="text-sm leading-5 text-red-300">{emailErrors[error][ru ? 0 : 1]}</p> : null}
        {message ? <p role="status" className="text-sm leading-6 text-[#A5F3FC]">{emailNotices[message][ru ? 0 : 1]}</p> : null}
        {!reset ? <p className="text-center text-xs text-white/50">{mode === 'login' ? (ru ? 'Нет аккаунта? ' : 'No account? ') : mode === 'signup' ? (ru ? 'Уже есть аккаунт? ' : 'Already registered? ') : ''}<button type="button" onClick={() => changeMode(mode === 'login' ? 'signup' : 'login')} disabled={locked} className="text-[#22D3EE] hover:underline disabled:opacity-50">{mode === 'login' ? (ru ? 'Регистрация' : 'Sign up') : (ru ? 'Вернуться ко входу' : 'Back to sign in')}</button></p> : <a href="/sign-in" className="text-center text-sm text-[#22D3EE] hover:underline">{ru ? 'Вернуться ко входу' : 'Back to sign in'}</a>}
    </div>;
}
