"use client";

import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";

type AdminUser = {
  id: string;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
  phoneMasked: string | null;
  emailMasked: string | null;
  phoneVerified: boolean;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadUsers() {
    setError("");
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const result = (await response.json().catch(() => ({}))) as {
        users?: AdminUser[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || "无法加载用户列表。");
      setUsers(result.users ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法加载用户列表。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/users", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as {
          users?: AdminUser[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "无法加载用户列表。");
        if (!cancelled) {
          setUsers(result.users ?? []);
          setError("");
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "无法加载用户列表。");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleActive(user: AdminUser) {
    setBusyId(user.id);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !user.active }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "更新失败。");
      await loadUsers();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "更新失败。");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="settings-page admin-users-page">
      <header className="settings-page-header">
        <h1>用户管理</h1>
        <p>超管可查看注册用户并启停账号。加额能力在额度批次继续完善。</p>
      </header>

      {error && (
        <div className="access-login-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p>正在加载…</p>
      ) : (
        <div className="admin-users-table-wrap">
          <table className="admin-users-table">
            <thead>
              <tr>
                <th>用户</th>
                <th>角色</th>
                <th>手机</th>
                <th>邮箱</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div className="admin-user-name">
                      <strong>{user.displayName}</strong>
                      <span>{user.username}</span>
                    </div>
                  </td>
                  <td>{user.role === "owner" ? "超管" : user.role}</td>
                  <td>{user.phoneMasked ?? "—"}</td>
                  <td>{user.emailMasked ?? "—"}</td>
                  <td>{user.active ? "启用" : "停用"}</td>
                  <td>
                    {user.role === "owner" ? (
                      "—"
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busyId === user.id}
                        onClick={() => void toggleActive(user)}
                      >
                        {user.active ? "停用" : "启用"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
