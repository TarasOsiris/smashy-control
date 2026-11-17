import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "./api"
import type { App, AppsData, Change, CustomerEvent, Purchase, Release, ReleaseEvent } from "./applog"
import type { AiJob, AnalysisResult, CustomerData, CustomersData, NotesResult, ReplyResult, TriageResult } from "./customers"
import type { Analytics } from "./health"
import type { AdsData, ReviewsData } from "./insights"
import type { CustomerSummary, Snooze } from "./portfolio"
import { useSession } from "./session"

export type Container = { uuid: string; name: string }
export type Resource = {
  uuid: string; name: string; status: string; bot: boolean; type: string; project: string; environment: string; url: string; description?: string
  containers: Container[]; canControl: boolean; dashboard: string; meta: { display_name: string; note: string; favorite: number }
}
export type Projects = { groups: { name: string; uuid: string }[]; resources: Resource[]; updatedAt: number }
export type Bot = {
  stats: Record<string, number>; players: number; ready: boolean; version: string; lastRefresh?: string; lastBackup?: string
  claims: { id: number; userLabel: string; playerName?: string; playerId?: string; created: number }[]
  feedback: { id: number; userLabel: string; text: string; created: number }[]
  profiles?: { chatId: number; playerName?: string; playerId?: string; userLabel?: string }[]
  dailyUsage: { day: string; count: number }[]; usage: { event: string; count: number }[]; popular: { name: string; followers: number }[]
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
        api<{ purchases: Purchase[]; customers?: CustomerEvent[]; renewals?: AppsData["renewals"] }>("/api/purchases"),
      ])
      return { apps: apps.apps, platforms: apps.platforms, imports: apps.imports ?? {}, changes: changes.changes, releases: releases.releases, events: releases.events, purchases: purchases.purchases, customers: purchases.customers ?? [], renewals: purchases.renewals }
    },
  })
}

/** PostHog usage per app version and day. It changes hourly and loads apart from the log, which never waits for it. */
export function useAnalytics() {
  return useQuery({ queryKey: ["analytics"], refetchInterval: 300000, queryFn: () => api<Analytics>("/api/analytics") })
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
function useAiJob<R>(queryKey: unknown[], path: string, enabled = true) {
  return useQuery({ queryKey, enabled, queryFn: () => api<AiJob<R>>(path), refetchInterval: (q) => (q.state.data?.status === "queued" || q.state.data?.status === "running" ? 3000 : false) })
}
/** The customer's latest AI analysis. */
export const useCustomerAnalysis = (app: number, id: string) => useAiJob<AnalysisResult>(["analysis", app, id], `/api/customer/analysis?app=${app}&id=${encodeURIComponent(id)}`)
/** The latest reply draft to a review; `key` is `<store>:<review id>`. */
export const replyPath = (app: number, key: string) => `/api/review/reply?app=${app}&id=${encodeURIComponent(key)}`
export const useReviewReply = (app: number, key: string) => useAiJob<ReplyResult>(["reply", app, key], replyPath(app, key))
/** The latest release notes Codex drafted for a version on its way. */
export const notesPath = (app: number, platform: string, version: string) => `/api/release/notes?app=${app}&platform=${platform}&version=${encodeURIComponent(version)}`
export const useReleaseNotes = (app: number, platform: string, version: string) => useAiJob<NotesResult>(["notes", app, platform, version], notesPath(app, platform, version))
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
export function useAds(app: number, enabled = true) {
  return useQuery({ queryKey: ["ads", app], enabled, refetchInterval: 600000, queryFn: () => api<AdsData>(`/api/ads?app=${app}`) })
}

export function useProjects(refetchInterval: number | false = false, enabled = true) {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["projects"], enabled: fullAccess && enabled, refetchInterval, queryFn: () => api<Projects>("/api/projects") })
}
export function useBot() {
  const { fullAccess } = useSession()
  return useQuery({ queryKey: ["bot"], enabled: fullAccess, queryFn: () => api<Bot>("/api/bot") })
}
export function useFeature<T>(page: "operations" | "monitoring" | "backups", refetchInterval: number | false = false) {
  return useQuery({ queryKey: [page], refetchInterval, queryFn: () => api<T>(`/api/${page}`) })
}

/** Refresh forces Coolify discovery and reloads everything the current account can see. */
export function useRefreshAll() {
  const client = useQueryClient(), { fullAccess } = useSession()
  return async () => {
    if (fullAccess) client.setQueryData(["projects"], await api<Projects>("/api/projects?refresh=1").catch(() => client.getQueryData(["projects"])))
    await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "session" && q.queryKey[0] !== "projects" })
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
