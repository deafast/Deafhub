import { normalizeDotaAccount, parseDotaMatchId } from './dota-import';
type Team = 'a' | 'b';
type Roster = { a: readonly string[]; b: readonly string[] };
type Substitution = { team: Team; outgoing: string; incoming: string };
export function approvedDotaRoster(locked: Roster, approvals: readonly Substitution[]): Roster | null {
 const a = locked.a.map(normalizeDotaAccount), b = locked.b.map(normalizeDotaAccount);
 const unique = () => a.length === 5 && b.length === 5 && new Set([...a, ...b]).size === 10 && ![...a, ...b].includes(null);
 if (!unique()) return null;
 for (const { team, outgoing, incoming } of approvals) {
  const roster = team === 'a' ? a : b;
  const from = normalizeDotaAccount(outgoing), to = normalizeDotaAccount(incoming);
  const position = roster.indexOf(from);
  if (!from || !to || position < 0 || a.includes(to) || b.includes(to)) return null;
  roster[position] = to;
 }
 return { a: a as string[], b: b as string[] };
}
type Card = { id: string; winner: Team; confirmed: boolean };
/** Input cards must be in persisted series order. This never approves or publishes a result. */
export function confirmedDotaSeries(cards: readonly Card[], bestOf: 1 | 3 | 5) {
 const required = (bestOf + 1) / 2, ids = new Set<string>();
 const score = { a: 0, b: 0 };
 let winner: Team | null = null;
 for (const card of cards) {
  const id = parseDotaMatchId(card.id);
  if (!id || ids.has(id) || winner) return { status: 'invalid' } as const;
  ids.add(id);
  if (!card.confirmed) continue;
  if (++score[card.winner] === required) winner = card.winner;
 }
 return { status: winner ? 'finished' : 'active', ...score, winner } as const;
}
