import { parseDotaMatchId } from './dota-import';
type ImportResponse = { status: 'ok'; data: unknown } | { status: 'invalid' | 'waiting' | 'unavailable'; retryAfter: number | null };
const maximumBytes = 2_000_000;
export async function fetchOpenDotaMatch(value: unknown, request: typeof fetch = fetch): Promise<ImportResponse> {
 const id = parseDotaMatchId(value);
 if (!id) return { status: 'invalid', retryAfter: null };
 try {
  const response = await request('https://api.opendota.com/api/matches/' + id, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return { status: 'waiting', retryAfter: 30 };
  if (!response.ok || !response.body) {
   const value = response.headers.get('retry-after');
   const retryAfter = value && /^\d{1,6}$/.test(value) ? Math.min(900, Math.max(30, Number(value))) : 60;
   return { status: 'unavailable', retryAfter };
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let length = 0, json = '';
  for (;;) {
   const { value: chunk, done } = await reader.read();
   if (done) break;
   length += chunk.byteLength;
   if (length > maximumBytes) {
    await reader.cancel();
    return { status: 'unavailable', retryAfter: 60 };
   }
   json += decoder.decode(chunk, { stream: true });
  }
  return { status: 'ok', data: JSON.parse(json + decoder.decode()) };
 } catch {
  return { status: 'unavailable', retryAfter: 60 };
 }
}
