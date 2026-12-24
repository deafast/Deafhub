'use client';

import { useRef, useState, type FormEvent } from 'react';
import { GAME_OPTIONS } from '@/lib/tournament-filters';

export default function OrganizerRights({ ru }: { ru: boolean }) {
 const [busy, setBusy] = useState(false);
 const [result, setResult] = useState('');
 const submitting = useRef(false);
 const text = (r: string, e: string) => ru ? r : e;
 const messages: Record<string, string> = {
  saved: text('Доступ к дисциплине назначен.', 'Game access granted.'),
  legacy: text('У аккаунта уже есть действующие права организатора. Они сохранены.', 'This account has existing organizer permissions. They were preserved.'),
  ineligible: text('Подходящий аккаунт с подтверждённой почтой не найден.', 'No eligible account with a confirmed email was found.'),
  invalid: text('Проверьте почту и дисциплину.', 'Check the email and game.'),
  forbidden: text('Действие доступно только владельцу.', 'Only the site owner can grant access.'),
  'sign-in': text('Войдите снова.', 'Sign in again.'),
  unavailable: text('Не удалось подтвердить назначение. Повтор безопасен.', 'The assignment could not be confirmed. You can safely retry.'),
 };
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (submitting.current) return;
  submitting.current = true;
  setBusy(true);
  setResult('');
  const form = event.currentTarget;
  const payload = Object.fromEntries(new FormData(form));
  try {
   const response = await fetch('/api/organizer-assignment', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
   });
   const data = await response.json();
   if (response.ok && data.saved === true) {
    form.reset();
    setResult('saved');
   } else setResult(typeof data.code === 'string' && Object.hasOwn(messages, data.code) && data.code !== 'saved' ? data.code : 'unavailable');
  } catch {
   setResult('unavailable');
  } finally {
   submitting.current = false;
   setBusy(false);
  }
 }
 return <form className="mt-4 grid max-w-lg gap-4" onSubmit={submit}>
  <p>{text('Укажите подтверждённую почту существующего аккаунта и одну дисциплину.', 'Enter an existing account’s confirmed email and select one game.')}</p>
  <label className="grid gap-2">{text('Подтверждённая почта', 'Confirmed email')}<input className="rounded-lg border border-white/20 bg-[#0A0F14] p-3" name="email" type="email" maxLength={254} required disabled={busy}/></label>
  <label className="grid gap-2">{text('Дисциплина', 'Game')}<select className="rounded-lg border border-white/20 bg-[#0A0F14] p-3" name="game" defaultValue="" required disabled={busy}>
   <option value="" disabled>{text('Выберите дисциплину', 'Select a game')}</option>
   {GAME_OPTIONS.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}
  </select></label>
  <button className="justify-self-start rounded-lg bg-[#22D3EE] px-4 py-3 font-bold text-[#0A0F14]" disabled={busy}>{busy ? text('Назначение…', 'Granting access…') : text('Назначить организатором', 'Grant organizer access')}</button>
  {result && <p role={result === 'saved' ? 'status' : 'alert'}>{messages[result]}</p>}
 </form>;
}
