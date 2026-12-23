import 'server-only';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const logoId = 'deafhub-wordmark';

function emailHtml(token: string) {
 const code = token.replace(/[&<>"']/g, character => '&#' + character.charCodeAt(0) + ';');
 return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body bgcolor="#0b141c" style="margin:0;background:#0b141c;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#0b141c" style="width:100%;background:#0b141c;">
<tr><td align="center" style="padding:20px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#101c25" style="width:100%;max-width:560px;table-layout:fixed;background:#101c25;border:1px solid #2b4650;border-radius:16px;font-family:Arial,sans-serif;color:#f1fbff;">
<tr><td align="center" bgcolor="#13242e" style="padding:26px 20px;background:#13242e;border-bottom:3px solid #00d5d4;border-radius:15px 15px 0 0;">
<img src="cid:${logoId}" width="300" alt="DEAF|HUB Esports Organization" style="display:block;width:100%;max-width:300px;height:auto;color:#f1fbff;font-weight:700;">
</td></tr>
<tr><td style="padding:24px 20px;">
<h1 style="margin:0 0 4px;font-size:26px;line-height:1.2;color:#f1fbff;">Подтвердите почту</h1>
<p lang="en" style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#b9c9d2;">Confirm your email</p>
<p style="margin:0 0 6px;font-size:16px;line-height:1.5;color:#f1fbff;">Вставьте код в настройках профиля в том же браузере, где запросили письмо.</p>
<p lang="en" style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#b9c9d2;">Paste the code in your profile settings in the browser where you requested it.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;">
<tr><td bgcolor="#0b151d" style="padding:14px;background:#0b151d;border:1px solid #2b4650;border-radius:10px;">
<p style="margin:0 0 8px;color:#00d5d4;font-size:13px;font-weight:700;">Код подтверждения / <span lang="en">Verification code</span></p>
<code dir="ltr" style="display:block;color:#f1fbff;font-family:Consolas,monospace;font-size:18px;line-height:1.5;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-all;">${code}</code>
</td></tr></table>
<p style="margin:20px 0 8px;font-size:15px;line-height:1.5;color:#f1fbff;"><strong>Код действует 15 минут.</strong> <span lang="en">The code expires after 15 minutes.</span></p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#b9c9d2;">Если вы не запрашивали код, проигнорируйте письмо.<br><span lang="en">If you didn’t request a code, ignore this email.</span></p>
<p style="margin:0;padding-top:14px;border-top:1px solid #2b4650;"><a href="https://deafhub.cc" style="color:#00d5d4;font-size:15px;font-weight:700;text-decoration:none;">deafhub.cc</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;
}

export function createSteamEmailMailer(
 config = { apiKey: process.env.DEAFHUB_EMAIL_RESEND_API_KEY, from: process.env.DEAFHUB_EMAIL_FROM },
 transport: typeof fetch = fetch,
) {
 const apiKey = config.apiKey?.trim(), from = config.from?.trim();
 if (!apiKey || !from) return undefined;
 return async (email: string, token: string) => {
  const senderAddress = from.match(/<([^<>]+)>$/)?.[1]?.trim() ?? from;
  const logo = await readFile(join(process.cwd(), 'public/branding/approved-2026-10-28/wordmark-tagline.png'));
  const response = await transport('https://api.resend.com/emails', {
   method: 'POST',
   redirect: 'error',
   headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
   signal: AbortSignal.timeout(10_000),
   body: JSON.stringify({
    from: `DEAF|HUB <${senderAddress}>`, to: [email], subject: 'DEAF|HUB — подтверждение почты / Confirm your email',
    html: emailHtml(token),
    attachments: [{
     filename: 'deafhub-wordmark.png', content_type: 'image/png', content_id: logoId,
     content: logo.toString('base64'),
    }],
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
