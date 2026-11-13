import { render } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { vi } from "vitest"
import { App } from "@/App"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ConfirmProvider } from "@/components/confirm"
import { Toaster } from "@/components/toaster"

export type Call = { path: string; method: string; headers: Record<string, string>; body: unknown }
export type Handler = (path: string, init: RequestInit) => unknown | undefined

export const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } })

/** Stubs fetch with route handlers; unknown routes answer {ok:true}. Returns the recorded calls. */
export function mockApi(handler: Handler) {
  const calls: Call[] = []
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    calls.push({ path, method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const result = handler(path, init)
    if (result instanceof Response) return result
    return json(result ?? { ok: true })
  }))
  return calls
}

export async function renderApp(hash = "") {
  history.replaceState(null, "", `/${hash}`)
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}><TooltipProvider><Toaster><ConfirmProvider><App /></ConfirmProvider></Toaster></TooltipProvider></QueryClientProvider>,
  )
}
