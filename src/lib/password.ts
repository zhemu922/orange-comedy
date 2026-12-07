import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;

/** Store format: scrypt$<salt>$<hash> (base64url parts). */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("base64url");
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString("base64url");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt" || !parts[1] || !parts[2]) return false;
  const [, salt, hash] = parts;
  const computed = scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, "base64url");
  return expected.length === computed.length && timingSafeEqual(expected, computed);
}
