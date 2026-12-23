'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguageStore } from '@/store/useLanguageStore';
import AccountButton from '@/components/auth/AccountButton';
import Preloader from '@/components/shared/PreloaderV8';


import LanguageMenu from './LanguageMenu';

export default function Header() {
    const { t, language } = useLanguageStore();
    const pathname = usePathname();

    const navItems = [
        { label: t.nav.home, href: '/' },
        { label: t.nav.live, href: '/live' },
        { label: t.nav.tournaments, href: '/tournaments' },
        { label: t.nav.team, href: '/team' },
        { label: t.nav.profile, href: '/profile' },
    ];

    return (
        <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-background/80 backdrop-blur-none transition-all duration-300">
            <div className="container mx-auto flex h-16 items-center justify-between px-3 sm:px-4">
                {/* Left: Logo */}
                <div className="flex items-center gap-4">
                    <Link href="/" className="flex items-center gap-2 sm:gap-4 group">
                        <Preloader home={pathname === "/"}><Image
                            src="/branding/approved-2026-10-28/wordmark-tagline.png"
                            alt="DeafHub Esports"
                            width={610}
                            height={115}
                            priority
                            className="h-auto w-[120px] sm:w-[180px]"
                        /></Preloader>
                    </Link>
                </div>

                {/* Center: Nav */}
                <nav aria-label={language === 'ru' ? 'Основная навигация' : 'Main navigation'} className="hidden md:flex items-center gap-8">
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={pathname === item.href ? 'page' : item.href !== '/' && pathname?.startsWith(item.href + '/') ? 'location' : undefined}
                            className="text-sm font-medium text-foreground/70 transition-colors hover:text-[#22D3EE]"
                        >
                            {item.label}
                        </Link>
                    ))}
                </nav>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 sm:gap-4">
                    <LanguageMenu />

                    <AccountButton />
                </div>
            </div>
        </header>
    );
}
