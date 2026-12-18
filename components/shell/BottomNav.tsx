'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguageStore } from '@/store/useLanguageStore';
import { Home, Play, Trophy, Users, User } from 'lucide-react';

export default function BottomNav() {
    const { t, language } = useLanguageStore();
    const pathname = usePathname();

    const navItems = [
        { label: t.nav.home, href: '/', icon: Home },
        { label: t.nav.live, href: '/live', icon: Play },
        { label: t.nav.tournaments, href: '/tournaments', icon: Trophy },
        { label: t.nav.team, href: '/team', icon: Users },
        { label: t.nav.profile, href: '/profile', icon: User },
    ];

    return (
        <nav aria-label={language === 'ru' ? 'Основная навигация' : 'Main navigation'} className="fixed bottom-0 left-0 z-50 flex h-20 w-full items-center justify-around border-t border-white/10 bg-background/95 px-4 backdrop-blur-none md:hidden">
            {navItems.map((item) => {
                // Load the tournament page as a fresh document to avoid stale streamed routes.
                const NavLink = item.href === '/tournaments' ? 'a' : Link;
                const Icon = item.icon;
                const isActive = pathname === item.href || (item.href !== '/' && pathname?.startsWith(item.href + '/'));
                return (
                    <NavLink
                        key={item.href}
                        href={item.href}
                        aria-current={pathname === item.href ? 'page' : isActive ? 'location' : undefined}
                        className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 transition-colors motion-reduce:transition-none ${isActive ? 'text-primary' : 'text-foreground/50 hover:text-primary/80'
                            }`}
                    >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                        <span className="text-[10px] font-medium uppercase tracking-tight">{item.label}</span>
                    </NavLink>
                );
            })}
        </nav>
    );
}
