export const retiredDotaTestTitle = 'DEAFHUB TEST · Dota 2 1×1 · Сезон 1';
export const retiredSoloMidTitle = '1x1 solo mid';

export function isRetiredDotaTest(game: string, title: string, startsAt?: string) {
  return game === 'dota2' && (
    title === retiredDotaTestTitle ||
    (title === retiredSoloMidTitle && Date.parse(startsAt ?? '') === Date.UTC(2026, 9, 25, 14))
  );
}
