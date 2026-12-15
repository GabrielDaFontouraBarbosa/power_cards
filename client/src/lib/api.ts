/** fetch com cookie de sessão que lança erro com a mensagem do servidor. */
export async function apiFetch<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(url, {
    credentials: "include",
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // resposta não-JSON (ex.: HTML de erro do proxy)
  }
  if (!res.ok) {
    const message = (data as { message?: string } | null)?.message || `Erro ${res.status}`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  return data as T;
}
