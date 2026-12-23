type ExternalChannel = 'telegram' | 'vk';

type Entry = {
  id: string;
  name: string;
  admission: 'approved' | 'pending' | 'rejected';
  // Snapshot of the registered players for the assigned entry.
  playerIds: readonly string[];
};

export type MatchNoticeSnapshot = {
  tournamentId: string;
  matchId: string;
  status: 'scheduled' | 'live' | 'finished' | 'cancelled';
  scheduledAt: string | null;
  actualStartedAt: string | null;
  sides: readonly [Entry, Entry];
};

type Subscription = {
  playerId: string;
  channel: ExternalChannel;
  verified: boolean;
  optedIn: boolean;
};

export type MatchNotice = {
  key: string;
  event: 'reminder' | 'started';
  href: string;
} & (
  | { audience: 'public'; channel: 'site' }
  | { audience: 'player'; channel: 'site' | ExternalChannel; playerId: string; opponent: string }
);

const reminderWindowMs = 30 * 60_000;
// Bound delayed starts so a worker restart cannot announce long-running matches as new.
const startWindowMs = 5 * 60_000;

export function planMatchNotices(
  match: MatchNoticeSnapshot,
  now: number,
  subscriptions: readonly Subscription[],
  recordedKeys: ReadonlySet<string>,
): MatchNotice[] {
  const [a, b] = match.sides;
  if (!Number.isFinite(now) || !match.tournamentId || !match.matchId || !a.id || !b.id || a.id === b.id) return [];

  const scheduledAt = Date.parse(match.scheduledAt ?? '');
  const actualStartedAt = Date.parse(match.actualStartedAt ?? '');
  const reminder = match.status === 'scheduled' && match.actualStartedAt === null &&
    now >= scheduledAt - reminderWindowMs && now < scheduledAt;
  const started = match.status === 'live' && now >= actualStartedAt && now < actualStartedAt + startWindowMs;
  if (!reminder && !started) return [];

  const event = started ? 'started' : 'reminder';
  const baseKey = [match.tournamentId, match.matchId, event, reminder ? scheduledAt : null];
  const tournament = encodeURIComponent(match.tournamentId);
  const href = '/tournaments?tournament=' + tournament + '#tournament-' + tournament;
  const notices: MatchNotice[] = [];
  const seen = new Set(recordedKeys);

  if (started) {
    const key = JSON.stringify([...baseKey, 'public', 'site']);
    if (!seen.has(key)) notices.push({key, event, href, audience:'public', channel:'site'});
  }

  if (a.admission !== 'approved' || b.admission !== 'approved') return notices;
  const channels = new Map<string, Set<ExternalChannel>>();
  for (const sub of subscriptions) {
    if (!sub.verified || !sub.optedIn) continue;
    const playerChannels = channels.get(sub.playerId) ?? new Set<ExternalChannel>();
    playerChannels.add(sub.channel);
    channels.set(sub.playerId, playerChannels);
  }

  const aPlayers = new Set(a.playerIds);
  const bPlayers = new Set(b.playerIds);
  for (const [players, otherPlayers, opponent] of [[aPlayers, bPlayers, b.name], [bPlayers, aPlayers, a.name]] as const) {
    for (const playerId of players) {
      // An inconsistent snapshot cannot identify this player's opponent.
      if (!playerId || otherPlayers.has(playerId)) continue;
      for (const channel of ['site', ...(channels.get(playerId) ?? [])] as const) {
        const key = JSON.stringify([...baseKey, 'player', playerId, channel]);
        if (seen.has(key)) continue;
        seen.add(key);
        notices.push({key, event, href, audience:'player', channel, playerId, opponent});
      }
    }
  }
  return notices;
}
