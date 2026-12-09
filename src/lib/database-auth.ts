import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./database-connection";
import { hashPassword } from "./password";
import type { SessionUser, TeamRole } from "./team-types";

export type VerificationChannel = "sms" | "email";
export type VerificationPurpose = "register" | "rebind_phone" | "bind_email";

export type VerificationChallengeRow = {
  id: string;
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  targetNormalized: string;
  codeHash: string;
  expiresAt: string;
  consumedAt: string | null;
  attemptCount: number;
  createdIp: string | null;
  userId: string | null;
  createdAt: string;
};

export type UserAccountRow = SessionUser & {
  phone: string | null;
  phoneVerifiedAt: string | null;
  email: string | null;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  passwordHash?: string;
};

function mapAccountRow(row: Record<string, unknown>, includeHash = false): UserAccountRow {
  const account: UserAccountRow = {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as TeamRole,
    active: Number(row.active) === 1,
    phone: row.phone ? String(row.phone) : null,
    phoneVerifiedAt: row.phone_verified_at ? String(row.phone_verified_at) : null,
    email: row.email ? String(row.email) : null,
    emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  };
  if (includeHash) account.passwordHash = String(row.password_hash);
  return account;
}

const ACCOUNT_SELECT = `id, username, display_name, role, active, password_hash,
  phone, phone_verified_at, email, email_verified_at, last_login_at`;

export function getUserAuthByUsernameOrPhone(
  login: string,
): (SessionUser & { passwordHash: string }) | null {
  const trimmed = login.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  const phoneCandidate =
    digits.length >= 11
      ? digits.startsWith("86") && digits.length === 13
        ? digits.slice(2)
        : digits
      : digits;
  const row = db
    .prepare(
      `SELECT ${ACCOUNT_SELECT} FROM users
       WHERE username = ? COLLATE NOCASE
          OR phone = ?
          OR phone = ?`,
    )
    .get(trimmed, phoneCandidate, digits) as Record<string, unknown> | undefined;
  if (!row) return null;
  const account = mapAccountRow(row, true);
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    active: account.active,
    passwordHash: account.passwordHash!,
  };
}

export function getUserAccountById(id: string): UserAccountRow | null {
  const row = db.prepare(`SELECT ${ACCOUNT_SELECT} FROM users WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapAccountRow(row) : null;
}

export function findUserIdByPhone(phone: string): string | null {
  const row = db.prepare("SELECT id FROM users WHERE phone = ?").get(phone) as
    | { id: string }
    | undefined;
  return row?.id ?? null;
}

export function findUserIdByEmail(email: string): string | null {
  const row = db.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE").get(email) as
    | { id: string }
    | undefined;
  return row?.id ?? null;
}

export function findUserIdByUsername(username: string): string | null {
  const row = db
    .prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE")
    .get(username.trim()) as { id: string } | undefined;
  return row?.id ?? null;
}

export function createPersonalUser(input: {
  username: string;
  displayName: string;
  password: string;
  phone: string;
  role?: Exclude<TeamRole, "owner">;
}): UserAccountRow {
  const id = randomUUID();
  const now = new Date().toISOString();
  const username = input.username.trim().toLowerCase();
  const role = input.role ?? "editor";
  if (role === ("owner" as string)) throw new Error("不能通过注册创建超管。");

  db.prepare(
    `INSERT INTO users (
       id, username, display_name, password_hash, role, active,
       phone, phone_verified_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
  ).run(
    id,
    username,
    input.displayName.trim() || username,
    hashPassword(input.password),
    role,
    input.phone,
    now,
    now,
    now,
  );

  const created = getUserAccountById(id);
  if (!created) throw new Error("注册失败，请重试。");
  return created;
}

export function touchUserLastLogin(userId: string): void {
  const now = new Date().toISOString();
  db.prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?").run(
    now,
    now,
    userId,
  );
}

export function bindUserEmail(userId: string, email: string): void {
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET email = ?, email_verified_at = ?, updated_at = ? WHERE id = ?`).run(
    email,
    now,
    now,
    userId,
  );
}

export function rebindUserPhone(userId: string, phone: string): void {
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET phone = ?, phone_verified_at = ?, updated_at = ? WHERE id = ?`).run(
    phone,
    now,
    now,
    userId,
  );
}

export function createVerificationChallenge(input: {
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  targetNormalized: string;
  codeHash: string;
  expiresAt: string;
  createdIp?: string | null;
  userId?: string | null;
}): VerificationChallengeRow {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO verification_challenges (
       id, channel, purpose, target_normalized, code_hash, expires_at,
       consumed_at, attempt_count, created_ip, user_id, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, ?)`,
  ).run(
    id,
    input.channel,
    input.purpose,
    input.targetNormalized,
    input.codeHash,
    input.expiresAt,
    input.createdIp ?? null,
    input.userId ?? null,
    now,
  );
  return {
    id,
    channel: input.channel,
    purpose: input.purpose,
    targetNormalized: input.targetNormalized,
    codeHash: input.codeHash,
    expiresAt: input.expiresAt,
    consumedAt: null,
    attemptCount: 0,
    createdIp: input.createdIp ?? null,
    userId: input.userId ?? null,
    createdAt: now,
  };
}

export function getLatestOpenChallenge(input: {
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  targetNormalized: string;
}): VerificationChallengeRow | null {
  const row = db
    .prepare(
      `SELECT * FROM verification_challenges
       WHERE channel = ? AND purpose = ? AND target_normalized = ?
         AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(input.channel, input.purpose, input.targetNormalized) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    channel: row.channel as VerificationChannel,
    purpose: row.purpose as VerificationPurpose,
    targetNormalized: String(row.target_normalized),
    codeHash: String(row.code_hash),
    expiresAt: String(row.expires_at),
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    attemptCount: Number(row.attempt_count ?? 0),
    createdIp: row.created_ip ? String(row.created_ip) : null,
    userId: row.user_id ? String(row.user_id) : null,
    createdAt: String(row.created_at),
  };
}

export function incrementChallengeAttempts(id: string): void {
  db.prepare(
    "UPDATE verification_challenges SET attempt_count = attempt_count + 1 WHERE id = ?",
  ).run(id);
}

export function consumeChallenge(id: string): void {
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE verification_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL",
  ).run(now, id);
}

export function listUsersForAdmin(): Array<{
  id: string;
  username: string;
  displayName: string;
  role: TeamRole;
  active: boolean;
  phone: string | null;
  email: string | null;
  phoneVerifiedAt: string | null;
  emailVerifiedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}> {
  const rows = db
    .prepare(
      `SELECT id, username, display_name, role, active, phone, email,
              phone_verified_at, email_verified_at, created_at, last_login_at
       FROM users
       ORDER BY
         CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END,
         created_at`,
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as TeamRole,
    active: Number(row.active) === 1,
    phone: row.phone ? String(row.phone) : null,
    email: row.email ? String(row.email) : null,
    phoneVerifiedAt: row.phone_verified_at ? String(row.phone_verified_at) : null,
    emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
    createdAt: String(row.created_at),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  }));
}

export function setUserActive(userId: string, active: boolean): boolean {
  const now = new Date().toISOString();
  const result = db
    .prepare("UPDATE users SET active = ?, updated_at = ? WHERE id = ? AND role != 'owner'")
    .run(active ? 1 : 0, now, userId);
  return result.changes > 0;
}
