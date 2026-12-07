/** Env-only access configuration (no database imports). */

export function getAccessPassword(): string {
  return process.env.ORANGECOMEDY_ACCESS_PASSWORD ?? "";
}

export function isAccessConfigured(): boolean {
  return getAccessPassword().length >= 12;
}
