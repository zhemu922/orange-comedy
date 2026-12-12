/** Env-only access configuration (no database imports). */

export function getAccessPassword(): string {
  return process.env.ORANGECOMEDY_ACCESS_PASSWORD ?? "";
}

export function isAccessConfigured(): boolean {
  return getAccessPassword().length >= 12;
}

/** Production cookies are Secure by default; set ORANGECOMEDY_COOKIE_SECURE=false for HTTP IP preview. */
export function isAccessCookieSecure(): boolean {
  if (process.env.ORANGECOMEDY_COOKIE_SECURE === "false") return false;
  if (process.env.ORANGECOMEDY_COOKIE_SECURE === "true") return true;
  return process.env.NODE_ENV === "production";
}
