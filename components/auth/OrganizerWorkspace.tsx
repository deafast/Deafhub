'use client';

import Link from 'next/link';
import HubPanel from '@/components/hub/HubPanel';
import { useLanguageStore } from '@/store/useLanguageStore';
import OrganizerAssignment from './OrganizerAssignment';

export default function OrganizerWorkspace({ siteOwner }: { siteOwner: boolean }) {
 const ru = useLanguageStore(state => state.language === 'ru');
 const text = (r: string, e: string) => ru ? r : e;
 const navLink = 'inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary';

 return <section className="mx-auto w-full max-w-[min(94vw,1920px)] min-w-0 px-4 py-8">
  <nav aria-label={text('Навигация аккаунта', 'Account navigation')} className="mb-5 flex flex-wrap gap-2">
   <Link className={navLink} href="/profile">{text('Профиль', 'Profile')}</Link>
   <Link className={navLink} href="/live">{text('Матчи', 'Matches')}</Link>
   <Link className={navLink + ' border-primary text-primary'} aria-current="page" href="/profile/organization">{text('Организация', 'Organization')}</Link>
  </nav>
  <h1 className="mb-5 text-2xl font-bold sm:text-3xl">{text('Кабинет организатора', 'Organizer dashboard')}</h1>
  <div className="grid gap-5 lg:grid-cols-[12rem_minmax(0,1fr)]">
   <nav aria-label={text('Разделы кабинета', 'Dashboard sections')} className="flex flex-wrap content-start gap-2 lg:flex-col">
    <a className={navLink} href="#organizer-overview">{text('Обзор', 'Overview')}</a>
    <a className={navLink} href="#organizer-tournaments">{text('Турниры', 'Tournaments')}</a>
    <a className={navLink} href="#organizer-entries">{text('Заявки и допуск', 'Entries and admission')}</a>
    <a className={navLink} href="#organizer-launch">{text('Check-in и запуск', 'Check-in and launch')}</a>
    <a className={navLink} href="#organizer-schedule">{text('Расписание и сетка', 'Schedule and bracket')}</a>
    <a className={navLink} href="#organizer-disputes">{text('Споры', 'Disputes')}</a>
    <a className={navLink} href="#organizer-rules">{text('Регламенты', 'Rules')}</a>
    {siteOwner && <a className={navLink} href="#organizer-access">{text('Доступы', 'Access')}</a>}
   </nav>
   <div className="min-w-0 space-y-6">
    <section id="organizer-tournaments" className="scroll-mt-24">
     <HubPanel section="tournaments" organizerView />
    </section>
    {siteOwner && <section id="organizer-access" className="scroll-mt-24">
     <OrganizerAssignment ru={ru} />
    </section>}
   </div>
  </div>
 </section>;
}
