import { IN_PROGRESS, isProduction, liveVersion, markable, NEEDS_OWNER, PASSIVE, platformsOf, PLATFORMS, splitGuide, statusLabel, statusSince, statusTone, STORES, SUBMITTED, TRACKS, type App, type AppsData, type Change, type Purchase, type Release, type ReleaseEvent, type TestGuide } from "./applog"
import { compareVersions, ISSUE_MIN_PEOPLE, percentFine, plainVersion, releaseHealth, type Analytics, type Issue, type ReleaseHealth } from "./health"
import { money, number, plural } from "./format"
import { websiteDays, withoutAutomated, type Review, type WebsiteSummaryRow } from "./insights"
import { href } from "./router"
import { RISKS, SENTRY_ORG, utcDay, type Risk, type TriageResult } from "./customers"

const DAY = 86400000
/** A change touches a platform when it is tagged with it, or tagged with nothing (shared code). */
const touches = (c: Change, platform: string) => { const p = platformsOf(c); return !p.length || p.includes(platform) }

/** Everything about one version on one platform: its store entries and history, what went into it, and how it is doing. */
export type VersionInfo = {
  platform: string; version: string
  /** When its first build or store entry appeared. */
  first: number
  releases: Release[]
  /** Status changes, newest first; first-import records without a real date are left out. */
  events: ReleaseEvent[]
  /**
   * Commits on the platform after the previous version's first build and up to this version's, newest first. Builds come
   * from the default branch, so commit time is a fair guide to which build carries a commit, but only that.
   */
  changes: Change[]
  previous: string | null
  live: boolean
  /** Where the version stands against production: the live one, newer ones on their way, older ones, or none released yet. */
  stage: "live" | "next" | "older" | "unreleased"
  /** For the live version: the store entry that is live, since when, and the build that shipped. */
  liveRelease: Release | null
  liveSince: { at: number; approximate: boolean } | null
  shippedBuild: string | null
  health: ReleaseHealth | null
}

/**
 * A newer-numbered version with no store activity (an entry or a status change) in the month before the live release
 * appeared was left behind (a build number once used as the version, an old rejected submission), not next. A version
 * still being prepared, reviewed or rolled out never is, however long it has waited.
 */
export const ABANDONED_DAYS = 30
export function abandoned(entries: Release[], events: Pick<ReleaseEvent, "releaseId" | "at" | "status">[], live: Pick<Release, "created">) {
  if (entries.some((r) => IN_PROGRESS.has(r.status.split(" ")[0]))) return false
  const ids = new Set(entries.map((r) => r.id))
  const last = Math.max(...entries.map((r) => r.created), ...events.filter((e) => ids.has(e.releaseId) && !PASSIVE.has(e.status.split(" ")[0])).map((e) => e.at))
  return last < live.created - ABANDONED_DAYS * DAY
}

/** A platform's versions, newest first, from the store imports. */
/** The newest `limit` versions, or more to reach back to the version `until` when it is older. */
export function versionsOf(data: AppsData, app: App, platform: string, analytics?: Analytics, limit = 12, until?: string | null): VersionInfo[] {
  const groups = new Map<string, Release[]>()
  for (const r of data.releases) {
    if (r.appId !== app.id || r.platform !== platform) continue
    const v = plainVersion(r.version)
    if (v) groups.set(v, [...(groups.get(v) ?? []), r])
  }
  const live = liveVersion(data, app, platform)
  // Versions left behind (a stray higher number from long ago) go to the end, so the newest real version leads.
  const numeric = [...groups.keys()].sort((a, b) => compareVersions(b, a))
  const leftBehind = new Set(live ? numeric.filter((v) => compareVersions(v, plainVersion(live.version)) > 0 && abandoned(groups.get(v)!, data.events, live)) : [])
  const left = (v: string) => leftBehind.has(v), real = numeric.filter((v) => !left(v))
  const order = [...real, ...numeric.filter(left)]
  const first = (v: string) => Math.min(...groups.get(v)!.map((r) => r.created))
  const changes = data.changes.filter((c) => c.appId === app.id && touches(c, platform))
  return order.slice(0, Math.max(limit, until ? order.indexOf(until) + 1 : 0)).map((v) => {
    // The version before is the next lower real one, so a left-behind version never shapes another's commit window
    // (and gets none itself: its neighbours by number came long after it).
    const previous = left(v) ? null : real.find((x) => compareVersions(x, v) < 0) ?? null, start = first(v)
    // The oldest known version gets the two months before it, not the whole history; a left-behind one gets none.
    const from = left(v) ? start : previous ? first(previous) : start - 60 * DAY
    const isLive = !!live && plainVersion(live.version) === v
    const stage: VersionInfo["stage"] = !live ? "unreleased" : isLive ? "live" : compareVersions(v, plainVersion(live.version)) > 0 && !left(v) ? "next" : "older"
    // When the live entry reached its live status (its first such event), and which build shipped: Play names it, elsewhere the newest build of the version.
    const went = isLive ? data.events.filter((e) => e.releaseId === live!.id && isProduction(e)).sort((x, y) => x.at - y.at)[0] : undefined
    const builds = groups.get(v)!.filter((r) => r.store === "testflight" || r.store === "direct").sort((x, y) => y.created - x.created)
    return {
      platform, version: v, first: start, previous, stage,
      liveRelease: isLive ? live! : null,
      liveSince: isLive ? (went ? { at: went.at, approximate: went.dated !== 1 } : { at: live!.created, approximate: true }) : null,
      shippedBuild: isLive ? (live!.store === "play" ? live!.build : builds[0]?.build ?? live!.build) || null : null,
      releases: [...groups.get(v)!].sort((x, y) => y.created - x.created),
      events: data.events.filter((e) => e.appId === app.id && e.platform === platform && plainVersion(e.version) === v && !e.baseline).sort((x, y) => y.at - x.at),
      changes: changes.filter((c) => c.at > from && c.at <= start).sort((x, y) => y.at - x.at),
      live: !!live && plainVersion(live.version) === v,
      health: releaseHealth(analytics, app.id, [platform], v),
    }
  })
}

/** "TestFlight 1.12 (171)", "Internal testing 1.12 (45)", "Direct download 1.13". */
export function buildLabel(r: Release) {
  const where = r.store === "play" ? TRACKS[r.track] ?? r.track ?? "Google Play" : STORES[r.store] ?? r.store
  return `${where} ${plainVersion(r.version) || r.version}${r.build ? ` (${r.build})` : ""}`
}

/** A release's build codes: Google Play lists several ("28,29", an older code kept beside the new one), the other stores one. */
const buildCodes = (r: Release) => r.build.split(",").map((c) => c.trim()).filter(Boolean)
/** The build a release ships: its highest code, since build codes only grow. */
const newestCode = (r: Release) => buildCodes(r).sort((a, b) => (Number(b) || -1) - (Number(a) || -1))[0]
export type ProductionCut = { platform: string; release: Release; version: string; at: number }
/**
 * Where a platform's production stands: the release live in its store and when the build that shipped was made. Changes
 * made after that are not in production yet, so they are what testers check. The shipped build is the newest TestFlight
 * (or direct-download) build of the live version, or for Google Play the first sighting of the release's newest code;
 * without one, when the store entry appeared.
 */
export function productionCut(data: AppsData, app: App, platform: string): ProductionCut | null {
  const live = liveVersion(data, app, platform)
  if (!live) return null
  const version = plainVersion(live.version)
  const same = data.releases.filter((r) => r.appId === app.id && r.platform === platform && plainVersion(r.version) === version)
  let at = live.created
  if (live.store === "play") {
    // Version codes are unique per app: the newest one first appeared on any track, under any release name.
    const code = newestCode(live), builds = code ? data.releases.filter((r) => r.appId === app.id && r.platform === platform && r.store === "play" && buildCodes(r).includes(code)) : same.filter((r) => r.store === "play")
    if (builds.length) at = Math.min(...builds.map((r) => r.created))
  }
  else { const builds = same.filter((r) => r.store === "testflight" || r.store === "direct"); if (builds.length) at = Math.max(...builds.map((r) => r.created)) }
  return { platform, release: live, version, at }
}

/** How far back to look on a platform that has never been released. */
export const UNRELEASED_DAYS = 90

/** One change to test: its guide (when the commit has one), the platforms where it is not in production yet, and the first build made after it. */
export type TestItem = { change: Change; guide: TestGuide | null; platforms: string[]; build: Release | null }
/** Builds testers install: TestFlight and direct downloads on Apple platforms, every Google Play track on Android. */
const installable = (r: Release) => r.store === "testflight" || r.store === "direct" || r.store === "play"

/**
 * Every change with something to check (a testing guide with steps, or a type people can try) made since the production
 * release of the platforms it touches, newest first, checked ones included. With a platform, only that platform counts.
 */
export function testingQueue(data: AppsData, app: App, platform = "all", now = Date.now()): TestItem[] {
  const keys = platform === "all" ? app.platformKeys : app.platformKeys.filter((p) => p === platform)
  const cuts = Object.fromEntries(keys.map((p) => [p, productionCut(data, app, p)]))
  const out: TestItem[] = []
  for (const c of data.changes) {
    if (c.appId !== app.id || !markable(c)) continue
    const tagged = platformsOf(c).filter((p) => app.platformKeys.includes(p)), touches = (tagged.length ? tagged : app.platformKeys).filter((p) => keys.includes(p))
    const pending = touches.filter((p) => c.at > (cuts[p]?.at ?? now - UNRELEASED_DAYS * DAY))
    if (!pending.length) continue
    const build = data.releases.filter((r) => r.appId === app.id && pending.includes(r.platform) && installable(r) && r.created >= c.at).sort((x, y) => x.created - y.created)[0] ?? null
    const { guide } = splitGuide(c.details)
    out.push({ change: c, guide: guide && !guide.none ? guide : null, platforms: pending, build })
  }
  return out.sort((x, y) => y.change.at - x.change.at)
}

/** The queue by build: changes not in any build yet first, then the newest builds. */
export function byBuild(items: TestItem[]) {
  const groups = new Map<string, { build: Release | null; items: TestItem[] }>()
  for (const item of items) {
    const key = item.build ? String(item.build.id) : "none"
    const g = groups.get(key) ?? { build: item.build, items: [] }
    g.items.push(item); groups.set(key, g)
  }
  return [...groups.values()].sort((x, y) => (x.build?.created ?? Infinity) > (y.build?.created ?? Infinity) ? -1 : 1)
}

/** Codex's word on one change waiting to be tested: how risky, why, and its place in the ranking (0 is riskiest). */
export type ChangeRisk = { risk: Risk; reason: string; rank: number }
/** Codex's ranking by change id. */
export function riskMap(result?: TriageResult | null) {
  return new Map<number, ChangeRisk>((result?.changes ?? []).map((c, rank) => [c.id, { risk: c.risk, reason: c.reason, rank }]))
}
/** The changes riskiest first: high, medium, low in Codex's order, then the changes it hasn't ranked (made since), newest first. */
export function byRisk(items: TestItem[], risks: Map<number, ChangeRisk>) {
  const key = (i: TestItem) => { const r = risks.get(i.change.id); return r ? [RISKS.indexOf(r.risk), r.rank] : [RISKS.length, -i.change.at] }
  return [...items].sort((x, y) => { const a = key(x), b = key(y); return a[0] - b[0] || a[1] - b[1] })
}

/** How a figure reads for the business: the card colors its value and icon. */
export type KpiTone = "good" | "warn" | "bad"
/** One headline figure of an app: what it is now, a short comparison or context, its recent trend and where it leads. */
export type Kpi = {
  key: string; label: string; value: number | null; format: "money" | "number" | "percent" | "rating"; note?: string
  /** The relative change, only when the earlier figure is large enough for a percentage to mean something. */
  change?: number | null
  /** The plain difference from the earlier figure, in the figure's own unit. */
  delta?: number | null
  tone?: KpiTone
  /** Daily values, oldest first, for a small trend line. */
  spark?: number[]
  href?: string; external?: boolean
  /** For per-platform figures, the platform and version they are about ("iOS 1.11"). */
  where?: string
}
/** Subscription snapshots the purchases import may carry (MRR, active subscriptions and trials), newest day that has them. */
type Snapshot = Purchase & { mrr?: number | null; actives?: number | null; activeTrials?: number | null }
export type Rating = { label: string; average: number | null; count: number | null }
/** Customers about to stop paying and what they are worth a month (owner and admins only). */
export type RiskSummary = { atRisk: number; atRiskMonthly: number }

/**
 * Below these earlier figures a percentage misleads ($90 → $0 reads "−100%"), so the figure shows only its difference.
 */
export const MIN_CHANGE_BASE = { money: 100, number: 10 }
/**
 * Relative change from `then` to `now`, or null when `then` is too small for a percentage to mean much. The $100 floor
 * is for USD. In another currency, `then` must be at least a tenth of `now`, so a rise shows as 900% at most.
 */
export function relativeChange(now: number, then: number, format: "money" | "number", currency = "USD") {
  if (!(then > 0)) return null
  const big = format === "money" && currency !== "USD" ? then * 10 >= Math.abs(now) : then >= MIN_CHANGE_BASE[format]
  return big ? (now - then) / then : null
}
/** Crash-free users: at or above `good` is healthy, below `bad` needs a fix now. */
export const CRASH_FREE = { good: 0.995, bad: 0.98 }
export const crashTone = (rate: number): KpiTone => (rate >= CRASH_FREE.good ? "good" : rate >= CRASH_FREE.bad ? "warn" : "bad")
export const people = (n: number) => (n === 1 ? "1 person" : `${number(n)} people`)

/** People active in the app in the last seven days (PostHog's platform totals), with the share per platform. */
export function weeklyUsers(analytics: Analytics | undefined, app: App) {
  const rows = (analytics?.versions ?? []).filter((v) => v.appId === app.id && v.version === "" && v.weekUsers > 0)
  return { total: rows.reduce((n, v) => n + v.weekUsers, 0), platforms: rows.sort((x, y) => y.weekUsers - x.weekUsers).map((v) => ({ platform: v.platform, users: v.weekUsers })) }
}
/** People active each day, platforms added up, for the last `days` full UTC days, oldest first. */
export function dailyUsers(analytics: Analytics | undefined, app: App, days = 30, now = Date.now()) {
  const byDay = new Map<string, number>()
  for (const [appId, day, , version, event, , people] of analytics?.days ?? []) if (appId === app.id && event === "$active" && !version) byDay.set(day, (byDay.get(day) ?? 0) + people)
  if (!byDay.size) return []
  return Array.from({ length: days }, (_, i) => byDay.get(utcDay(now - (days - i) * DAY)) ?? 0)
}
/** Sentry projects of the app by number, read from its release links (Sentry's issue search filters by project number). */
export function sentryProjectIds(analytics: Analytics | undefined, app: App) {
  return [...new Set((analytics?.crashFree ?? []).filter((c) => c.appId === app.id).flatMap((c) => [...String(c.url).matchAll(/[?&]project=(\d+)/g)].map((m) => m[1])))]
}
/** Errors and crashes Sentry first saw in the last seven days. */
export function newIssues(analytics: Analytics | undefined, app: App, now = Date.now()) {
  return (analytics?.issues ?? []).filter((i) => i.appId === app.id && i.firstSeen >= now - 7 * DAY)
}
export const isCrash = (i: Issue) => !!i.unhandled || i.level === "fatal"
export function newIssuesLink(analytics: Analytics | undefined, app: App, org: string) {
  const projects = sentryProjectIds(analytics, app)
  if (!projects.length) return undefined
  const q = new URLSearchParams(projects.map((p) => ["project", p]))
  q.set("query", "firstSeen:-7d"); q.set("statsPeriod", "7d"); q.set("sort", "user")
  return `https://${org}.sentry.io/issues/?${q}`
}
/** Average stars of the app's Google Play reviews (the Play API gives no store rating, only reviews). */
export function playReviewAverage(reviews: Review[] | undefined, app: App) {
  const mine = (reviews ?? []).filter((r) => r.appId === app.id && r.store === "play" && r.rating > 0)
  return mine.length ? { average: mine.reduce((n, r) => n + r.rating, 0) / mine.length, count: mine.length } : null
}

/** The period of every tile that compares seven full days with the seven before. */
const FULL_WEEK = "7 days to yesterday"
export type KpiExtras = { reviews?: Review[]; risk?: RiskSummary; website?: WebsiteSummaryRow }

/**
 * How an app is doing at a glance: recurring revenue and subscriptions with their trend, revenue and new subscribers
 * over the last seven full days against the seven before, weekly active people, store ratings, crash-free users on each live
 * version, new Sentry issues and (for the owner) customers at risk.
 */
export function appKpis(data: AppsData, app: App, analytics?: Analytics, ratings: Rating[] = [], now = Date.now(), extras: KpiExtras = {}): Kpi[] {
  const rows = (data.purchases.filter((p) => p.appId === app.id) as Snapshot[]).sort((x, y) => x.day.localeCompare(y.day))
  const window = (from: number, to: number) => { const days = new Set(Array.from({ length: to - from }, (_, i) => utcDay(now - (from + i) * DAY))); return rows.filter((r) => days.has(r.day)) }
  // Seven full days that end yesterday against the seven before: a part of today would always read as a fall. The trend lines end yesterday too.
  const week = window(1, 8), before = window(8, 15)
  const sum = (list: Snapshot[], key: "revenue" | "subscriptions" | "trials") => list.reduce((n, r) => n + (Number(r[key]) || 0), 0)
  const kpis: Kpi[] = []
  const snapshots = rows.filter((r) => r.mrr != null), latest = snapshots.at(-1)
  if (latest) {
    const ago = rows.find((r) => r.day === utcDay(Date.parse(`${latest.day}T00:00:00Z`) - 30 * DAY))
    const recent = snapshots.filter((r) => r.day >= utcDay(Date.parse(`${latest.day}T00:00:00Z`) - 60 * DAY))
    const mrr = Number(latest.mrr), then = ago?.mrr != null ? Number(ago.mrr) : null
    kpis.push({ key: "mrr", label: "Recurring revenue", value: mrr, format: "money", change: then !== null ? relativeChange(mrr, then, "money") : null, delta: then !== null ? mrr - then : null, note: then !== null ? "a month, vs 30 days ago" : "a month", spark: recent.map((r) => Number(r.mrr)) })
    if (latest.actives != null) kpis.push({ key: "actives", label: "Active subscriptions", value: Number(latest.actives), format: "number", note: latest.activeTrials != null ? `and ${latest.activeTrials} in a trial` : undefined, spark: recent.filter((r) => r.actives != null).map((r) => Number(r.actives)) })
  }
  if (rows.length) {
    const revenue = sum(week, "revenue"), was = sum(before, "revenue")
    const daily = new Map(rows.map((r) => [r.day, Number(r.revenue) || 0]))
    kpis.push({ key: "revenue", label: "Revenue", value: revenue, format: "money", change: relativeChange(revenue, was, "money"), delta: revenue - was, note: `${FULL_WEEK}, vs the 7 before`, spark: Array.from({ length: 30 }, (_, i) => daily.get(utcDay(now - (30 - i) * DAY)) ?? 0) })
    const subs = sum(week, "subscriptions"), subsWas = sum(before, "subscriptions")
    kpis.push({ key: "subscriptions", label: "New subscribers", value: subs, format: "number", change: relativeChange(subs, subsWas, "number"), delta: subs - subsWas, note: `${FULL_WEEK} · ${plural(sum(week, "trials"), "trial")} started` })
  }
  const users = weeklyUsers(analytics, app)
  if (users.total) kpis.push({ key: "users", label: "Active users", value: users.total, format: "number", note: ["last 7 days", ...(users.platforms.length > 1 ? users.platforms.map((p) => `${PLATFORMS[p.platform] ?? p.platform} ${p.users}`) : [])].join(" · "), spark: dailyUsers(analytics, app, 30, now) })
  const site = extras.website?.updated ? withoutAutomated(extras.website) : undefined, web7 = site?.summary["7d"]
  if (site && web7) {
    const prev = site.summary.prev7d, automated = extras.website?.summary["7d"]?.automated?.users
    const spark = site.days.length ? websiteDays(site.days, 30, now, true).map((d) => d.users) : undefined
    const eng = web7.sessions > 0 ? `${Math.round((web7.engagedSessions / web7.sessions) * 100)}% engaged` : undefined
    kpis.push({
      key: "website", label: "Website visitors", value: web7.users, format: "number",
      change: prev ? relativeChange(web7.users, prev.users, "number") : null,
      delta: prev ? web7.users - prev.users : null,
      note: [FULL_WEEK, automated ? `without ${number(automated)} probably automated` : eng].filter(Boolean).join(" · "),
      spark, href: href("apps", { app: app.slug, tab: "website" }),
    })
  }
  const rated = ratings.filter((r) => r.average != null && (r.count ?? 0) > 0).sort((x, y) => (y.count ?? 0) - (x.count ?? 0))[0]
  if (rated) kpis.push({ key: "rating", label: `Rating, ${rated.label}`, value: rated.average, format: "rating", note: `${rated.count} ratings` })
  const play = app.platformKeys.includes("android") ? playReviewAverage(extras.reviews, app) : null
  if (play) kpis.push({ key: "rating-play", label: "Google Play reviews", value: play.average, format: "rating", note: `average of ${plural(play.count, "review")}, 6 months`, tone: play.average < 3.5 ? "bad" : undefined, href: href("apps", { app: app.slug, tab: "reviews", store: "play" }) })
  for (const p of app.platformKeys) {
    const live = liveVersion(data, app, p)
    const crash = live ? releaseHealth(analytics, app.id, [p], live.version)?.crash : null
    if (crash && crash.rate !== null) kpis.push({ key: `crash-${p}`, label: `Crash-free, ${PLATFORMS[p] ?? p} ${plainVersion(live!.version)}`, where: `${PLATFORMS[p] ?? p} ${plainVersion(live!.version)}`, value: crash.rate, format: "percent", tone: crashTone(crash.rate), note: crash.before ? `${crash.before.version}: ${percentFine(crash.before.rate)}` : `${crash.users} users`, href: crash.url || undefined, external: true })
  }
  if (analytics?.issues) {
    const fresh = newIssues(analytics, app, now), crashes = fresh.filter(isCrash), widest = Math.max(0, ...fresh.map((i) => i.users))
    kpis.push({ key: "issues", label: "New issues", value: fresh.length, format: "number", note: fresh.length ? `last 7 days · ${crashes.length === 1 ? "1 crash" : `${crashes.length} crashes`}, the widest hit ${people(widest)}` : "none in the last 7 days",
      tone: crashes.some((i) => i.users >= ISSUE_MIN_PEOPLE) ? "bad" : fresh.length ? "warn" : "good", href: newIssuesLink(analytics, app, SENTRY_ORG) ?? [...fresh].sort((x, y) => y.users - x.users)[0]?.url, external: true })
  }
  if (extras.risk) kpis.push({ key: "risk", label: "Customers at risk", value: extras.risk.atRisk, format: "number", tone: extras.risk.atRisk ? "warn" : "good", note: extras.risk.atRisk ? `${money(extras.risk.atRiskMonthly, "USD")} a month at stake` : "no one is about to lapse", href: href("apps", { app: app.slug, tab: "customers", show: "risk" }) })
  return kpis
}

/** One step on a version's way to the store: done, still open (with how it reads) or not known. */
export type CheckStep = {
  key: "build" | "tested" | "notes" | "store"; label: string; done: boolean; detail: string; tone?: KpiTone
  /** The store step's status and when it began, which `detail` reads as "Preparing for submission for 4 days". */
  state?: string; since?: number
}
/** How long a version may sit in "preparing for submission" with a test build ready before it reads as stuck. */
export const STUCK_DAYS = 3
const days = (ms: number) => Math.max(0, Math.floor(ms / DAY))
export const forDays = (ms: number) => { const d = days(ms); return d < 1 ? "since today" : d === 1 ? "for 1 day" : `for ${d} days` }

/**
 * What a version still needs before it reaches people: a build testers can install, its changes checked, release notes
 * written and its store submission, with how long the store entry has been in its state.
 */
export function releaseChecklist(data: AppsData, app: App, v: VersionInfo, now = Date.now(), tested = true): CheckStep[] {
  const steps: CheckStep[] = []
  const builds = v.releases.filter((r) => (r.store === "testflight" && r.status === "VALID") || (r.store === "play" && r.track !== "production") || (r.store === "direct" && r.status !== "published"))
  const build = builds.sort((x, y) => y.created - x.created)[0]
  steps.push(build ? { key: "build", label: "Test build", done: true, detail: buildLabel(build) } : { key: "build", label: "Test build", done: false, detail: v.platform === "android" ? "Not on a Google Play testing track yet" : "No TestFlight build ready to test yet" })
  // Changes first built in an earlier unreleased version ride along in this one, so they count too.
  const queue = tested ? testingQueue(data, app, v.platform, now).filter((i) => i.build && compareVersions(plainVersion(i.build.version), v.version) <= 0) : []
  const checked = queue.filter((i) => i.change.marked).length
  if (tested) steps.push({ key: "tested", label: "Tested", done: checked === queue.length, detail: queue.length ? `${checked} of ${plural(queue.length, "change")} checked` : "Nothing to check in its builds", tone: checked < queue.length ? "warn" : undefined })
  const noted = v.releases.find((r) => r.store !== "testflight" && r.notes?.trim())
  steps.push({ key: "notes", label: "What’s new", done: !!noted, detail: noted ? noted.notes.trim().split("\n")[0].replace(/^[•\-*]\s*/, "").slice(0, 80) : "No release notes in the store entry yet" })
  if (v.platform === "android") {
    const production = v.releases.find((r) => r.store === "play" && r.track === "production")
    const halted = statusTone(production?.status ?? "", production) === "bad"
    const state = production && statusLabel(production.status), since = production && statusSince(data, production)
    steps.push(production ? { key: "store", label: "Google Play", done: !halted, detail: `${state} ${forDays(now - since!)}`, state, since, tone: halted ? "bad" : undefined }
      : { key: "store", label: "Google Play", done: false, detail: build ? `On ${TRACKS[build.track] ?? build.track}, not promoted to production` : "Not uploaded" })
  } else {
    const entry = v.releases.find((r) => r.store === "app_store"), direct = v.releases.find((r) => r.store === "direct")
    if (entry) {
      const word = entry.status.split(" ")[0], start = statusSince(data, entry), since = now - start, state = statusLabel(entry.status)
      // Turned down reads bad; approved and waiting for you, or prepared too long with a build ready, reads as stuck.
      let tone: KpiTone | undefined
      if (statusTone(entry.status, entry) === "bad" || word === "DEVELOPER_REJECTED") tone = "bad"
      else if (word === "PENDING_DEVELOPER_RELEASE" || (NEEDS_OWNER.has(word) && build && days(since) >= STUCK_DAYS)) tone = "warn"
      steps.push({ key: "store", label: "App Store", done: SUBMITTED.has(word), detail: `${state} ${forDays(since)}`, state, since: start, tone })
    } else if (!direct) steps.push({ key: "store", label: "App Store", done: false, detail: "No App Store version created yet" })
  }
  return steps
}
