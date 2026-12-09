"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState, type FormEvent } from "react";

type ProfileResponse = {
  user?: {
    username: string;
    displayName: string;
    role: string;
    phoneMasked: string | null;
    emailMasked: string | null;
    phoneVerified: boolean;
    emailVerified: boolean;
    isSuperAdmin: boolean;
  };
  error?: string;
};

export function AccountProfilePage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<ProfileResponse["user"] | null>(null);
  const [email, setEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [phone, setPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadProfile() {
    setError("");
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const result = (await response.json().catch(() => ({}))) as ProfileResponse;
      if (!response.ok) throw new Error(result.error || "无法加载个人资料。");
      setProfile(result.user ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法加载个人资料。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as ProfileResponse;
        if (!response.ok) throw new Error(result.error || "无法加载个人资料。");
        if (!cancelled) {
          setProfile(result.user ?? null);
          setError("");
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "无法加载个人资料。");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function sendEmailCode() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/account/email/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        debugCode?: string;
      };
      if (!response.ok) throw new Error(result.error || "发送失败。");
      if (result.debugCode) {
        setEmailCode(result.debugCode);
        setMessage(`本地 mock 验证码：${result.debugCode}（已自动填入）`);
      } else {
        setMessage("验证码已发送。");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "发送失败。");
    } finally {
      setBusy(false);
    }
  }

  async function bindEmail(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/account/email/bind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: emailCode }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "绑定失败。");
      setMessage("邮箱绑定成功。");
      setEmailCode("");
      await loadProfile();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "绑定失败。");
    } finally {
      setBusy(false);
    }
  }

  async function sendPhoneCode() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/auth/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, purpose: "rebind_phone" }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        debugCode?: string;
      };
      if (!response.ok) throw new Error(result.error || "发送失败。");
      if (result.debugCode) {
        setSmsCode(result.debugCode);
        setMessage(`本地 mock 验证码：${result.debugCode}（已自动填入）`);
      } else {
        setMessage("短信验证码已发送。");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "发送失败。");
    } finally {
      setBusy(false);
    }
  }

  async function rebindPhone(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/account/phone/rebind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, smsCode }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "换绑失败。");
      setMessage("手机号更新成功。");
      setSmsCode("");
      await loadProfile();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "换绑失败。");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="settings-page">
        <p>正在加载个人资料…</p>
      </div>
    );
  }

  return (
    <div className="settings-page account-profile-page">
      <header className="settings-page-header">
        <h1>账号设置</h1>
        <p>查看账号信息，绑定邮箱或更换手机号。</p>
      </header>

      {error && (
        <div className="access-login-error" role="alert">
          {error}
        </div>
      )}
      {message && <p className="account-profile-message">{message}</p>}

      {profile && (
        <section className="account-profile-card">
          <h2>账号信息</h2>
          <dl className="account-profile-meta">
            <div>
              <dt>用户名</dt>
              <dd>{profile.username}</dd>
            </div>
            <div>
              <dt>显示名</dt>
              <dd>{profile.displayName}</dd>
            </div>
            <div>
              <dt>角色</dt>
              <dd>{profile.isSuperAdmin ? "超管" : profile.role}</dd>
            </div>
            <div>
              <dt>手机</dt>
              <dd>
                {profile.phoneMasked ?? "未绑定"}
                {profile.phoneVerified ? " · 已验证" : ""}
              </dd>
            </div>
            <div>
              <dt>邮箱</dt>
              <dd>
                {profile.emailMasked ?? "未绑定"}
                {profile.emailVerified ? " · 已验证" : ""}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="account-profile-card">
        <h2>绑定邮箱</h2>
        <form className="account-profile-form" onSubmit={bindEmail}>
          <Label htmlFor="profile-email">邮箱</Label>
          <div className="access-inline-fields">
            <Input
              id="profile-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void sendEmailCode()}
            >
              发送验证码
            </Button>
          </div>
          <Label htmlFor="profile-email-code">验证码</Label>
          <Input
            id="profile-email-code"
            value={emailCode}
            onChange={(event) => setEmailCode(event.target.value)}
            required
          />
          <Button type="submit" disabled={busy}>
            确认绑定
          </Button>
        </form>
      </section>

      <section className="account-profile-card">
        <h2>更换手机号</h2>
        <form className="account-profile-form" onSubmit={rebindPhone}>
          <Label htmlFor="profile-phone">新手机号</Label>
          <div className="access-inline-fields">
            <Input
              id="profile-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
            />
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void sendPhoneCode()}
            >
              发送验证码
            </Button>
          </div>
          <Label htmlFor="profile-sms-code">短信验证码</Label>
          <Input
            id="profile-sms-code"
            value={smsCode}
            onChange={(event) => setSmsCode(event.target.value)}
            required
          />
          <Button type="submit" disabled={busy}>
            确认换绑
          </Button>
        </form>
      </section>
    </div>
  );
}
