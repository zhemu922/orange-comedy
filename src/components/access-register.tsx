"use client";

import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserPlus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function AccessRegister({
  configured,
  inviteRequired,
}: {
  configured: boolean;
  inviteRequired: boolean;
}) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [mockHint, setMockHint] = useState("");

  async function sendCode() {
    if (!configured || sendingCode || cooldown > 0) return;
    setSendingCode(true);
    setError("");
    setMockHint("");
    try {
      const response = await fetch("/api/auth/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, purpose: "register" }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        expiresInSeconds?: number;
        debugCode?: string;
      };
      if (!response.ok) throw new Error(result.error || "发送验证码失败。");
      if (result.debugCode) {
        setSmsCode(result.debugCode);
        setMockHint(`本地 mock 验证码：${result.debugCode}（已自动填入）`);
      }
      const seconds = 60;
      setCooldown(seconds);
      const timer = window.setInterval(() => {
        setCooldown((current) => {
          if (current <= 1) {
            window.clearInterval(timer);
            return 0;
          }
          return current - 1;
        });
      }, 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "发送验证码失败。");
    } finally {
      setSendingCode(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          displayName,
          phone,
          smsCode,
          password,
          confirmPassword,
          inviteCode: inviteRequired ? inviteCode : undefined,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "注册失败。");
      router.replace("/");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "注册失败。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="access-login-page">
      <section className="access-login-card access-register-card">
        <div className="access-login-icon">
          <UserPlus size={20} />
        </div>
        <span className="eyebrow">
          <ShieldCheck size={13} /> ORANGECOMEDY ACCOUNT
        </span>
        <h1>{configured ? "创建个人账号" : "先配置访问密码"}</h1>
        <p>
          {configured
            ? "注册需绑定手机号并完成短信验证。本地 mock 模式下点「获取验证码」后会自动填入验证码。"
            : "生产模式已默认锁定。请先配置 ORANGECOMEDY_ACCESS_PASSWORD。"}
        </p>
        {configured ? (
          <form onSubmit={submit}>
            <Label htmlFor="register-username">用户名</Label>
            <Input
              id="register-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              minLength={3}
              maxLength={32}
              required
              autoFocus
            />
            <Label htmlFor="register-display-name">显示名</Label>
            <Input
              id="register-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              autoComplete="nickname"
              required
            />
            <Label htmlFor="register-phone">手机号</Label>
            <div className="access-inline-fields">
              <Input
                id="register-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                inputMode="numeric"
                required
              />
              <Button
                type="button"
                variant="secondary"
                disabled={sendingCode || cooldown > 0 || phone.trim().length < 11}
                onClick={() => void sendCode()}
              >
                {cooldown > 0 ? `${cooldown}s` : sendingCode ? "发送中…" : "获取验证码"}
              </Button>
            </div>
            <Label htmlFor="register-sms-code">短信验证码</Label>
            <Input
              id="register-sms-code"
              value={smsCode}
              onChange={(event) => setSmsCode(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
            {mockHint && <p className="access-field-hint">{mockHint}</p>}
            {inviteRequired && (
              <>
                <Label htmlFor="register-invite">邀请码</Label>
                <Input
                  id="register-invite"
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  required
                />
              </>
            )}
            <Label htmlFor="register-password">密码</Label>
            <Input
              id="register-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <Label htmlFor="register-confirm-password">确认密码</Label>
            <Input
              id="register-confirm-password"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <label className="access-checkbox-row">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(event) => setShowPassword(event.target.checked)}
              />
              <span>显示密码</span>
            </label>
            <p className="access-field-hint">密码至少 8 位，须包含字母和数字。</p>
            {error && (
              <div className="access-login-error" role="alert">
                {error}
              </div>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "正在注册…" : "注册并进入"}
            </Button>
            <p className="access-switch-link">
              已有账号？<Link href="/login">去登录</Link>
            </p>
          </form>
        ) : (
          <div className="access-login-setup">
            <code>ORANGECOMEDY_ACCESS_PASSWORD=至少 12 位随机密码</code>
            <span>配置完成后即可开放自助注册。</span>
          </div>
        )}
      </section>
    </main>
  );
}
