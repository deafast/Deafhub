/** Reserved addresses used to establish a Steam-only session carry no email proof. */
export function isSteamSessionEmail(email?: string | null): boolean {
 return typeof email === 'string' && email.trim().toLowerCase().endsWith('@steam.deafhub.invalid');
}
