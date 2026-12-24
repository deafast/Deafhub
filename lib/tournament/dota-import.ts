const steamBase = BigInt('76561197960265728');
const hiddenAccount = BigInt('4294967295');
type Side = 'radiant' | 'dire';
type Team = 'a' | 'b';
export type DotaPlayerMetrics = {
 gpm?: number | null;
 xpm?: number | null;
 netWorth?: number | null;
 heroDamage?: number | null;
 towerDamage?: number | null;
 rampages?: number;
};
type Stat = { accountId: string; side: Side; hero: number | null; kills: number | null; deaths: number | null; assists: number | null; items: (number | null)[]; metrics?: DotaPlayerMetrics };
type Match = { id: string; winner: Team; radiant: Team; startsAt: number; duration: number; killsA: number | null; killsB: number | null; players: Stat[] };
type Decision = { status: 'verified'; match: Match } | { status: 'waiting' | 'review'; reason: string };
export type DotaMatchContext = { matchId: string; a: readonly string[]; b: readonly string[]; earliestStart: number; latestStart: number; leagueId?: number; lobbyTypes?: readonly number[] };
const fields = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const integer = (value: unknown): number | null => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const unsigned = (value: unknown): bigint | null => typeof value === 'string' && /^[0-9]{1,20}$/.test(value) ? BigInt(value) : null;
const review = (reason: string): Decision => ({ status: 'review', reason });
const waiting = (reason: string): Decision => ({ status: 'waiting', reason });
export function parseDotaMatchId(value: unknown): string | null {
 const id = unsigned(typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value);
 return id !== null && id > BigInt(0) && id <= BigInt('9223372036854775807') ? id.toString() : null;
}
export function normalizeDotaAccount(value: unknown): string | null {
 const n = unsigned(typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value);
 if (n === null) return null;
 const id = n >= steamBase ? n - steamBase : n;
 return id > BigInt(0) && id < hiddenAccount ? id.toString() : null;
}
const same = (ids: string[], roster: Set<string | null>) => ids.length === roster.size && ids.every(id => roster.has(id));

/** Compare against frozen approved starters, after applying only referee-approved substitutions. */
export function verifyDotaMatch(raw: unknown, context: DotaMatchContext): Decision {
 const id = parseDotaMatchId(context.matchId);
 if (!id) return review('invalid_id');
 const data = fields(raw);
 if (parseDotaMatchId(data.match_id) !== id) return review('wrong_match_id');
 const a = new Set(context.a.map(normalizeDotaAccount)), b = new Set(context.b.map(normalizeDotaAccount));
 if (context.a.length !== 5 || context.b.length !== 5 || a.size !== 5 || b.size !== 5 ||
     a.has(null) || b.has(null) || [...a].some(id => b.has(id))) return review('invalid_approved_roster');
 const startsAt = integer(data.start_time), duration = integer(data.duration);
 if (startsAt === null || duration === null || duration === 0 || typeof data.radiant_win !== 'boolean') return waiting('result_pending');
 if (!Number.isSafeInteger(context.earliestStart) || !Number.isSafeInteger(context.latestStart) ||
     startsAt < context.earliestStart || startsAt > context.latestStart) return review('outside_match_window');
 if (context.leagueId !== undefined && context.leagueId !== data.leagueid) return review('wrong_league');
 const lobbyType = integer(data.lobby_type);
 if (context.lobbyTypes && (lobbyType === null || !context.lobbyTypes.includes(lobbyType))) return review('wrong_lobby_type');
 if (!Array.isArray(data.players) || data.players.length < 10) return waiting('players_pending');
 if (data.players.length !== 10) return review('not_five_v_five');
 const players: Stat[] = [], slots = new Set<number>(), accounts = new Set<string>();
 for (const rawPlayer of data.players) {
  const p = fields(rawPlayer), accountId = normalizeDotaAccount(p.account_id), slot = integer(p.player_slot);
  if (!accountId) return review('hidden_or_invalid_player');
  if (slot === null || !(slot <= 4 || (slot >= 128 && slot <= 132)) || accounts.has(accountId) || slots.has(slot)) return review('invalid_slots');
  slots.add(slot); accounts.add(accountId);
  const rampages = integer(fields(p.multi_kills)['5']);
  players.push({ accountId, side: slot < 128 ? 'radiant' : 'dire', hero: integer(p.hero_id) || null, kills: integer(p.kills),
   deaths: integer(p.deaths), assists: integer(p.assists), items: Array.from({ length: 6 }, (_, index) => integer(p['item_' + index])),
   metrics: {gpm:integer(p.gold_per_min),xpm:integer(p.xp_per_min),netWorth:integer(p.net_worth),heroDamage:integer(p.hero_damage),towerDamage:integer(p.tower_damage),...(rampages === null ? {} : { rampages })} });
 }
 const radiantIds = players.filter(p => p.side === 'radiant').map(p => p.accountId);
 const direIds = players.filter(p => p.side === 'dire').map(p => p.accountId);
 const radiant = same(radiantIds, a) && same(direIds, b) ? 'a' : same(radiantIds, b) && same(direIds, a) ? 'b' : null;
 if (!radiant) return review('roster_mismatch');
 const dire = radiant === 'a' ? 'b' : 'a';
 return { status: 'verified', match: { id, winner: data.radiant_win ? radiant : dire, radiant, startsAt, duration,
  killsA: integer(radiant === 'a' ? data.radiant_score : data.dire_score),
  killsB: integer(radiant === 'b' ? data.radiant_score : data.dire_score), players } };
}

/** Internal account IDs are for matching only, not the public response defaults. */
export function publicDotaMatch(match: Match) {
 return { ...match, players: match.players.map(({ side, hero, kills, deaths, assists, items, metrics }) => ({ side, hero, kills, deaths, assists, items, metrics })) };
}
