/**
 * The apps overview: one row of headline figures per app with studio totals, and the few things across all apps that
 * need the owner now (escalating crashes, low crash-free rates, customers about to lapse, stuck releases, revenue that
 * stopped, unanswered unhappy reviews).
 */
import { PLATFORMS, STORES, type App, type AppsData } from "./applog"
import { money } from "./format"
import { ISSUE_MIN_PEOPLE, MIN_PEOPLE, percentFine, plainVersion, type Analytics } from "./health"
import type { RiskReason } from "./customers"
import { ratingsFor, type Review, type ReviewsData, type WebsiteOverview } from "./insights"
import { href } from "./router"
import { appKpis, CRASH_FREE, forDays, isCrash, people, relativeChange, releaseChecklist, testingQueue, versionsOf, type Kpi, type RiskSummary } from "./versions"

const DAY = 86400000
/** A scheduled subscription boundary from the latest RevenueCat portrait. */
export type UpcomingSubscription = { customer: string; at: number; kind: "charge" | "expiration"; trial: boolean; product: string; store: string; country?: string; amountUsd?: number | null; priceSource?: "last_charge" | "product_price" | "regional_charge" | "other_store" | "" }
/** One app's customers in brief, from `/api/customers/summary` (owner and admins only), with its at-risk customers by reason, biggest first. */
export type CustomerSummary = RiskSummary & { appId: number; customers: number; paying: number; subscribedNow: number; inTrial: number; riskReasons?: RiskReason[]; upcoming?: UpcomingSubscription[] }

export type AppSummary = { app: App; kpis: Record<string, Kpi>; crash: Kpi | null; toTest: number; risk?: CustomerSummary }

/** Each app's headline figures, keyed as on its page, with its lowest crash-free rate and the changes left to test. */
export function appSummaries(data: AppsData, apps: App[], analytics?: Analytics, reviews?: ReviewsData, risk?: CustomerSummary[], now = Date.now(), website?: WebsiteOverview): AppSummary[] {
  return apps.map((app) => {
    const own = risk?.find((r) => r.appId === app.id)
    const web = website?.apps?.find((w) => w.appId === app.id)
    const kpis = Object.fromEntries(appKpis(data, app, analytics, ratingsFor(reviews, app.id), now, { reviews: reviews?.reviews?.filter((r) => r.appId === app.id), risk: own, website: web }).map((k) => [k.key, k]))
    const crash = Object.values(kpis).filter((k) => k.key.startsWith("crash-") && k.value !== null).sort((x, y) => x.value! - y.value!)[0] ?? null
    return { app, kpis, crash, toTest: testingQueue(data, app, "all", now).filter((i) => !i.change.marked).length, risk: own }
  })
}

/** Studio totals of the figures that add up across apps. */
export function totals(rows: AppSummary[]) {
  const sum = (key: string) => rows.reduce((n, r) => n + (r.kpis[key]?.value ?? 0), 0)
  const delta = (key: string) => rows.some((r) => r.kpis[key]?.delta != null) ? rows.reduce((n, r) => n + (r.kpis[key]?.delta ?? 0), 0) : null
  // Only apps with a comparison count towards the earlier figure, so an app without history doesn't water the change down.
  const before = (key: string) => rows.reduce((n, r) => n + (r.kpis[key]?.delta != null ? (r.kpis[key]!.value ?? 0) - r.kpis[key]!.delta! : 0), 0)
  const change = (key: string) => { const d = delta(key), b = before(key); return d === null ? null : relativeChange(b + d, b, "money") }
  return {
    mrr: sum("mrr"), mrrDelta: delta("mrr"), mrrChange: change("mrr"),
    revenue: sum("revenue"), revenueDelta: delta("revenue"), revenueChange: change("revenue"),
    actives: sum("actives"), users: sum("users"), website: sum("website"), issues: sum("issues"), toTest: rows.reduce((n, r) => n + r.toTest, 0),
    atRisk: rows.reduce((n, r) => n + (r.risk?.atRisk ?? 0), 0), atRiskMonthly: rows.reduce((n, r) => n + (r.risk?.atRiskMonthly ?? 0), 0),
  }
}

/** Something across the apps that needs the owner: what, how bad, and where to act on it. */
export type Attention = {
  key: string; appId: number; tone: "bad" | "warn"
  kind: "issue" | "crash" | "risk" | "release" | "revenue" | "reviews"
  text: string; detail?: string; href?: string; external?: boolean
  /** How bad it is now, higher is worse (people hit, customers at risk, ...): a snoozed item comes back when this grows clearly. */
  measure?: number
}
/** How far back unanswered one- and two-star reviews count. */
export const UNANSWERED_DAYS = 14
/** A one- or two-star review of the last [UNANSWERED_DAYS] days still without a reply. */
export const unanswered = (r: Review, now = Date.now()) => r.rating <= 2 && !r.responded && r.at >= now - UNANSWERED_DAYS * DAY
/** How much recurring revenue may fall in 30 days before it is called out. */
export const MRR_DROP = 0.2

/** What needs the owner now across the apps, the worst first, from the apps' summaries (their figures and customers at risk). */
export function attention(data: AppsData, summaries: AppSummary[], analytics?: Analytics, reviews?: Review[], now = Date.now()): Attention[] {
  const out: Attention[] = []
  for (const { app, kpis, risk: own } of summaries) {
    // Crashes and errors that are new this week or escalating and hit enough people to matter.
    const issues = (analytics?.issues ?? []).filter((i) => i.appId === app.id && i.users >= ISSUE_MIN_PEOPLE && i.lastSeen >= now - 7 * DAY && i.status !== "resolved" && i.status !== "ignored"
      && (i.firstSeen >= now - 7 * DAY || i.substatus === "escalating")).sort((x, y) => y.users - x.users).slice(0, 2)
    for (const i of issues) {
      const where = [PLATFORMS[i.platform] ?? i.platform, i.version && plainVersion(i.version)].filter(Boolean).join(" ")
      out.push({ key: `issue-${i.id}`, appId: app.id, kind: "issue", tone: isCrash(i) || i.users >= MIN_PEOPLE ? "bad" : "warn",
        text: `${isCrash(i) ? "Crash" : "Error"} ${i.substatus === "escalating" ? "escalating" : "new this week"}: ${i.title}`, detail: `${people(i.users)}${where ? ` on ${where}` : ""}`, href: i.url, external: true, measure: i.users })
    }
    for (const k of Object.values(kpis).filter((k) => k.key.startsWith("crash-") && k.value !== null && k.value < CRASH_FREE.bad))
      // The key names the version, so snoozing one version's rate never hides the next one's.
      out.push({ key: safeKey(`crash-${app.id}-${k.key}-${k.where}`), appId: app.id, kind: "crash", tone: "bad", text: `Only ${percentFine(k.value!)} of people crash-free on ${k.where}`, detail: k.note, href: k.href, external: true, measure: 1 - k.value! })
    if (own?.atRisk) out.push({ key: `risk-${app.id}`, appId: app.id, kind: "risk", tone: "warn", text: `${own.atRisk} ${own.atRisk === 1 ? "customer is" : "customers are"} about to stop paying`,
      detail: [`${money(own.atRiskMonthly, "USD")} a month at stake`, own.riskReasons?.map((r) => `${r.customers} ${r.reason}`).join(", ")].filter(Boolean).join(" · "), href: href("apps", { app: app.slug, tab: "customers", show: "risk" }), measure: own.atRisk })
    // The newest version on its way per platform, when its store entry waits on the owner; platforms on the same version and state share a row.
    const stuck = new Map<string, { platforms: string[]; version: string; state: string; since?: number; tone: "bad" | "warn"; build?: string }>()
    for (const p of app.platformKeys) {
      const v = versionsOf(data, app, p, undefined, 1)[0]
      if (!v || (v.stage !== "next" && v.stage !== "unreleased")) continue
      const steps = releaseChecklist(data, app, v, now, false), store = steps.find((s) => s.key === "store"), build = steps.find((s) => s.key === "build")
      if (!store || store.done || (store.tone !== "warn" && store.tone !== "bad")) continue
      // Platforms in the same state share a row, counting from the one that has been in it longest.
      const state = store.state ?? store.detail, key = `${v.version}|${state}`, row = stuck.get(key)
      if (row) { row.platforms.push(p); if (store.since != null) row.since = Math.min(row.since ?? store.since, store.since) }
      else stuck.set(key, { platforms: [p], version: v.version, state, since: store.since, tone: store.tone, build: build?.done ? build.detail : undefined })
    }
    // Keyed by version, platforms and store state, not by the days counted, so a snooze outlives the count but not a change of state.
    for (const s of stuck.values()) {
      const detail = s.since != null ? `${s.state} ${forDays(now - s.since)}` : s.state
      out.push({ key: safeKey(`release-${app.id}-${s.version}-${s.platforms.join("+")}-${s.state}`), appId: app.id, kind: "release", tone: s.tone, text: `${s.version} on ${s.platforms.map((p) => PLATFORMS[p] ?? p).join(" and ")}: ${detail.charAt(0).toLowerCase()}${detail.slice(1)}`,
        detail: s.build ? `${s.build} is ready` : undefined, href: href("apps", { app: app.slug, tab: "versions", platform: s.platforms[0] }) })
    }
    const { revenue, mrr } = kpis
    if (revenue && revenue.value === 0 && revenue.delta != null && revenue.delta < 0)
      out.push({ key: `revenue-${app.id}`, appId: app.id, kind: "revenue", tone: "warn", text: "No revenue in the last 7 days", detail: `${money(-revenue.delta, "USD")} the 7 days before`, href: href("apps", { app: app.slug, show: "purchases" }) })
    if (mrr?.change != null && mrr.change <= -MRR_DROP)
      out.push({ key: `mrr-${app.id}`, appId: app.id, kind: "revenue", tone: "warn", text: `Recurring revenue down ${Math.round(-mrr.change * 100)}% in 30 days`, detail: `${money(mrr.value ?? 0, "USD")} a month now`, href: href("apps", { app: app.slug, show: "purchases" }), measure: -mrr.change })
    const unhappy = (reviews ?? []).filter((r) => r.appId === app.id && unanswered(r, now))
    // The Reviews tab shows one store at a time: link to the store with most of them and name the split when both have some.
    const onPlay = unhappy.filter((r) => r.store === "play").length, onAppStore = unhappy.length - onPlay
    if (unhappy.length) out.push({ key: `reviews-${app.id}`, appId: app.id, kind: "reviews", tone: "warn", text: `${unhappy.length} unhappy ${unhappy.length === 1 ? "review" : "reviews"} without a reply`,
      detail: `1–2 stars in the last ${UNANSWERED_DAYS} days${onPlay && onAppStore ? ` · ${onAppStore} on ${STORES.app_store}, ${onPlay} on ${STORES.play}` : ""}`,
      href: href("apps", { app: app.slug, tab: "reviews", store: onPlay > onAppStore ? "play" : undefined, rating: "low" }), measure: unhappy.length })
  }
  const order = new Map(summaries.map((s, i) => [s.app.id, i]))
  return out.sort((x, y) => Number(y.tone === "bad") - Number(x.tone === "bad") || (order.get(x.appId) ?? 0) - (order.get(y.appId) ?? 0))
}

/** Attention keys travel to the server as snooze names: letters, digits and a few separators only. */
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9:._|+-]/g, "_").slice(0, 200)

/** A snoozed attention item, from `/api/attention/snoozes`: hidden until `until`, or until it gets clearly worse than `measure`. */
export type Snooze = { key: string; until: number; measure: number | null; by: string; created: number }
/** How much worse than when snoozed an item must get to come back early: a quarter. */
const WORSE = 1.25
const worse = (item: Attention, s: Snooze) => item.measure != null && s.measure != null && item.measure > s.measure && item.measure >= s.measure * WORSE

/** The items still showing, and the snoozed ones with their snoozes; a snoozed item that got clearly worse shows again. */
export function applySnoozes(items: Attention[], snoozes: Snooze[] = [], now = Date.now()) {
  const byKey = new Map(snoozes.filter((s) => s.until > now).map((s) => [s.key, s]))
  const shown: Attention[] = [], snoozed: { item: Attention; snooze: Snooze }[] = []
  for (const item of items) {
    const s = byKey.get(item.key)
    if (s && !worse(item, s)) snoozed.push({ item, snooze: s }); else shown.push(item)
  }
  return { shown, snoozed }
}
