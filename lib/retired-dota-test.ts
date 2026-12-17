export const retiredDotaTestTitle = 'DEAFHUB TEST · Dota 2 1×1 · Сезон 1';

export function isRetiredDotaTest(game: string, title: string) {
  return game === 'dota2' && title === retiredDotaTestTitle;
}
