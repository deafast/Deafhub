import LocalizedText from '@/components/shared/LocalizedText';
import AuthPanel from '@/components/auth/AuthPanel';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    const { error } = await searchParams;
    return <section className="mx-auto my-16 w-full max-w-md rounded-3xl border border-white/10 bg-popover p-8">
        <h1 className="mb-6 text-3xl font-bold">DEAF<span className="text-primary">|</span>HUB</h1>
        {error ? <p role="alert" className="mb-4 text-sm text-red-300"><LocalizedText ru={error==='callback'?'Ссылка могла истечь или уже быть использована. Откройте самое свежее письмо в том же браузере, где начали регистрацию. Если ссылка всё равно не открывается, повторите регистрацию или восстановите пароль.':'Не удалось войти. Попробуйте ещё раз.'} en={error==='callback'?'The link may have expired or already been used. Open the latest email in the same browser where you started signing up. If the link still fails, sign up again or reset your password.':'Unable to sign in. Please try again.'} /></p> : null}
        <AuthPanel />
    </section>;
}
