export default function DotaPublicMatchGuide({ru,profile=false}:{ru:boolean;profile?:boolean}) {
 const t=(r:string,e:string)=>ru?r:e;
 return <details className="rounded-xl border border-white/15 p-3 text-sm text-slate-200" open={profile?undefined:true}>
  <summary className="cursor-pointer font-semibold text-primary">
   {profile?t('Dota 2 · доступность статистики не подтверждена','Dota 2 · match data availability unconfirmed'):t('Условие участия в Dota 2 · публичные данные матчей','Dota 2 entry requirement · public match data')}
  </summary>
  <p className="mt-2">{t(
   'Перед подачей заявки и check-in каждый участник должен включить публичные данные матчей в Dota 2. Данные будущих матчей смогут получать сторонние сервисы, например OpenDota.',
   'Before registering and checking in, each player must enable public match data in Dota 2. Third-party services such as OpenDota can access data from future matches.',
  )}</p>
  <ol className="mt-2 list-decimal space-y-1 pl-5">
   <li>{t('Откройте настройки Dota 2 (значок шестерёнки).','Open Dota 2 Settings (the gear icon).')}</li>
   <li>{t('Перейдите в «Параметры» → «Расширенные настройки» → «Социальное».','Go to Options → Advanced Options → Social.')}</li>
   <li>{t('Включите «Публиковать данные матчей» (Expose Public Match Data).','Enable “Expose Public Match Data”.')}</li>
  </ol>
  <p className="mt-2 text-slate-300">{t(
   'Это настройка Dota 2. Видимость всего профиля Steam менять не нужно. Если статистика ещё не видна, используйте ручной протокол и свяжитесь с судьёй.',
   'This setting is in Dota 2. You can leave your Steam profile visibility as it is. If stats are still unavailable, use the manual match report and contact a referee.',
  )}</p>
 </details>;
}
