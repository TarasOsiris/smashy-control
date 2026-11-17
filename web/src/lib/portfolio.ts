/**
 * The apps overview: one row of headline figures per app with studio totals, and the few things across all apps that
 * need the owner now (escalating crashes, low crash-free rates, customers about to lapse, stuck releases, revenue that
 * stopped, unanswered unhappy reviews).
 */
import { PLATFORMS, type App, type AppsData } from "./applog"
import { money } from "./format"
import { ISSUE_MIN_PEOPLE, plainVersion, type Analytics } from "./health"
import { ratingsFor, type Review, type ReviewsData } from "./insights"
import { href } from "./router"
import { appKpis, CRASH_FREE, isCrash, people, releaseChecklist, testingQueue, versionsOf, type Kpi, type RiskSummary } from "./versions"

const DAY = 86400000
/** One app's customers in brief, from `/api/customers/summary` (owner and admins only). */
export type CustomerSummary = RiskSummary & { appId: number; customers: number; paying: number; subscribedNow: number; inTrial: number }

export type AppSummary = { app: App; kpis: Record<string, Kpi>; crash: Kpi | null; toTest: number; risk?: CustomerSummary }

/** Each app's headline figures, keyed as on its page, with its lowest crash-free rate and the changes left to test. */
export function appSummaries(data: AppsData, apps: App[], analytics?: Analytics, reviews?: ReviewsData, risk?: CustomerSummary[], now = Date.now()): AppSummary[] {
  return apps.map((app) => {
    const own = risk?.find((r) => r.appId === app.id)
    const kpis = Object.fromEntries(appKpis(data, app, analytics, ratingsFor(reviews, app.id), now, { reviews: reviews?.reviews?.filter((r) => r.appId === app.id), risk: own }).map((k) => [k.key, k]))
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
  const change = (key: string) => { const d = delta(key), b = before(key); return d !== null && b >= 100 ? d / b : null }
  return {
    mrr: sum("mrr"), mrrDelta: delta("mrr"), mrrChange: change("mrr"),
    revenue: sum("revenue"), revenueDelta: delta("revenue"), revenueChange: change("revenue"),
    actives: sum("actives"), users: sum("users"), issues: sum("issues"), toTest: rows.reduce((n, r) => n + r.toTest, 0),
    atRisk: rows.reduce((n, r) => n + (r.risk?.atRisk ?? 0), 0), atRiskMonthly: rows.reduce((n, r) => n + (r.risk?.atRiskMonthly ?? 0), 0),
    hasRisk: rows.some((r) => r.risk),
  }
}

/** Something across the apps that needs the owner: what, how bad, and where to act on it. */
export type Attention = {
  key: string; appId: number; tone: "bad" | "warn"
  kind: "issue" | "crash" | "risk" | "release" | "revenue" | "reviews"
  text: string; detail?: string; href?: string; external?: boolean
}
/** How far back unanswered one- and two-star reviews count. */
export const UNANSWERED_DAYS = 14
/** How much recurring revenue may fall in 30 days before it is called out. */
export const MRR_DROP = 0.2

/** What needs the owner now across the apps, the worst first. */
export function attention(data: AppsData, apps: App[], analytics?: Analytics, reviews?: Review[], risk?: CustomerSummary[], now = Date.now()): Attention[] {
  const out: Attention[] = []
  for (const app of apps) {
    // Crashes and errors that are new this week or escalating and hit enough people to matter.
    const issues = (analytics?.issues ?? []).filter((i) => i.appId === app.id && i.users >= ISSUE_MIN_PEOPLE && i.lastSeen >= now - 7 * DAY && i.status !== "resolved" && i.status !== "ignored"
      && (i.firstSeen >= now - 7 * DAY || i.substatus === "escalating")).sort((x, y) => y.users - x.users).slice(0, 2)
    for (const i of issues) {
      const where = [PLATFORMS[i.platform] ?? i.platform, i.version && plainVersion(i.version)].filter(Boolean).join(" ")
      out.push({ key: `issue-${i.id}`, appId: app.id, kind: "issue", tone: isCrash(i) || i.users >= 20 ? "bad" : "warn",
        text: `${isCrash(i) ? "Crash" : "Error"} ${i.substatus === "escalating" ? "escalating" : "new this week"}: ${i.title}`, detail: `${people(i.users)}${where ? ` on ${where}` : ""}`, href: i.url, external: true })
    }
    const kpis = appKpis(data, app, analytics, [], now)
    for (const k of kpis.filter((k) => k.key.startsWith("crash-") && k.value !== null && k.value < CRASH_FREE.bad))
      out.push({ key: `crash-${app.id}-${k.key}`, appId: app.id, kind: "crash", tone: "bad", text: `Only ${(k.value! * 100).toFixed(1)}% of people crash-free on ${k.label.replace("Crash-free, ", "")}`, detail: k.note, href: k.href, external: true })
    const own = risk?.find((r) => r.appId === app.id)
    if (own?.atRisk) out.push({ key: `risk-${app.id}`, appId: app.id, kind: "risk", tone: "warn", text: `${own.atRisk} ${own.atRisk === 1 ? "customer is" : "customers are"} about to stop paying`, detail: `${money(own.atRiskMonthly, "USD")} a month at stake`, href: href("apps", { app: app.slug, tab: "customers", show: "risk" }) })
    // The newest version on its way per platform, when its store entry waits on the owner; platforms on the same version and state share a row.
    const stuck = new Map<string, { platforms: string[]; version: string; detail: string; tone: "bad" | "warn"; build?: string }>()
    for (const p of app.platformKeys) {
      const v = versionsOf(data, app, p, undefined, 1)[0]
      if (!v || (v.stage !== "next" && v.stage !== "unreleased")) continue
      const steps = releaseChecklist(data, app, v, now), store = steps.find((s) => s.key === "store"), build = steps.find((s) => s.key === "build")
      if (!store || store.done || (store.tone !== "warn" && store.tone !== "bad")) continue
      const key = `${v.version}|${store.detail}`, row = stuck.get(key)
      if (row) row.platforms.push(p); else stuck.set(key, { platforms: [p], version: v.version, detail: store.detail, tone: store.tone, build: build?.done ? build.detail : undefined })
    }
    for (const [key, s] of stuck) out.push({ key: `release-${app.id}-${key}`, appId: app.id, kind: "release", tone: s.tone, text: `${s.version} on ${s.platforms.map((p) => PLATFORMS[p] ?? p).join(" and ")}: ${s.detail.charAt(0).toLowerCase()}${s.detail.slice(1)}`,
      detail: s.build ? `${s.build} is ready` : undefined, href: href("apps", { app: app.slug, tab: "versions", platform: s.platforms[0] }) })
    const revenue = kpis.find((k) => k.key === "revenue"), mrr = kpis.find((k) => k.key === "mrr")
    if (revenue && revenue.value === 0 && revenue.delta != null && revenue.delta < 0)
      out.push({ key: `revenue-${app.id}`, appId: app.id, kind: "revenue", tone: "warn", text: "No revenue in the last 7 days", detail: `${money(-revenue.delta, "USD")} the 7 days before`, href: href("apps", { app: app.slug, show: "purchases" }) })
    if (mrr?.change != null && mrr.change <= -MRR_DROP)
      out.push({ key: `mrr-${app.id}`, appId: app.id, kind: "revenue", tone: "warn", text: `Recurring revenue down ${Math.round(-mrr.change * 100)}% in 30 days`, detail: `${money(mrr.value ?? 0, "USD")} a month now`, href: href("apps", { app: app.slug, show: "purchases" }) })
    const unhappy = (reviews ?? []).filter((r) => r.appId === app.id && r.rating <= 2 && !r.responded && r.at >= now - UNANSWERED_DAYS * DAY)
    if (unhappy.length) out.push({ key: `reviews-${app.id}`, appId: app.id, kind: "reviews", tone: "warn", text: `${unhappy.length} unhappy ${unhappy.length === 1 ? "review" : "reviews"} without a reply`, detail: `1–2 stars in the last ${UNANSWERED_DAYS} days`, href: href("apps", { app: app.slug, tab: "reviews", rating: "low" }) })
  }
  const order = new Map(apps.map((a, i) => [a.id, i]))
  return out.sort((x, y) => Number(y.tone === "bad") - Number(x.tone === "bad") || (order.get(x.appId) ?? 0) - (order.get(y.appId) ?? 0))
}
