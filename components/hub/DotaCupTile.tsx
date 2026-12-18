import styles from './DotaCupTile.module.css';

export default function DotaCupTile({ status, label, ru, onRegister }: {
  status?: string;
  label: string;
  ru: boolean;
  onRegister: () => void;
}) {
  const open = status === 'open';
  return (
    <section className={styles.tile} data-registration-open={open} aria-label={ru ? 'Кубок DEAF|HUB' : 'DEAF|HUB Cup'}>
      <div className={styles.copy}>
        <p className={styles.status}>{label}</p>
        <h3>{ru ? 'Кубок DEAF|HUB' : 'DEAF|HUB Cup'}</h3>
        <p>Dota 2 · 5×5 · {ru ? 'Сезон 1' : 'Season 1'}</p>
        {open && <button type="button" onClick={onRegister}>{ru ? 'Подать заявку' : 'Apply'}</button>}
      </div>
    </section>
  );
}
