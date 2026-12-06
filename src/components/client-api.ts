export type ApiErrorFields = {
  error?: string;
  code?: string;
  kind?: string;
};

export function parseApiError(response: Response, body: unknown): Error & ApiErrorFields {
  const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const record = payload as ApiErrorFields;
  const error = new Error(
    typeof record.error === "string" && record.error
      ? record.error
      : `请求失败 (${response.status})`,
  ) as Error & ApiErrorFields;
  error.code = typeof record.code === "string" ? record.code : undefined;
  error.kind = typeof record.kind === "string" ? record.kind : undefined;
  return error;
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = (await response.json().catch(() => ({}))) as T & ApiErrorFields;
  if (!response.ok) throw parseApiError(response, result);
  return result;
}
