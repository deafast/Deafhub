import type { State } from '@/lib/tournament/engine';

export function fcHistoryOutcome(
  state: State | undefined,
  matchId: string,
  tournamentId: string,
  ownEntries: ReadonlySet<string>,
): 'win' | 'loss' | 'neutral' {
  if (state?.game !== 'fc' || !matchId.startsWith(tournamentId + '/')) return 'neutral';
  const match = state.matches.find(item => tournamentId + '/' + item.id === matchId);
  if (!match || match.status !== 'finished' || !match.a || !match.b || !match.winner) return 'neutral';
  if (match.winner !== match.a && match.winner !== match.b) return 'neutral';
  const ownsA = ownEntries.has(match.a);
  const ownsB = ownEntries.has(match.b);
  if (ownsA === ownsB) return 'neutral';
  return ownEntries.has(match.winner) ? 'win' : 'loss';
}
