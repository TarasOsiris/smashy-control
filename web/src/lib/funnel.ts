/**
 * The way from opening the app to renewing, over the last 90 days: PostHog's people, paywall views and purchases, then
 * RevenueCat's new customers, trials, trial conversions, new paid subscriptions and renewals, and what Apple Ads spent
 * against what the customers it brought paid.
 */
import type { App, AppsData, Purchase } from "./applog"
import type { Analytics } from "./health"
import type { AdsData } from "./insights"

const DAY = 86400000
export const FUNNEL_DAYS = 90
/** RevenueCat's daily figures beyond the basic ones, when the purchases import carries them. */
type Daily = Purchase & { trialConversions?: number | null; completedTrials?: number | null; newCustomers?: number | null }

export type Funnel = {
  /** PostHog over 90 days, platforms added up; null when the app sends no paywall event. */
  app: { people: number; paywall: number; bought: number } | null
  subscriptions: { newCustomers: number | null; trials: number; completedTrials: number | null; trialConversions: number | null; newPaid: number; renewals: number; refunds: number } | null
  ads: { since: string; spend: number; currency: string; revenue: number; trials: number; paying: number; roas: number | null } | null
}

export function funnel(data: AppsData, app: App, analytics?: Analytics, ads?: AdsData, now = Date.now()): Funnel {
  const totals = (analytics?.versions ?? []).filter((v) => v.appId === app.id && v.version === "")
  const people = totals.reduce((n, v) => n + v.users, 0), paywall = totals.reduce((n, v) => n + (v.events.$paywall?.[1] ?? 0), 0), bought = totals.reduce((n, v) => n + (v.events.$purchase?.[1] ?? 0), 0)
  const from = new Date(now - FUNNEL_DAYS * DAY).toISOString().slice(0, 10)
  const rows = (data.purchases as Daily[]).filter((p) => p.appId === app.id && p.day > from)
  const sum = (key: keyof Daily) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0)
  const known = (key: keyof Daily) => (rows.some((r) => r[key] != null) ? sum(key) : null)
  const since = now - FUNNEL_DAYS * DAY, events = data.customers.filter((c) => c.appId === app.id && c.at >= since)
  const spend = ads?.campaigns?.reduce((n, c) => n + c.spend, 0) ?? 0, revenue = ads?.campaigns?.reduce((n, c) => n + c.revenue, 0) ?? 0
  return {
    app: paywall > 0 ? { people, paywall, bought } : null,
    subscriptions: rows.length ? { newCustomers: known("newCustomers"), trials: sum("trials"), completedTrials: known("completedTrials"), trialConversions: known("trialConversions"), newPaid: sum("subscriptions"), renewals: events.filter((e) => e.kind === "renewal").length, refunds: sum("refunds") } : null,
    ads: ads?.since && ads.campaigns?.length ? { since: ads.since, spend, currency: ads.currency, revenue, trials: ads.campaigns.reduce((n, c) => n + c.trials, 0), paying: ads.campaigns.reduce((n, c) => n + c.paying, 0), roas: spend > 0 && ads.currency === "USD" ? revenue / spend : null } : null,
  }
}

/** "37%" of a whole, or null when there is nothing to divide by. */
export const shareOf = (part: number, whole: number | null) => (whole ? part / whole : null)
