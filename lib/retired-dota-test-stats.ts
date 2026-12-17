import type { State } from '@/lib/tournament/engine';
import type { HubMatch } from '@/lib/hub-types';

export function retiredTestStats(
  manual: Pick<HubMatch, 'entry_a' | 'entry_b' | 'score_a' | 'score_b' | 'status'>[],
  engines: { state: State }[],
  ownEntryIds: string[],
) {
  const owns = (id: string | null) => id !== null && own.has(id);
  const own = new Set(ownEntryIds);
  const stats = { matches: 0, wins: 0, draws: 0 };

  for (const match of manual) {
    if (match.status !== 'finished' || (!owns(match.entry_a) && !owns(match.entry_b))) continue;
    stats.matches++;
    if (match.score_a !== null && match.score_b !== null &&
        ((owns(match.entry_a) && match.score_a > match.score_b) ||
         (owns(match.entry_b) && match.score_b > match.score_a))) stats.wins++;
  }

  for (const {state} of engines) {
    for (const match of state.matches) {
      if (match.status !== 'finished' || (!owns(match.a) && !owns(match.b))) continue;
      stats.matches++;
      if (match.winner == null) stats.draws++;
      else if (owns(match.winner)) stats.wins++;
    }
  }

  return stats;
}
