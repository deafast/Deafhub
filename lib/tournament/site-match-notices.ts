import { planMatchNotices, type MatchNoticeSnapshot } from './match-notices';

export type SiteMatchNotice = {
  key: string;
  href: string;
  event: 'reminder' | 'started';
  opponent?: string;
  time?: string;
};

// Use the verified request viewer on the server. An anonymous viewer gets only public events.
export function siteMatchNotices(
  matches: readonly MatchNoticeSnapshot[],
  now: number,
  viewerId: string | null,
): SiteMatchNotice[] {
  const feed = new Map<string, SiteMatchNotice>();
  for (const match of matches) {
    const notices = planMatchNotices(match, now, [], new Set());
    const personal = notices.find(item => item.audience === 'player' && item.playerId === viewerId);
    const notice = personal ?? notices.find(item => item.audience === 'public');
    if (!notice) continue;

    const card: SiteMatchNotice = {key:notice.key, href:notice.href, event:notice.event};
    if (notice.audience === 'player') {
      card.opponent = notice.opponent;
      card.time = (notice.event === 'started' ? match.actualStartedAt : match.scheduledAt) ?? undefined;
    }
    feed.set(card.key, card);
  }
  return [...feed.values()];
}
