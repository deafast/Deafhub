import 'server-only';

export function createSteamEmailMailer(
 config = { apiKey: process.env.DEAFHUB_EMAIL_RESEND_API_KEY, from: process.env.DEAFHUB_EMAIL_FROM },
 transport: typeof fetch = fetch,
) {
 const apiKey = config.apiKey?.trim(), from = config.from?.trim();
 if (!apiKey || !from) return undefined;
 return async (email: string, token: string) => {
  const response = await transport('https://api.resend.com/emails', {
   method: 'POST',
   redirect: 'error',
   headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
   signal: AbortSignal.timeout(10_000),
   body: JSON.stringify({
    from, to: [email], subject: 'DEAF|HUB — подтверждение почты / Confirm your email',
    text: [
     'Вставьте код в настройках профиля DEAF|HUB в том же браузере, где запросили письмо.',
     'Paste this code in your DEAF|HUB profile settings in the browser where you requested it.',
     token,
     'Код действует 15 минут. / The code expires after 15 minutes.',
    ].join('\n\n'),
   }),
  });
  if (!response.ok) throw new Error('Delivery unavailable');
  const result = await response.json();
  if (typeof result?.id !== 'string' || !result.id) throw new Error('Delivery unavailable');
 };
}
