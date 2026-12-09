"use client";

import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function AccessLogin({
  configured,
  nextPath,
  setupRequired,
  registrationEnabled,
}: {
  configured: boolean;
  nextPath: string;
  setupRequired: boolean;
  registrationEnabled: boolean;
}) {
  const router = useRouter();
  const [username, setUsername] = useState("owner");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "登录失败。");
      router.replace(nextPath);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登录失败。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="access-login-page">
      <section className="access-login-card">
        <div className="access-login-icon">
          <LockKeyhole size={20} />
        </div>
        <span className="eyebrow">
          <ShieldCheck size={13} /> ORANGECOMEDY ACCESS
        </span>
        <h1>{configured ? "登录创作空间" : "先配置访问密码"}</h1>
        <p>
          {configured
            ? "超管可直接登录，无需注册。默认账号 owner，密码与 .env.local 中的 ORANGECOMEDY_ACCESS_PASSWORD 相同；也可用已绑定手机号登录。"
            : "生产模式已默认锁定。请在服务端配置访问密码并重启应用。"}
        </p>
        {configured && (
          <div className="access-login-setup" role="note">
            <code>账号 owner</code>
            <span>
              密码见本地 .env.local（当前默认：orange-comedy-local-admin）。普通用户请走注册。
            </span>
          </div>
        )}
        {setupRequired && (
          <div className="access-login-error" role="alert">
            生产服务缺少访问密码配置，当前 API 已停止对外提供数据。
          </div>
        )}
        {configured ? (
          <form onSubmit={submit}>
            <Label htmlFor="access-username">账号</Label>
            <Input
              id="access-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="用户名或手机号"
              minLength={3}
              required
              autoFocus
            />
            <Label htmlFor="access-password">密码</Label>
            <Input
              id="access-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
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
            {error && (
              <div className="access-login-error" role="alert">
                {error}
              </div>
            )}
            <Button
              variant="default"
              size="default"
              type="submit"
              disabled={busy || password.length < 8 || username.trim().length < 3}
            >
              {busy ? "正在验证…" : "进入工作区"}
            </Button>
            {registrationEnabled && (
              <p className="access-switch-link">
                还没有账号？<Link href="/register">自助注册</Link>
              </p>
            )}
          </form>
        ) : (
          <div className="access-login-setup">
            <code>ORANGECOMEDY_ACCESS_PASSWORD=至少 12 位随机密码</code>
            <span>写入服务端环境变量或未提交的 .env.local，然后重启应用。将自动创建超管账号。</span>
          </div>
        )}
      </section>
    </main>
  );
}
