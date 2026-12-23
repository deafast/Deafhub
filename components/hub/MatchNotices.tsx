import Link from 'next/link';
import type { SiteMatchNotice } from '@/lib/tournament/site-match-notices';

export default function MatchNotices({ notices, ru }: { notices: readonly SiteMatchNotice[]; ru: boolean }) {
  const unique = [...new Map(notices.map(notice => [notice.key, notice])).values()];
  if (!unique.length) return null;
  const formatter = new Intl.DateTimeFormat(ru ? 'ru-RU' : 'en-GB', {
    day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'UTC',
  });
  return (
    <section aria-label={ru ? 'Уведомления о матчах' : 'Match notifications'} aria-live="polite">
      <ul className="grid gap-3">
        {unique.map(notice => (
          <li key={notice.key} className="min-w-0 rounded-2xl border border-primary/30 bg-popover p-4 [overflow-wrap:anywhere]">
            <p className="font-semibold">{notice.event === 'started' ? (ru ? 'Матч начался' : 'Match started') : (ru ? 'Скоро ваш матч' : 'Your match starts soon')}</p>
            {notice.opponent && <p>{ru ? 'Соперник' : 'Opponent'} · {notice.opponent}</p>}
            {notice.time && Number.isFinite(Date.parse(notice.time)) && <time dateTime={notice.time}>{formatter.format(Date.parse(notice.time))} UTC</time>}
            <Link href={notice.href} className="flex min-h-11 w-fit items-center text-primary underline focus-visible:outline-2">
              {ru ? 'Открыть турнир' : 'Open tournament'}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
