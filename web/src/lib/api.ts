/** Errors carry what the UI needs: status, the 2FA prompt and throttling waits. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly twoFactorRequired = false, readonly retryAfter = 0) {
    super(message)
  }
}

let csrf: string | null = null
const expiredListeners = new Set<() => void>()
export function setCsrf(token: string | null) { csrf = token }
/** Called when a signed-in request comes back 401 (session expired or revoked). */
export function onSessionExpired(listener: () => void) { expiredListeners.add(listener); return () => { expiredListeners.delete(listener) } }

type Options = { method?: "GET" | "POST"; body?: unknown; binary?: boolean }

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? "GET"
  const headers: Record<string, string> = { Accept: "application/json" }
  if (method !== "GET") {
    headers["X-Admin-Request"] = "1"
    if (csrf) headers["X-CSRF-Token"] = csrf
    headers["X-Request-ID"] = crypto.randomUUID()
  }
  let body: string | undefined
  if (options.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(options.body) }
  const response = await fetch(path, { method, headers, body, credentials: "same-origin", signal: AbortSignal.timeout(40000) })
  if (!response.ok) {
    const problem = await response.json().catch(() => ({ error: `Request failed (HTTP ${response.status}).` }))
    if (response.status === 401 && csrf) expiredListeners.forEach((l) => l())
    throw new ApiError(problem.error || `Request failed (HTTP ${response.status}).`, response.status, !!problem.twoFactorRequired, Math.max(0, Number(response.headers.get("Retry-After")) || 0))
  }
  if (options.binary) return (await response.blob()) as T
  return response.json() as Promise<T>
}

export function download(name: string, data: Blob | string) {
  const blob = typeof data === "string" ? new Blob([data], { type: "text/plain" }) : data
  const url = URL.createObjectURL(blob), a = document.createElement("a")
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
