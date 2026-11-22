"use client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, ShieldCheck } from "lucide-react";

export default function AccessLogin({
  configured,
  nextPath,
  setupRequired,
}: {
  configured: boolean;
  nextPath: string;
  setupRequired: boolean;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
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
        body: JSON.stringify({ password }),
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
            ? "此工作区仅供授权使用者访问。"
            : "生产模式已默认锁定。请在服务端配置访问密码并重启应用。"}
        </p>
        {setupRequired && (
          <div className="access-login-error" role="alert">
            生产服务缺少访问密码配置，当前 API 已停止对外提供数据。
          </div>
        )}
        {configured ? (
          <form onSubmit={submit}>
            <Label htmlFor="access-password">访问密码</Label>
            <Input
              id="access-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={12}
              required
              autoFocus
            />
            {error && (
              <div className="access-login-error" role="alert">
                {error}
              </div>
            )}
            <Button
              variant="default"
              size="default"
              type="submit"
              disabled={busy || password.length < 12}
            >
              {busy ? "正在验证…" : "进入工作区"}
            </Button>
          </form>
        ) : (
          <div className="access-login-setup">
            <code>ORANGECOMEDY_ACCESS_PASSWORD=至少 12 位随机密码</code>
            <span>写入服务端环境变量或未提交的 .env.local，然后重启应用。</span>
          </div>
        )}
      </section>
    </main>
  );
}
