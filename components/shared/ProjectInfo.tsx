'use client';
import Link from 'next/link';
import { useLanguageStore } from '@/store/useLanguageStore';
function CaptainChecklist({ ru }: { ru: boolean }) {
 const heading = ru ? 'Памятка капитану' : 'Captain checklist';
 const link = 'inline-flex min-h-11 items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
 return (
  <section id="captain-checklist" aria-labelledby="captain-checklist-heading" className="mt-8 scroll-mt-24 rounded-3xl border border-white/10 bg-[#0D131A] p-5 sm:p-7">
   <h2 id="captain-checklist-heading" className="text-xl font-bold">{heading}</h2>
   <ol className="mt-4 list-decimal space-y-3 pl-5 leading-7 text-white/80">
    <li>
     <Link href="/sign-in" className={link}>{ru ? 'Войдите' : 'Sign in'}</Link>
     {' '}{ru ? 'по почте или через Steam, если он доступен. Укажите ник и проверьте привязку Steam, если она нужна для турнира.' : 'by email or through Steam when available. Set your nickname and check your Steam link if the tournament requires it.'}
     {' '}<Link href="/profile/settings" className={link}>{ru ? 'Настройки профиля' : 'Profile settings'}</Link>
    </li>
    <li>
     {ru ? 'Для командных Dota 2 и CS2 создайте состав и передайте игрокам код приглашения.' : 'For team events in Dota 2 and CS2, create a team and share the invite code with your players.'}
     {' '}<Link href="/team" className={link}>{ru ? 'Команды' : 'Teams'}</Link>
    </li>
    <li>
     {ru ? 'Прочитайте регламент и подайте заявку. В EA Sports FC игрок подаёт её за себя. После допуска каждый участник подтверждает готовность, если организатор открыл check-in.' : 'Read the tournament rules and submit the entry. In EA Sports FC, players enter on their own. After approval, each player checks in if the organizer opens check-in.'}
     {' '}<Link href="/tournaments" className={link}>{ru ? 'Турниры' : 'Tournaments'}</Link>
    </li>
    <li>
     {ru ? 'Откройте назначенный матч. В Dota 2 5×5 укажите отдельный Match ID каждой карты, если поле доступно. Если импорт недоступен, подайте счёт через протокол и добавьте ссылку на скриншот в поле доказательств для судьи.' : 'Open the assigned match. In Dota 2 5×5, enter each map’s Match ID if the field is available. If import is unavailable, submit the score in the match report and put a screenshot link in the evidence field for the referee.'}
    </li>
    <li>
     {ru ? 'Если вы не согласны со счётом, выберите «Оспариваю счёт» в протоколе и письменно объясните причину.' : 'If you disagree with the score, choose “Dispute score” in the match report and explain why in writing.'}
    </li>
   </ol>
  </section>
 );
}

export default function ProjectInfo({kind}:{kind:'about'|'rules'|'contact'}) {
 const ru = useLanguageStore(s=>s.language === 'ru');
 const titles = {about: ru ? 'О DeafHub' : 'About DeafHub',rules: ru ? 'Правила и участие' : 'Rules and participation',contact: ru ? 'Контакты и спонсоры' : 'Contact and sponsors'};
 const paragraphs = kind === 'about' ? (ru ? ['DeafHub — развивающийся киберспортивный проект для глухих и слабослышащих игроков. Сейчас работает тестовая версия.','Организатор каждого турнира будет указан отдельно в его карточке.','На сайте предусмотрены вход по электронной почте, личный кабинет, команды и заявки на турниры. Организатор допускает команды, назначает матчи и подтверждает результаты. Статистика считается по матчам DeafHub. Вход через Steam доступен при подключённой интеграции. Финансовые функции отложены.'] : ['DeafHub is a developing esports community project for Deaf and hard of hearing players. This is a preview version.','Each tournament will identify its own organizer.','The site provides email sign-in, player accounts, teams and tournament entries. Organizers approve teams, schedule matches and confirm results. Statistics use DeafHub matches. Steam sign-in requires an active integration. Financial features are deferred.']) : kind === 'rules' ? (ru ? ['Подтверждённых турниров пока нет. Регистрация открывается организатором отдельно для каждого события. Перед заявкой прочитайте его регламент.','Перед регистрацией организатор публикует игру, дату, формат, требования к составу, условия отмены и контакты. Капитан знакомится с условиями до подачи заявки.','Порядок: полный состав → принятие регламента капитаном → заявка → допуск организатором → назначение матчей. Состав фиксируется в заявке. Финансовые функции в тестовой версии недоступны.','Критерии участия глухих и слабослышащих игроков ещё не утверждены. Вход в аккаунт и принятие правил не являются проверкой слуха или медицинского статуса. Не отправляйте аудиограммы и медицинские документы на сайт: защищённая процедура пока не создана.','Запрещены травля, дискриминация, мошенничество и читы. Порядок разбора споров и санкций будет указан в регламенте конкретного турнира.'] : ['No tournaments have been confirmed yet. Each organizer opens registration for a specific event. Read its rules before applying.','Before registration, the organizer publishes the game, date, format, roster requirements, cancellation terms and contact details. The captain reviews them before applying.','Process: complete roster → captain accepts rules → application → organizer approval → match scheduling. Rosters are recorded with entries. Financial features are unavailable in the preview.','Eligibility criteria for Deaf and hard of hearing players are not finalized. Signing in and accepting the rules do not verify hearing or medical status. Do not submit audiograms or medical records: a secure process is not available yet.','Harassment, discrimination, fraud and cheating are prohibited. Dispute and sanction procedures will be stated in each tournament rulebook.']) : (ru ? ['Контакты проекта и организаторов турниров будут опубликованы позже.','Для предложения о спонсорстве укажите компанию, контакты, вид поддержки и интересующую игру. Подтверждённых спонсоров и партнёрских соглашений пока нет.','Официальные ссылки на Telegram, Discord и другие сообщества будут добавлены после подтверждения владельцем.'] : ['Project and tournament organizer contact details will be published later.','Sponsorship proposals should include your company, contact details, type of support and game of interest. No sponsors or partnership agreements are confirmed yet.','Official Telegram, Discord and other community links will be added once confirmed by the owner.']);
 return <section className="mx-auto max-w-3xl px-5 py-14"><p translate="no" lang="en" className="text-xs tracking-widest text-[#22D3EE]">DEAF|HUB · PREVIEW</p><h1 className="mt-4 text-4xl font-black">{titles[kind]}</h1><div className="mt-8 space-y-6 rounded-3xl border border-white/10 bg-[#0D131A] p-7">{paragraphs.map(p=><p key={p} className="leading-7 text-white/70">{p}</p>)}</div>{kind === 'rules' && <CaptainChecklist ru={ru} />}<nav className="mt-8 flex flex-wrap gap-6 text-[#22D3EE]"><Link href="/">{ru ? 'Главная' : 'Home'}</Link><Link href="/about">{ru ? 'О проекте' : 'About'}</Link><Link href="/rules">{ru ? 'Правила' : 'Rules'}</Link><Link href="/contact">{ru ? 'Контакты' : 'Contact'}</Link></nav></section>;
}
