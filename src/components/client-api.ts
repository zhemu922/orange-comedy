export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
    kind?: string;
  };
  if (!response.ok) {
    const error = new Error(result.error || `请求失败 (${response.status})`) as Error & {
      code?: string;
      kind?: string;
    };
    error.code = typeof result.code === "string" ? result.code : undefined;
    error.kind = typeof result.kind === "string" ? result.kind : undefined;
    throw error;
  }
  return result;
}
