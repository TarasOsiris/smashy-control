import { onlineManager, useQuery, useQueryClient, type Query } from "@tanstack/react-query"
import { api } from "./api"
import type { App, AppsData, Change, CustomerEvent, Purchase, Release, ReleaseEvent } from "./applog"
import type { AiJob, AnalysisResult, CustomerData, CustomersData, TriageResult } from "./customers"
import type { Analytics } from "./health"
import type { AudienceData } from "./audience"
import type { BotLogsData, BotWebsiteData } from "./bot"
import type { AdsData, ReviewsData, WebsiteData, WebsiteOverview } from "./insights"
import type { AsoData, AsoOverview } from "./aso"
import type { CustomerSummary, Snooze } from "./portfolio"
import { notSession, useSession } from "./session"

export type Container = { uuid: string; name: string }
export type Resource = {
  uuid: string; name: string; status: string; bot: boolean; type: string; project: string; environment: string; url: string; description?: string
  containers: Container[]; canControl: boolean; dashboard: string | null; meta: { display_name: string; note: string; favorite: number }
}
export type Projects = { groups: { name: string; uuid: string }[]; resources: Resource[]; updatedAt: number; configured?: boolean }
export type Bot = {
  stats: Record<string, number>; players: number; ready: boolean; version: string; lastRefresh?: string; lastBackup?: string
  claims: { id: number; userLabel: string; playerName?: string; playerId?: string; created: number }[]
  feedback: { id: number; userLabel: string; text: string; created: number }[]
  profiles?: { chatId: number; playerName?: string; playerId?: string; userLabel?: string; approvedAt?: number }[]
  dailyUsage: { day: string; count: number }[]; usage: { event: string; count: number }[]; popular: { id?: string; name: string; followers: number }[]
}

/** The app log: apps, changes, releases and purchases, refreshed every minute while visible. */
export function useAppsData() {
  return useQuery({
    queryKey: ["apps"],
    refetchInterval: 60000,
    queryFn: async (): Promise<AppsData> => {
      const [apps, changes, releases, purchases] = await Promise.all([
        api<{ apps: App[]; platforms: string[]; imports: Record<string, number> }>("/api/apps"),
        api<{ changes: Change[] }>("/api/changes?limit=1500"),
        api<{ releases: Release[]; events: ReleaseEvent[] }>("/api/releases?limit=1500"),
        api<{ purchases: Purchase[]; customers?: CustomerEvent[]; renewals?: AppsData["renewals"]; usage?: AppsData["usage"]; sources?: AppsData["sources"] }>("/api/purchases"),
      ])
      return { apps: apps.apps, platforms: apps.platforms, imports: apps.imports ?? {}, changes: changes.changes, releases: releases.releases, events: releases.events, purchases: purchases.purchases, customers: purchases.customers ?? [], usage: purchases.usage, sources: purchases.sources, renewals: purchases.renewals }
    },
  })
}

/** PostHog usage per app version and day. It changes hourly and loads apart from the log, which never waits for it. */
export function useAnalytics() {
  return useQuery({ queryKey: ["analytics"], refetchInterval: 300000, queryFn: () => api<Analytics>("/api/analytics") })
}

/**
 * Every event that put one app's versions in front of users, back to its first release, newest first. The app log loads
 * the newest events of all apps, which can miss the first live day of a version.
 */
export function useLiveReleaseEvents(app: number) {
  // Releases change only with the store import, so a slow refresh is enough.
  return useQuery({ queryKey: ["live-release-events", app], refetchInterval: 1800000, queryFn: async () => (await api<{ events: ReleaseEvent[] }>(`/api/releases?app=${app}&live=1`)).events })
}

/** An app's active people and paying customers per day, platform and source (owner and admins only); they change hourly. */
export function useAudience(app: number) {
  return useQuery({ queryKey: ["audience", app], refetchInterval: 300000, queryFn: () => api<AudienceData>(`/api/audience?app=${app}`) })
}

/** Every app's paying, renewing and at-risk customers in brief, for the apps overview (owner and admins only). */
export function useCustomerSummary(enabled = true) {
  return useQuery({ queryKey: ["customers", "summary"], enabled, refetchInterval: 300000, queryFn: () => api<{ apps: CustomerSummary[] }>("/api/customers/summary") })
}
/** The "Needs attention" items the owner snoozed (owner and admins only). */
export function useSnoozes(enabled = true) {
  return useQuery({ queryKey: ["snoozes"], enabled, queryFn: () => api<{ snoozes: Snooze[] }>("/api/attention/snoozes") })
}
/** An app's customer portraits (owner only); they change hourly. */
export function useCustomers(app: number, enabled = true) {
  return useQuery({ queryKey: ["customers", app], enabled, refetchInterval: 300000, queryFn: () => api<CustomersData>(`/api/customers?app=${app}`) })
}
/** A Codex job's latest state; checked every few seconds while Codex writes it. */
export function useAiJob<R>(queryKey: unknown[], path: string, enabled = true) {
  return useQuery({ queryKey, enabled, queryFn: () => api<AiJob<R>>(path), refetchInterval: (q) => (q.state.data?.status === "queued" || q.state.data?.status === "running" ? 3000 : false) })
}
/** The customer's latest AI analysis. */
export const useCustomerAnalysis = (app: number, id: string) => useAiJob<AnalysisResult>(["analysis", app, id], `/api/customer/analysis?app=${app}&id=${encodeURIComponent(id)}`)
/** The latest reply draft to a review; `key` is `<store>:<review id>`. */
export const replyPath = (app: number, key: string) => `/api/review/reply?app=${app}&id=${encodeURIComponent(key)}`
/** The latest release notes Codex drafted for a version on its way. */
export const notesPath = (app: number, platform: string, version: string) => `/api/release/notes?app=${app}&platform=${platform}&version=${encodeURIComponent(version)}`
/** Codex's latest risk ranking of an app's testing queue. */
export const triagePath = (app: number) => `/api/testing/triage?app=${app}`
export const useTriage = (app: number, enabled = true) => useAiJob<TriageResult>(["triage", app], triagePath(app), enabled)
export function useCustomer(app: number, id: string | null) {
  return useQuery({ queryKey: ["customer", app, id], enabled: !!id, queryFn: () => api<CustomerData>(`/api/customer?app=${app}&id=${encodeURIComponent(id ?? "")}`) })
}

/** Store reviews and ratings (every app, or one); they change every few hours. */
export function useReviews(app?: number) {
  return useQuery({ queryKey: ["reviews", app ?? "all"], refetchInterval: 600000, queryFn: () => api<ReviewsData>(`/api/reviews${app ? `?app=${app}` : ""}`) })
}
/** Apple Ads spend of an app, joined with the customers it brought (owner only). */
export function useAds(app: number, enabled = true, days?: number) {
  // The import runs every 6 hours, so a few minutes stale is fine. Another window of the same app shows the last one while it loads.
  return useQuery({ queryKey: ["ads", app, days ?? "all"], enabled, staleTime: 300000, refetchInterval: 600000,
    placeholderData: (previous, query) => (query?.queryKey[1] === app ? previous : undefined),
    queryFn: () => api<AdsData>(`/api/ads?app=${app}${days ? `&days=${days}` : ""}`) })
}
/** GA4 landing page traffic overview across apps; updates hourly. */
export function useWebsiteOverview() {
  return useQuery({ queryKey: ["website", "all"], refetchInterval: 600000, queryFn: () => api<WebsiteOverview>("/api/website") })
}
/** Full GA4 landing page analytics for one app; updates hourly. */
export function useWebsite(app: number, enabled = true) {
  return useQuery({ queryKey: ["website", app], enabled, refetchInterval: 600000, queryFn: () => api<WebsiteData>(`/api/website?app=${app}`) })
}

/** Every app's Pumf.it markets in brief (verdict, headline, metrics); reports change weekly, imports run hourly. */
export function useAsoOverview() {
  return useQuery({ queryKey: ["aso", "all"], refetchInterval: 1800000, queryFn: () => api<AsoOverview>("/api/aso") })
}
/** One app's Pumf.it reports: the latest per market, with each market's report history. */
export function useAso(app: number, enabled = true) {
  return useQuery({ queryKey: ["aso", app], enabled, refetchInterval: 1800000, queryFn: () => api<AsoData>(`/api/aso?app=${app}`) })
}

/** Set by Refresh for exactly the projects fetch it starts, which then skips the server's ten-second discovery cache. */
let discover = false
export function useProjects(refetchInterval: number | false = false, enabled = true) {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["projects"], enabled: fullAccess && enabled, refetchInterval, queryFn: () => {
    const fresh = discover
    discover = false
    return api<Projects>(`/api/projects${fresh ? "?refresh=1" : ""}`)
  } })
}
export function useBot() {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["bot"], enabled: fullAccess, refetchInterval: 60000, queryFn: () => api<Bot>("/api/bot") })
}
export function useBotWebsite() {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["bot", "website"], enabled: fullAccess, refetchInterval: 600000, queryFn: () => api<BotWebsiteData>("/api/bot/website") })
}
export function useBotLogs(refetchInterval: number | false = false) {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["bot", "logs"], enabled: fullAccess, refetchInterval, queryFn: () => api<BotLogsData>("/api/bot/logs?lines=400") })
}
export function useFeature<T>(page: "operations" | "monitoring" | "backups", refetchInterval: number | false = false) {
  return useQuery({ queryKey: [page], refetchInterval, queryFn: () => api<T>(`/api/${page}`) })
}

/**
 * Reloads what the current page shows: the queries something on screen is using (the open customer's portrait, a tab's data,
 * the sidebar's apps), with forced Coolify discovery when projects are among them. Other pages reload when next opened.
 * Resolves once every reload has settled, with the messages of those that failed, or null when signing out cleared them.
 */
export function useRefreshPage() {
  const client = useQueryClient()
  return async () => {
    if (!onlineManager.isOnline()) throw new Error("You’re offline, so nothing was refreshed.")
    const isProjects = (q: Query) => q.queryKey[0] === "projects"
    const cache = client.getQueryCache(), queries = cache.findAll({ type: "active", predicate: notSession }), started = Date.now()
    // A projects request already on its way (even a first load, which a refetch would join) gives way to the forced one.
    if (queries.some(isProjects)) { await client.cancelQueries({ queryKey: ["projects"] }); discover = true }
    const reloads = client.refetchQueries({ type: "active", predicate: notSession })
    discover = false
    await reloads
    void client.invalidateQueries({ type: "inactive", predicate: notSession, refetchType: "none" })
    if (queries.some((q) => cache.get(q.queryHash) !== q)) return null
    return [...new Set(queries.filter((q) => q.state.error && q.state.errorUpdatedAt >= started).map((q) => (q.state.error as Error).message))]
  }
}

export const display = (r: Resource) => r.meta?.display_name || (r.bot ? "Table Tennis Bot" : r.name)
export const running = (r: Resource) => (r.status || "").startsWith("running")
export const attention = (r: Resource) => !running(r) || (r.status || "").includes("unhealthy")
export function domain(r: Resource) { try { return r.url ? new URL(r.url).host : r.type === "service" ? "Docker service" : "No public domain" } catch { return "No public domain" } }
export function statusLabel(r: Resource) {
  const s = r.status || "unknown"
  return s.includes("unhealthy") && running(r) ? "Unhealthy" : running(r) ? "Running" : s.startsWith("exited") || s.startsWith("stopped") ? "Stopped" : s.split(":")[0]
}
