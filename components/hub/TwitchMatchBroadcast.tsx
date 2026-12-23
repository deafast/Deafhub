'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './TwitchMatchBroadcast.module.css';

type Props = {
  // The caller supplies the channel confirmed for this match by a trusted source.
  confirmedChannel?: string;
  ru: boolean;
};

export default function TwitchMatchBroadcast({ confirmedChannel, ru }: Props) {
  const validChannel = typeof confirmedChannel === 'string'
    && confirmedChannel.trim() === confirmedChannel
    && /^[a-z0-9_]{1,25}$/i.test(confirmedChannel);
  if (!validChannel) {
    return <p className={styles.note}>{ru ? 'Эфир для этого матча не подтверждён.' : 'No broadcast has been confirmed for this match.'}</p>;
  }
  return <Broadcast key={confirmedChannel} channel={confirmedChannel} ru={ru} />;
}

function Broadcast({ channel, ru }: { channel: string; ru: boolean }) {
  const [parent, setParent] = useState('');
  const [videoRequested, setVideoRequested] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [playerFits, setPlayerFits] = useState(false);
  const player = useRef<HTMLDivElement>(null);
  const chatId = useId();

  useEffect(() => {
    if (window.location.protocol === 'https:') setParent(window.location.hostname);
    const container = player.current;
    if (!container) return;
    const measure = () => setPlayerFits(container.clientWidth >= 400);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const onTwitch = 'https://www.twitch.tv/' + channel;
  const videoParams = new URLSearchParams({ channel, parent, autoplay: 'false', muted: 'true' });
  const chatParams = new URLSearchParams({ parent });
  const canEmbedVideo = Boolean(parent) && playerFits;

  return (
    <section className={styles.broadcast} aria-label={ru ? 'Трансляция матча' : 'Match broadcast'}>
      <div className={styles.columns}>
        <div ref={player} className={styles.pane}>
          {canEmbedVideo && (
            <button type="button" className={styles.control} aria-pressed={videoRequested} onClick={() => setVideoRequested(!videoRequested)}>
              {videoRequested ? (ru ? 'Скрыть плеер Twitch' : 'Hide Twitch player') : (ru ? 'Загрузить плеер Twitch' : 'Load Twitch player')}
            </button>
          )}
          <a className={styles.control} href={onTwitch}>{ru ? 'Смотреть на Twitch' : 'Watch on Twitch'}</a>
          <p className={styles.note}>{ru ? 'Наличие субтитров для этого эфира неизвестно.' : 'Caption availability for this stream is unknown.'}</p>
          {canEmbedVideo && videoRequested && <iframe
            className={styles.frame}
            title={ru ? 'Видеоплеер Twitch' : 'Twitch video player'}
            src={'https://player.twitch.tv/?' + videoParams}
            allowFullScreen
          />}
        </div>
        {parent && <div className={styles.pane}>
          <button type="button" className={styles.control} aria-controls={chatId} aria-expanded={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
            {chatOpen ? (ru ? 'Скрыть чат Twitch' : 'Hide Twitch chat') : (ru ? 'Открыть чат Twitch' : 'Open Twitch chat')}
          </button>
          <div id={chatId} hidden={!chatOpen}>
            {chatOpen && <iframe
              className={styles.frame}
              title={ru ? 'Чат Twitch' : 'Twitch chat'}
              src={'https://www.twitch.tv/embed/' + channel + '/chat?' + chatParams}
            />}
          </div>
        </div>}
      </div>
    </section>
  );
}
