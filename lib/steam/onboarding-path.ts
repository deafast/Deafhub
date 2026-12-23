export function steamReturnPath(value: string | null | undefined) {
 const origin = 'https://local.deafhub.invalid';
 if (!value?.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/profile';
 try {
  const url = new URL(value, origin);
  if (url.origin === origin && ['/','/profile','/profile/settings','/team','/tournaments','/live'].includes(url.pathname)) {
   return url.pathname + url.search + url.hash;
  }
 } catch {}
 return '/profile';
}

export function steamOnboardingPath(value?: string | null) {
 return '/profile/complete-steam?next=' + encodeURIComponent(steamReturnPath(value));
}

export function isSteamParticipationError(error:string) {
 return error==='Steam contact email required'||error==='Steam contact email unavailable';
}
