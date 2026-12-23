import type { HubEntry, HubTeam, HubTournament } from '../hub-types';
import { isRetiredDotaTest } from '../retired-dota-test';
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

type ScheduledMatch = {
  id: string;
  tournament_id: string;
  entry_a: string;
  entry_b: string;
  status: string;
  scheduled_at: string | null;
};

export function scheduledMatchReminders(
  matches: readonly ScheduledMatch[],
  tournaments: readonly HubTournament[],
  entries: readonly HubEntry[],
  teams: readonly HubTeam[],
  ownEntryIds: readonly string[],
  viewerId: string,
  now: number,
): SiteMatchNotice[] {
  const ownEntries = new Set(ownEntryIds);
  if (!viewerId || !ownEntries.size) return [];
  const visible = new Map(tournaments.map(event => [event.id, event]));
  const entryById = new Map(entries.map(entry => [entry.id, entry]));
  const teamById = new Map(teams.map(team => [team.id, team]));
  const matchCounts = new Map<string, number>();
  for (const match of matches) matchCounts.set(match.id, (matchCounts.get(match.id) ?? 0) + 1);

  const scheduled: MatchNoticeSnapshot[] = [];
  for (const match of matches) {
    if (match.status !== 'scheduled' || !match.scheduled_at || matchCounts.get(match.id) !== 1) continue;
    const event = visible.get(match.tournament_id);
    if (!event || event.status !== 'closed' || isRetiredDotaTest(event.game, event.title, event.starts_at)) continue;
    const a = entryById.get(match.entry_a);
    const b = entryById.get(match.entry_b);
    if (!a || !b || a.id === b.id || a.tournament_id !== event.id || b.tournament_id !== event.id ||
        a.status !== 'approved' || b.status !== 'approved' || ownEntries.has(a.id) === ownEntries.has(b.id)) continue;

    const sides = [a, b].map(entry => {
      const team = entry.team_id ? teamById.get(entry.team_id) : undefined;
      const name = event.game === 'fc' ? entry.player_nickname : team?.game === event.game ? team.name : undefined;
      return {id:entry.id, name:name?.trim() ?? '', admission:'approved' as const, playerIds:ownEntries.has(entry.id)?[viewerId]:[]};
    });
    const [first, second] = sides;
    if (!first.name || !second.name) continue;
    scheduled.push({tournamentId:event.id, matchId:match.id, status:'scheduled', scheduledAt:match.scheduled_at, actualStartedAt:null, sides:[first, second]});
  }
  return siteMatchNotices(scheduled, now, viewerId);
}
