import { useSyncExternalStore } from "react"

/** Hash routes keep the existing URLs (#apps?app=captions-bro, #overview, #settings, …). */
export type Route = { page: string; params: URLSearchParams }

function read(): Route {
  const [page, query = ""] = location.hash.slice(1).split("?")
  return { page: page || "apps", params: new URLSearchParams(query) }
}
let current = read()
const listeners = new Set<() => void>()
window.addEventListener("hashchange", () => { current = read(); listeners.forEach((l) => l()) })

export function useRoute(): Route {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => current)
}

export function href(page: string, params: Record<string, string | undefined | null> = {}) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v)
  return `#${page}${p.size ? `?${p}` : ""}`
}

export function navigate(target: string, replace = false) {
  if (replace) { history.replaceState(null, "", target); current = read(); listeners.forEach((l) => l()) }
  else location.hash = target
}

/** Reads a single-use token (#setup=… / #invite=…) and removes it from the address bar at once. */
export function takeToken(name: string, storageKey: string): string | null {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get(name)
  try {
    if (fromHash) { sessionStorage.setItem(storageKey, fromHash); history.replaceState(null, "", location.pathname); current = read() }
    return fromHash || sessionStorage.getItem(storageKey)
  } catch { return fromHash }
}
export function forgetToken(storageKey: string) { try { sessionStorage.removeItem(storageKey) } catch { /* storage unavailable */ } }

type Changes = Record<string, string | null | undefined>
/** The current page's address with some query parameters changed; empty values are removed. */
export function hrefWith(changes: Changes, route: Route = current) {
  const p = new URLSearchParams(route.params)
  for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k)
  return `#${route.page}${p.size ? `?${p}` : ""}`
}

/** Changes some query parameters of the current page in place, without a new history entry. */
export function setParams(changes: Changes) { navigate(hrefWith(changes), true) }

/**
 * A piece of view state (a tab, filter, sort or search) kept in the address, so a copied link reopens the same view.
 * The fallback value stays out of the address; anything not in `allowed` reads as the fallback.
 */
export function useParam<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (value: T) => void] {
  const raw = useRoute().params.get(key)
  const value = raw !== null && raw !== "" && (!allowed || allowed.includes(raw as T)) ? (raw as T) : fallback
  return [value, (next) => setParams({ [key]: next === fallback ? null : next })]
}
