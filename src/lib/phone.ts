/** Normalize and validate mainland CN mobile numbers for account binding. */

export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  let phone = digits;
  if (phone.startsWith("86") && phone.length === 13) phone = phone.slice(2);
  if (phone.startsWith("0086") && phone.length === 15) phone = phone.slice(4);
  if (!/^1[3-9]\d{9}$/.test(phone)) return null;
  return phone;
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const normalized = normalizePhone(phone) ?? phone.replace(/\D/g, "");
  if (normalized.length < 7) return "***";
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}
