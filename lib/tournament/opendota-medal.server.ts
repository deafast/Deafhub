import 'server-only';

export type OpenDotaMedal = { tier: number; stars: number; observedAt: string };
const steamIdBase = BigInt('76561197960265728');
const maxAccountId = BigInt('4294967295');
const maxAge = 30 * 24 * 60 * 60 * 1000;

export async function readOpenDotaMedal(steamId: string | null, request: typeof fetch = fetch, now = Date.now()): Promise<OpenDotaMedal | null> {
 if (!steamId || !/^\d{17}$/.test(steamId)) return null;
 const accountId = BigInt(steamId) - steamIdBase;
 if (accountId <= 0 || accountId >= maxAccountId) return null;
 try {
  const response = await request(`https://api.opendota.com/api/players/${accountId}/ratings`, {
   cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) return null;
  const history: unknown = await response.json();
  if (!Array.isArray(history) || !history.length) return null;
  // OpenDota returns rank history ordered by observation time ascending.
  const latest = history.at(-1);
  const observed = typeof latest?.time === 'string' ? Date.parse(latest.time) : NaN;
  const rank = latest?.rank_tier;
  if (!Number.isFinite(observed) || observed > now || now - observed > maxAge
   || typeof rank !== 'number' || !Number.isInteger(rank)) return null;
  const tier = Math.floor(rank / 10);
  const stars = rank % 10;
  if (rank !== 80 && (tier < 1 || tier > 7 || stars < 1 || stars > 5)) return null;
  return {tier, stars, observedAt: new Date(observed).toISOString()};
 } catch {
  return null;
 }
}
