/**
 * The way from opening the app to renewing, over the last 90 days: PostHog's people, paywall views and purchases, then
 * RevenueCat's new customers, trials, trial conversions, new paid subscriptions and renewals, and what Apple Ads spent
 * against what the customers it brought paid.
 */
import type { App, AppsData, Purchase } from "./applog"
import type { Analytics } from "./health"
import { storeClickTotals, type AdsData, type WebsiteSummaryRow } from "./insights"
import { utcDay } from "./customers"

const DAY = 86400000
export const FUNNEL_DAYS = 90
/** RevenueCat's daily figures beyond the basic ones, when the purchases import carries them. */
type Daily = Purchase & { trialConversions?: number | null; completedTrials?: number | null; newCustomers?: number | null }

export type Funnel = {
  /** GA4 landing page over 90 days, when connected. */
  website?: { visitors: number; sessions: number; engagedSessions: number; storeClicks: number; storeClickUsers: number }
  /** PostHog over 90 days, platforms added up; null when the app sends no paywall event. */
  app: { people: number; paywall: number; bought: number } | null
  /** `renewals` is null when the server sent no count. */
  subscriptions: { newCustomers: number | null; trials: number; completedTrials: number | null; trialConversions: number | null; newPaid: number; renewals: number | null; refunds: number } | null
  ads: { since: string; spend: number; currency: string; revenue: number; trials: number; paying: number; roas: number | null } | null
}

export function funnel(data: AppsData, app: App, analytics?: Analytics, ads?: AdsData, now = Date.now(), website?: WebsiteSummaryRow): Funnel {
  const totals = (analytics?.versions ?? []).filter((v) => v.appId === app.id && v.version === "")
  const people = totals.reduce((n, v) => n + v.users, 0), paywall = totals.reduce((n, v) => n + (v.events.$paywall?.[1] ?? 0), 0), bought = totals.reduce((n, v) => n + (v.events.$purchase?.[1] ?? 0), 0)
  const since = now - FUNNEL_DAYS * DAY, from = utcDay(since)
  const rows = (data.purchases as Daily[]).filter((p) => p.appId === app.id && p.day > from)
  const sum = (key: keyof Daily) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0)
  const known = (key: keyof Daily) => (rows.some((r) => r[key] != null) ? sum(key) : null)
  const ad = (key: "spend" | "revenue" | "trials" | "paying") => ads?.campaigns?.reduce((n, c) => n + c[key], 0) ?? 0
  const spend = ad("spend"), revenue = ad("revenue")
  const w90 = website?.updated ? website.summary?.["90d"] : undefined
  const webClicks = w90 ? storeClickTotals(website?.clicks?.["90d"], app) : null
  const out: Funnel = {
    app: paywall > 0 ? { people, paywall, bought } : null,
    subscriptions: rows.length ? { newCustomers: known("newCustomers"), trials: sum("trials"), completedTrials: known("completedTrials"), trialConversions: known("trialConversions"), newPaid: sum("subscriptions"), renewals: data.renewals ? data.renewals.find((r) => r.appId === app.id)?.count ?? 0 : null, refunds: sum("refunds") } : null,
    ads: ads?.since && ads.campaigns?.length ? { since: ads.since, spend, currency: ads.currency, revenue, trials: ad("trials"), paying: ad("paying"), roas: spend > 0 && ads.currency === "USD" ? revenue / spend : null } : null,
  }
  if (w90 && w90.users > 0) out.website = { visitors: w90.users, sessions: w90.sessions, engagedSessions: w90.engagedSessions, storeClicks: webClicks?.clicks ?? 0, storeClickUsers: webClicks?.users ?? 0 }
  return out
}

/** "37%", "3.6%", "150%": one decimal under 10% so small conversions stay readable; shares can pass 100% (trials from older users). */
export const sharePercent = (r: number) => (r > 0 && r < 0.1 ? `${(r * 100).toFixed(1)}%` : `${Math.round(r * 100)}%`)

/** "37%" of a whole, or null when there is nothing to divide by. */
export const shareOf = (part: number, whole: number | null) => (whole ? part / whole : null)
