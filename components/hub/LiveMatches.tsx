import Link from 'next/link';
import type { HubMatch } from '@/lib/hub-types';
import styles from './LiveMatches.module.css';

type Props = {
  matches: HubMatch[];
  ru: boolean;
  teamName: (id: string) => string;
  tournamentName: (id: string) => string;
};

export default function LiveMatches({ matches, ru, teamName, tournamentName }: Props) {
  const activeMatches = matches.filter(match => match.status === 'live');

  return (
    <section aria-labelledby="live-match-heading" className={styles.section}>
      <h2 id="live-match-heading">{ru ? 'Матчи Live' : 'Live matches'}</h2>
      {activeMatches.length === 0 && (
        <p className={styles.empty}>{ru ? 'Сейчас нет матчей со статусом Live.' : 'No matches currently have Live status.'}</p>
      )}
      <div className={styles.cards}>
        {activeMatches.map(match => {
          const id = encodeURIComponent(match.tournament_id);
          const { currentMap, bestOf, seriesScore } = match.live ?? {};
          const showMap = typeof currentMap === 'number' && Number.isInteger(currentMap) && currentMap > 0 && (!bestOf || currentMap <= bestOf);
          const showScore = seriesScore && [seriesScore.a, seriesScore.b].every(value => Number.isInteger(value) && value >= 0);
          return (
            <article key={match.id} className={styles.card}>
              <div className={styles.header}>
                <span className={styles.badge}>{ru ? 'Матч идёт' : 'In progress'}</span>
                <h3>{tournamentName(match.tournament_id)}</h3>
              </div>
              <div className={styles.versus}>
                <strong>{teamName(match.entry_a)}</strong>
                <div className={styles.score}>
                  <span>{ru ? 'Счёт серии' : 'Series score'}</span>
                  <b>{showScore ? `${seriesScore.a} : ${seriesScore.b}` : (ru ? 'Нет данных' : 'Unavailable')}</b>
                </div>
                <strong>{teamName(match.entry_b)}</strong>
              </div>
              <div className={styles.footer}>
                <span>{showMap ? `${ru ? 'Карта' : 'Map'} ${currentMap}${bestOf ? ` · BO${bestOf}` : ''}` : (ru ? 'Номер карты пока неизвестен' : 'Current map is unavailable')}</span>
                <Link href={`/tournaments?tournament=${id}#tournament-${id}`}>{ru ? 'Открыть турнир' : 'Open tournament'}</Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
