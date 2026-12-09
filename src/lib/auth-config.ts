/** Registration / SMS / mail env (safe to import from server modules). */

function readFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function readInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw?.trim()) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function isRegistrationEnabled(): boolean {
  return readFlag("ORANGECOMEDY_REGISTRATION_ENABLED", true);
}

export function getRegistrationInviteCodes(): string[] {
  const raw = process.env.ORANGECOMEDY_REGISTRATION_INVITE_CODES ?? "";
  return raw
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** When invite codes are configured, registration requires a matching code. */
export function isInviteCodeRequired(): boolean {
  return getRegistrationInviteCodes().length > 0;
}

export function isInviteCodeValid(code: string): boolean {
  const normalized = code.trim();
  if (!normalized) return false;
  return getRegistrationInviteCodes().some((item) => item === normalized);
}

export function getRegistrationRateLimitPerHour(): number {
  return readInt("ORANGECOMEDY_REGISTRATION_RATE_LIMIT_PER_HOUR", 5);
}

export function getLoginFailureLimit(): number {
  return readInt("ORANGECOMEDY_LOGIN_FAILURE_LIMIT", 10);
}

export function getLoginFailureWindowMinutes(): number {
  return readInt("ORANGECOMEDY_LOGIN_FAILURE_WINDOW_MINUTES", 15);
}

export type SmsProviderId = "mock" | "aliyun" | "tencent";

export function getSmsProviderId(): SmsProviderId {
  const raw = (process.env.ORANGECOMEDY_SMS_PROVIDER ?? "mock").trim().toLowerCase();
  if (raw === "aliyun" || raw === "tencent" || raw === "mock") return raw;
  return "mock";
}

export function getSmsCodeTtlSeconds(): number {
  return readInt("ORANGECOMEDY_SMS_CODE_TTL_SECONDS", 300);
}

export function getSmsSendIntervalSeconds(): number {
  return readInt("ORANGECOMEDY_SMS_SEND_INTERVAL_SECONDS", 60);
}

export type MailProviderId = "mock" | "smtp";

export function getMailProviderId(): MailProviderId {
  const raw = (process.env.ORANGECOMEDY_MAIL_PROVIDER ?? "mock").trim().toLowerCase();
  if (raw === "smtp" || raw === "mock") return raw;
  return "mock";
}

export function assertMessagingProvidersSafeForProduction(): void {
  if (process.env.NODE_ENV !== "production") return;
  if (getSmsProviderId() === "mock") {
    throw new Error("生产环境禁止 ORANGECOMEDY_SMS_PROVIDER=mock，请配置真实短信通道。");
  }
  if (getMailProviderId() === "mock") {
    throw new Error("生产环境禁止 ORANGECOMEDY_MAIL_PROVIDER=mock，请配置真实邮件通道。");
  }
}

export function getSuperadminUsername(): string {
  const fromSuper = process.env.ORANGECOMEDY_SUPERADMIN_USERNAME?.trim();
  if (fromSuper) return fromSuper.toLowerCase();
  const fromOwner = process.env.ORANGECOMEDY_OWNER_USERNAME?.trim();
  if (fromOwner) return fromOwner.toLowerCase();
  return "owner";
}

export function getSuperadminPasswordOverride(): string | null {
  const raw = process.env.ORANGECOMEDY_SUPERADMIN_PASSWORD?.trim();
  return raw && raw.length >= 8 ? raw : null;
}

export function getSuperadminPhone(): string | null {
  const raw = process.env.ORANGECOMEDY_SUPERADMIN_PHONE?.trim();
  return raw || null;
}
