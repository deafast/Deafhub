'use client';

import Link from 'next/link';
import {useLanguageStore} from '@/store/useLanguageStore';

export default function RouteError({reset}:{reset:()=>void}) {
 const ru=useLanguageStore(state=>state.language==='ru');
 return <section className="mx-auto max-w-xl space-y-4 px-4 py-10" aria-labelledby="route-error-title">
  <h1 id="route-error-title" className="text-2xl font-bold">{ru?'Страница не загрузилась':'This page could not load'}</h1>
  <p role="alert">{ru?'Нажмите «Повторить», чтобы загрузить страницу снова, или вернитесь на главную.':'Select “Try again” to reload this page, or return to the home page.'}</p>
  <div className="flex flex-wrap gap-3">
   <button type="button" className="min-h-11 rounded-xl border border-white/15 px-4 text-primary" onClick={reset}>{ru?'Повторить':'Try again'}</button>
   <Link href="/" className="inline-flex min-h-11 items-center px-4 text-primary">{ru?'На главную':'Home'}</Link>
  </div>
 </section>;
}
