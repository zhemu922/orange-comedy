/** Shared password strength rules for registration and password changes. */

export function assertPasswordStrength(password: string): string | null {
  if (!password) return "请输入密码。";
  if (password.length < 8) return "密码至少 8 个字符。";
  if (password.length > 128) return "密码过长。";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "密码须同时包含字母和数字。";
  }
  return null;
}

export function passwordsMatch(password: string, confirmPassword: string): boolean {
  return password === confirmPassword;
}
