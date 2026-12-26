import { localDay, utcDay } from "./format"
import { notableIssues, signals, type Analytics, type Issue, type Signal } from "./health"

export type App = {
  id: number; slug: string; name: string; platforms: string[]; platformKeys: string[]; repos: string[]
  website: string; appStore: string; playStore: string; ascId: string; playPackage: string; appcast: string
  icon: string; iconAt: number; total: number; lastAt: number
  /** The app's PostHog project, set by the analytics import; 0 when there is none. */
  posthogProject?: number
  /** Sentry projects that report this app's crashes and errors. */
  sentryProjects?: string[]
  /** Numeric Google Analytics 4 property ID for this app's landing page, if linked. */
  gaPropertyId?: string
}
export type Change = {
  id: number; appId: number; day: string | null; at: number; title: string; details: string; platforms: string
  source: string; repo: string; sha: string | null; url: string; author: string; coauthors: string
  type: string; minor: boolean; marked: boolean; markedAt: number | null
  /** Screenshots attached to the commit from the host, oldest first; absent when there are none. */
  screens?: Screen[]
}
/** A commit screenshot: the full image, its thumbnail, an optional caption and the full image's size. */
export type Screen = { url: string; thumb: string; caption: string; width: number; height: number }
export type Release = { id: number; appId: number; platform: string; store: string; track: string; version: string; build: string; status: string; url: string; notes: string; created: number; updated: number }
export type ReleaseEvent = { id: number; releaseId: number; at: number; status: string; first: number; dated: number; baseline: number; appId: number; platform: string; store: string; track: string; version: string; build: string; url: string; notes: string }
export type Purchase = { appId: number; day: string; currency: string; revenue: number; transactions: number; subscriptions: number; trials: number; refunds: number; expired: number; cancellations: number | null; incomplete: number }
/** One thing that happened to a RevenueCat customer: a trial, payment, renewal, cancellation, expiry, ... */
export type CustomerEvent = { ownership?: string; id: number; appId: number; at: number; kind: string; project: string; customer: string; product: string; period: string; store: string; country: string; usd: number; amount: number; currency: string
  /** 1 when this is a subscription's lifetime total from a store without transaction history, not one payment. */
  lump?: number
}
/** How much a customer used the app in the last 180 days (PostHog). Zero `days`: PostHog does not know them. `timed` counts the sessions that have a length. */
export type CustomerUsage = { appId: number; customer: string; sessions: number; timed: number; totalMs: number; days: number; lastSeen: number }
/** Where a customer came from, when RevenueCat or the app knows it: an ad (`ads`) with its campaign and keyword, or organic. */
export type CustomerSource = { appId: number; customer: string; source: string; ads: boolean; campaign?: string; adGroup?: string; keyword?: string }
export type AppsData = {
  apps: App[]; platforms: string[]; imports: Record<string, number>; changes: Change[]; releases: Release[]; events: ReleaseEvent[]; purchases: Purchase[]; customers: CustomerEvent[]
  /** Renewals per app over the last 90 days, counted on the server (the customer event feed is capped). */
  renewals?: { appId: number; count: number }[]
  /** App use of the customers in the event feed; absent for app-log members, who can't see customer portraits. */
  usage?: CustomerUsage[]
  /** Known sources of the customers in the event feed; absent for app-log members, as `usage`. */
  sources?: CustomerSource[]
}

export const PLATFORMS: Record<string, string> = { ios: "iOS", mac: "Mac", android: "Android", windows: "Windows", linux: "Linux", web: "Web" }
export const PLATFORM_ORDER = Object.keys(PLATFORMS)
export const STORES: Record<string, string> = { app_store: "App Store", testflight: "TestFlight", play: "Google Play", direct: "Direct download" }
export const TRACKS: Record<string, string> = { production: "Production", beta: "Open testing", alpha: "Closed testing", internal: "Internal testing" }
const RELEASE_STATUS: Record<string, string> = {
  READY_FOR_SALE: "Released", READY_FOR_DISTRIBUTION: "Released", PROCESSING_FOR_DISTRIBUTION: "Processing for release",
  PENDING_DEVELOPER_RELEASE: "Approved · waiting for you to release", PENDING_APPLE_RELEASE: "Approved · releasing", ACCEPTED: "Approved",
  IN_REVIEW: "In review", WAITING_FOR_REVIEW: "Waiting for review", READY_FOR_REVIEW: "Ready for review", PREPARE_FOR_SUBMISSION: "Preparing for submission",
  REJECTED: "Rejected", METADATA_REJECTED: "Metadata rejected", DEVELOPER_REJECTED: "Pulled from review", INVALID_BINARY: "Invalid binary",
  REPLACED_WITH_NEW_VERSION: "Replaced by a newer version", REMOVED_FROM_SALE: "Removed from sale", DEVELOPER_REMOVED_FROM_SALE: "Removed from sale",
  NOT_APPLICABLE: "Not applicable", PROCESSING: "Processing", VALID: "Ready to test", FAILED: "Processing failed", INVALID: "Invalid", EXPIRED: "Expired",
  completed: "Released", inProgress: "Rolling out", halted: "Halted", draft: "Draft", published: "Released", beta: "Beta",
}
export const LIVE = new Set(["READY_FOR_SALE", "READY_FOR_DISTRIBUTION"])
export type Tone = "live" | "ready" | "pending" | "bad" | "neutral"

export function statusLabel(status: string) {
  const [word, ...rest] = String(status || "").split(" ")
  return [RELEASE_STATUS[word] || word.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()), ...rest].join(" ")
}
export function isProduction(r: { store: string; track: string; status: string }) {
  const word = String(r.status || "").split(" ")[0]
  return (r.store === "app_store" && LIVE.has(word)) || (r.store === "play" && r.track === "production" && word === "completed") || (r.store === "direct" && word === "published")
}
/** A release event that put a version in front of users: production, or a Google Play production rollout that started (it reaches some users before it completes). */
export function reachesUsers(e: { store: string; track: string; status: string }) {
  return isProduction(e) || (e.store === "play" && e.track === "production" && ["inProgress", "halted"].includes(String(e.status || "").split(" ")[0]))
}
export function statusTone(status: string, release?: { store: string; track: string; status: string }): Tone {
  const word = String(status || "").split(" ")[0]
  if (LIVE.has(word) || word === "published" || (word === "completed" && release?.track === "production")) return "live"
  if (["VALID", "completed", "ACCEPTED", "PENDING_DEVELOPER_RELEASE", "PENDING_APPLE_RELEASE"].includes(word)) return "ready"
  if (["IN_REVIEW", "WAITING_FOR_REVIEW", "READY_FOR_REVIEW", "PROCESSING", "PROCESSING_FOR_DISTRIBUTION", "inProgress"].includes(word)) return "pending"
  if (["REJECTED", "METADATA_REJECTED", "INVALID_BINARY", "FAILED", "INVALID", "halted"].includes(word)) return "bad"
  return "neutral"
}

/**
 * When a store entry last moved into the status it has now: the first event of the latest run of that status (a version
 * rejected, resubmitted and rejected again counts from the second rejection), else when it was first seen.
 */
export function statusSince(data: Pick<AppsData, "events">, r: Release) {
  const events = data.events.filter((e) => e.releaseId === r.id).sort((x, y) => y.at - x.at)
  let since: number | null = null
  for (const e of events) { if (e.status !== r.status) break; since = e.at }
  return since ?? r.created
}
/** App Store states that leave nothing for the owner to do but wait. */
export const SUBMITTED = new Set(["WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_APPLE_RELEASE", "ACCEPTED", "PROCESSING_FOR_DISTRIBUTION"])
/** App Store states the owner has to act on: still being prepared, turned down, or approved and waiting to be released. */
export const NEEDS_OWNER = new Set(["PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW", "WAITING_FOR_EXPORT_COMPLIANCE", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY", "PENDING_DEVELOPER_RELEASE"])
/** Status changes that happen to a version without anyone working on it (a build expiring, a version being replaced). */
export const PASSIVE = new Set(["EXPIRED", "REPLACED_WITH_NEW_VERSION", "REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE"])
/** Store states of a version still on its way: being prepared, reviewed, released or rolled out. */
export const IN_PROGRESS = new Set([...SUBMITTED, "PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW", "WAITING_FOR_EXPORT_COMPLIANCE", "PENDING_DEVELOPER_RELEASE", "inProgress", "draft", "halted"])

export const platformsOf = (c: Pick<Change, "platforms">) => String(c.platforms || "").split(",").filter(Boolean)
export const changeDay = (c: Pick<Change, "day" | "at">) => c.day || localDay(c.at)
export const onPlatform = (platform: string, keys: string[]) => platform === "all" || keys.includes(platform)

export type LogView = "all" | "changes" | "releases" | "purchases"
export const LOG_VIEWS: LogView[] = ["all", "changes", "releases", "purchases"]
export type MergedRelease = ReleaseEvent & { platforms: string[]; tracks: string[]; builds: string[] }
export type LogItem =
  | { kind: "change"; day: string; at: number; item: Change }
  | { kind: "release"; day: string; at: number; item: MergedRelease; prod: boolean }
  | { kind: "customer"; day: string; at: number; item: CustomerEvent }
  | { kind: "signal"; day: string; at: number; item: Signal }
  | { kind: "issue"; day: string; at: number; item: Issue }

/** The log platform a RevenueCat store belongs to; web and promotional purchases have none. */
export function storePlatform(store: string) {
  return ({ app_store: "ios", mac_app_store: "mac", play_store: "android" } as Record<string, string>)[store] ?? ""
}

/** Everything that happened in some apps, filtered by platform and view, before grouping by day. Unusual days from PostHog head their day. */
export function timeline(data: AppsData, appIds: Set<number>, platform: string, view: LogView, analytics?: Analytics): LogItem[] {
  const items: LogItem[] = []
  if (view === "all" || view === "changes") for (const c of data.changes) if (appIds.has(c.appId) && onPlatform(platform, platformsOf(c))) items.push({ kind: "change", day: changeDay(c), at: Number(c.at), item: c })
  if (view === "all" || view === "releases")
    for (const e of data.events)
      if (!(e.baseline && !e.dated) && appIds.has(e.appId) && onPlatform(platform, [e.platform]))
        items.push({ kind: "release", day: localDay(e.at), at: Number(e.at), item: { ...e, platforms: [e.platform], tracks: e.store === "play" && e.track ? [e.track] : [], builds: e.build ? [e.build] : [] }, prod: isProduction(e) })
  if (view === "all" || view === "purchases")
    for (const c of data.customers ?? []) if (appIds.has(c.appId) && (platform === "all" || storePlatform(c.store) === platform)) items.push({ kind: "customer", day: localDay(c.at), at: Number(c.at), item: c })
  if (view === "all" || view === "releases") {
    for (const s of signals(analytics, appIds, platform)) items.push({ kind: "signal", day: s.day, at: new Date(`${s.day}T23:59:59`).getTime(), item: s })
    for (const i of notableIssues(analytics, appIds, platform)) items.push({ kind: "issue", day: localDay(i.firstSeen), at: Number(i.firstSeen), item: i })
  }
  return items
}

/** One row per release state: the same version on several platforms, Play tracks or TestFlight builds is shown once. */
export function mergeReleases(list: LogItem[]): LogItem[] {
  const out: LogItem[] = [], groups = new Map<string, Extract<LogItem, { kind: "release" }>>()
  for (const x of list) {
    if (x.kind !== "release") { out.push(x); continue }
    const e = x.item, key = [e.appId, e.store, e.version, e.status, x.prod].join("|")
    const g = groups.get(key)
    if (!g) { const copy = { ...x, item: { ...e, platforms: [...e.platforms], tracks: [...e.tracks], builds: [...e.builds] } }; groups.set(key, copy); out.push(copy); continue }
    for (const p of e.platforms) if (!g.item.platforms.includes(p)) g.item.platforms.push(p)
    for (const t of e.tracks) if (!g.item.tracks.includes(t)) g.item.tracks.push(t)
    for (const b of e.builds) if (!g.item.builds.includes(b)) g.item.builds.push(b)
    if (!g.item.url && e.url) g.item.url = e.url
    if (!g.item.notes && e.notes) g.item.notes = e.notes
    g.at = Math.max(g.at, x.at)
  }
  for (const g of groups.values()) { g.item.platforms.sort((a, b) => PLATFORM_ORDER.indexOf(a) - PLATFORM_ORDER.indexOf(b)); g.item.builds.sort((a, b) => Number(a) - Number(b)) }
  return out
}

/** A row of a day's timeline, newest first. */
export type Entry =
  | { kind: "change"; at: number; item: Change }
  | { kind: "minor"; at: number; appIds: number[]; items: Change[] }
  | { kind: "milestone"; at: number; item: MergedRelease }
  | { kind: "progress"; at: number; appId: number; steps: MergedRelease[] }
  | { kind: "customer"; at: number; item: CustomerEvent }
  | { kind: "signal"; at: number; item: Signal }
  | { kind: "issue"; at: number; item: Issue }

/**
 * A day's items as timeline entries: production releases stand alone as milestones, the other store states of one
 * version become a single row of steps, and the day's minor changes (docs, tooling, nothing to test, ...) collapse together.
 */
export function entries(items: LogItem[]): Entry[] {
  const merged = mergeReleases([...items].sort((a, b) => b.at - a.at))
  const progress = new Map<string, Extract<Entry, { kind: "progress" }>>()
  const out: Entry[] = []
  let group: Extract<Entry, { kind: "minor" }> | null = null
  for (const x of merged) {
    if (x.kind === "release" && x.prod) out.push({ kind: "milestone", at: x.at, item: x.item })
    else if (x.kind === "release") {
      const key = [x.item.appId, x.item.store, x.item.version || x.item.builds.join(",")].join("|"), g = progress.get(key)
      if (g) { g.steps.unshift(x.item); g.at = Math.max(g.at, x.at) } else { const entry = { kind: "progress" as const, at: x.at, appId: x.item.appId, steps: [x.item] }; progress.set(key, entry); out.push(entry) }
    } else if (x.kind === "customer") out.push({ kind: "customer", at: x.at, item: x.item })
    else if (x.kind === "signal") out.push({ kind: "signal", at: x.at, item: x.item })
    else if (x.kind === "issue") out.push({ kind: "issue", at: x.at, item: x.item })
    else if (quiet(x.item)) {
      // A day's minor changes, of any app, collapse into one row where the newest of them happened.
      if (!group) { group = { kind: "minor", at: x.at, appIds: [], items: [] }; out.push(group) }
      group.items.push(x.item)
      if (!group.appIds.includes(x.item.appId)) group.appIds.push(x.item.appId)
    } else out.push({ kind: "change", at: x.at, item: x.item })
  }
  // A lone minor change needs no group.
  return out.map((e) => e.kind === "minor" && e.items.length === 1 ? { kind: "change" as const, at: e.at, item: e.items[0] } : e)
}

/** Changes that need no attention: docs, tooling, versions, store text, ..., or commits that say there is nothing to test. */
const quiet = (c: Change) => c.minor || !!splitGuide(c.details).guide?.none

/** Customer event kinds that are a payment. */
export const PAYMENT_KINDS = new Set(["new", "conversion", "renewal", "purchase"])
/**
 * The rows of a day's purchase panel, newest first like `events`. A trial start and the cancellation or end of that trial (same app,
 * customer and product, later on the same day) share one row, oldest first, at the place of its newest event. Every other row holds one event.
 */
export function trialRows(events: CustomerEvent[]): CustomerEvent[][] {
  const key = (e: CustomerEvent) => `${e.appId} ${e.customer} ${e.product}`
  const open = new Map<string, CustomerEvent[]>(), rows: CustomerEvent[][] = []
  for (const e of [...events].sort((a, b) => a.at - b.at || a.id - b.id)) {
    const trial = e.kind === "trial_cancel" || e.kind === "trial_end" ? open.get(key(e)) : undefined
    if (e.kind === "trial") { const row = [e]; rows.push(row); open.set(key(e), row) }
    else if (trial) {
      trial.push(e)
      if (e.kind === "trial_end") open.delete(key(e))
    } else rows.push([e])
  }
  const newest = (row: CustomerEvent[]) => row[row.length - 1]
  return rows.sort((a, b) => newest(b).at - newest(a).at || newest(b).id - newest(a).id)
}
/** How many of a customer's events took money. */
export const paymentCount = (events: CustomerEvent[]) => events.filter((e) => e.usd > 0 && PAYMENT_KINDS.has(e.kind)).length

type DayRevenue = { revenue: number; payments: number; refunds: number; source: "events" | "chart" }

/**
 * What a day adds up to, for its header. Each app's revenue adds up its payments listed that day, so it matches the
 * purchases shown on the viewer's day. RevenueCat's daily chart (UTC days, hours behind) stands in for an app when its
 * events can't be trusted for the day: on or before `feedStart`, the oldest day of the capped event feed, or when a
 * payment is a lifetime lump sum or has no USD amount. A refunded one-time purchase replaces its purchase in the feed,
 * so it already counts as nothing. The chart also stands in for what the feed does not list on any day (`unlisted`).
 */
export function daySummary(day: string, items: LogItem[], purchases: Purchase[], feedStart = "", listed: Set<string> = new Set()) {
  const releases = new Set<string>(), count = (kinds: string[]) => items.filter((x) => x.kind === "customer" && kinds.includes(x.item.kind)).length
  for (const x of items) if (x.kind === "release" && x.prod) releases.add([x.item.appId, x.item.store, x.item.version].join("|"))
  const payments = items.flatMap((x) => x.kind === "customer" && (PAYMENT_KINDS.has(x.item.kind) || x.item.kind === "refund") && (x.item.usd || x.item.amount) ? [x.item] : [])
  const byApp = new Map<number, DayRevenue>()
  for (const appId of new Set([...payments.map((c) => c.appId), ...purchases.map((p) => p.appId)])) {
    const own = payments.filter((c) => c.appId === appId), missing = day > feedStart && !own.length
    const usd = purchases.filter((p) => p.appId === appId && p.currency === "USD")
    const chart = missing ? usd.map((p) => unlisted(p, listed)).filter((p) => p.revenue || p.transactions || p.refunds) : usd
    if (day > feedStart && !missing && own.every((c) => !c.lump && c.usd)) {
      const paid = own.filter((c) => c.kind !== "refund")
      byApp.set(appId, { revenue: paid.reduce((n, c) => n + c.usd, 0), payments: paid.length, refunds: own.length - paid.length, source: "events" })
    } else if (chart.length) byApp.set(appId, chart.reduce((a, p) => ({ ...a, revenue: a.revenue + p.revenue, payments: a.payments + p.transactions, refunds: a.refunds + p.refunds }), { revenue: 0, payments: 0, refunds: 0, source: "chart" } as DayRevenue))
  }
  const apps = [...byApp.values()], charts = apps.filter((a) => a.source === "chart").length
  return {
    releases: releases.size,
    changes: items.filter((x) => x.kind === "change").length,
    revenue: apps.length ? Math.round(apps.reduce((n, a) => n + a.revenue, 0) * 100) / 100 : null,
    byApp, source: (!charts ? "events" : charts === apps.length ? "chart" : "mixed") as "events" | "chart" | "mixed",
    // The import runs every 30 minutes, so the day just ended can still gain payments for a while.
    incomplete: day >= localDay(Date.now() - 3600000) || (charts > 0 && purchases.some((p) => p.incomplete)),
    refunds: apps.reduce((n, a) => n + a.refunds, 0),
    subscribers: count(["new", "conversion"]), purchases: count(["purchase"]),
    trials: count(["trial"]) + purchases.reduce((n, p) => n + unlisted(p, listed).trials, 0), cancellations: count(["cancel", "trial_cancel"]),
  }
}

const listedKey = (appId: number, utcDay: string, what: "paid" | "trial") => `${appId}|${utcDay}|${what}`
/** The apps and UTC days whose payments, refunds or trials the event feed lists. A payment without an amount does not count: the feed cannot give its revenue. */
export const listedDays = (customers: CustomerEvent[]) => new Set(customers.flatMap((c) => {
  const what = c.kind === "trial" ? "trial" : c.kind === "refund" || (PAYMENT_KINDS.has(c.kind) && (c.usd || c.amount)) ? "paid" : null
  return what ? [listedKey(c.appId, utcDay(c.at), what)] : []
}))
/** The part of a day's chart figures that the feed does not list. The feed uses the viewer's days and the chart UTC days, so an event near midnight can be listed on the day before or after. */
export const unlisted = (p: Purchase, listed: Set<string>): Purchase => ({
  ...p, ...(listed.has(listedKey(p.appId, p.day, "paid")) && { revenue: 0, transactions: 0, refunds: 0 }), ...(listed.has(listedKey(p.appId, p.day, "trial")) && { trials: 0 }),
})

/** The oldest local day in the customer event feed; the feed is capped, so that day may be cut short. */
export const feedStart = (customers: CustomerEvent[]) => customers.length ? localDay(customers.reduce((m, c) => Math.min(m, c.at), Infinity)) : ""

/** Days newest first with their items. */
export function byDay(items: LogItem[]) {
  const days = new Map<string, LogItem[]>()
  for (const x of items) { if (!days.has(x.day)) days.set(x.day, []); days.get(x.day)!.push(x) }
  return [...days.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([day, list]) => ({ day, items: list }))
}

export const hasFigures = (p: Purchase) => p.revenue || p.transactions || p.trials || p.refunds
/** Daily RevenueCat figures of some apps that had any activity, keyed by day. */
export function purchasesByDay(data: AppsData, appIds: Set<number>) {
  const out = new Map<string, Purchase[]>()
  for (const p of data.purchases) if (appIds.has(p.appId) && hasFigures(p)) { if (!out.has(p.day)) out.set(p.day, []); out.get(p.day)!.push(p) }
  return out
}

/** A RevenueCat dashboard link to one customer. */
export const customerUrl = (c: Pick<CustomerEvent, "project" | "customer">) => `https://app.revenuecat.com/projects/${encodeURIComponent(c.project)}/customers/${encodeURIComponent(c.customer)}`
/** A short, stable name for a customer: anonymous IDs by their last characters, others as they are. */
export function customerName(id: string) {
  const anonymous = id.match(/^\$RCAnonymousID:([a-f0-9]+)$/i)
  return anonymous ? `#${anonymous[1].slice(-6)}` : id.length > 24 ? `${id.slice(0, 22)}…` : id
}
/** A product name without the app's own name in front ("Captions Bro Yearly" → "Yearly"). */
export function productName(product: string, appName = "") {
  const trimmed = appName && product.toLowerCase().startsWith(appName.toLowerCase()) ? product.slice(appName.length).trim() : product
  return trimmed || product
}

export function liveVersion(data: AppsData, app: App, platform: string) {
  const rel = data.releases.filter((x) => x.appId === app.id && x.platform === platform)
  if (platform === "android") return rel.find((x) => x.store === "play" && x.track === "production")
  return rel.find((x) => x.store === "app_store" && LIVE.has(x.status)) ?? rel.find((x) => x.store === "direct" && x.status === "published")
}

/** One thing to know about a platform's releases: "Live 1.11", "Next 1.12 in review", "TestFlight 1.12 (323)". */
export type ReleaseFact = { label: string; version: string; build: string; note: string; tone: Tone }
const SHORT_STATUS: Record<string, string> = {
  PREPARE_FOR_SUBMISSION: "preparing", READY_FOR_REVIEW: "ready for review", WAITING_FOR_REVIEW: "waiting for review", IN_REVIEW: "in review",
  PENDING_DEVELOPER_RELEASE: "approved, waiting for you", PENDING_APPLE_RELEASE: "approved", ACCEPTED: "approved", PROCESSING_FOR_DISTRIBUTION: "releasing",
  REJECTED: "rejected", METADATA_REJECTED: "metadata rejected", DEVELOPER_REJECTED: "pulled from review", INVALID_BINARY: "invalid binary",
  PROCESSING: "processing", FAILED: "processing failed", INVALID: "invalid", inProgress: "rolling out", halted: "halted", draft: "draft",
}
/** A status worth mentioning; normal end states (released, ready to test) say nothing. */
function note(r: Release) {
  const [word, ...rest] = String(r.status || "").split(" ")
  const text = SHORT_STATUS[word]
  return text ? { note: [text, ...rest].join(" "), tone: statusTone(r.status, r) } : { note: "", tone: "neutral" as Tone }
}
const fact = (label: string, r: Release, withNote = true): ReleaseFact => ({ label, version: r.version, build: r.build, ...(withNote ? note(r) : { note: "", tone: "neutral" as Tone }) })

/**
 * What a platform has out and coming: the live version, the next one with its review state, and test builds only
 * when they differ from what is live. Google Play tracks that carry the production build are left out.
 */
export function platformFacts(data: AppsData, app: App, platform: string): ReleaseFact[] {
  const rel = data.releases.filter((r) => r.appId === app.id && r.platform === platform).sort((x, y) => y.created - x.created)
  const facts: ReleaseFact[] = []
  if (platform === "android") {
    const play = rel.filter((r) => r.store === "play"), production = play.find((r) => r.track === "production")
    if (production) facts.push({ ...fact("Live", production), ...(isProduction(production) ? { note: "", tone: "neutral" as Tone } : note(production)) })
    for (const track of ["beta", "alpha", "internal"]) {
      const r = play.find((x) => x.track === track)
      if (r && (!production || r.build !== production.build)) facts.push(fact(({ beta: "Open test", alpha: "Closed test", internal: "Internal" } as Record<string, string>)[track], r))
    }
    return facts
  }
  const versions = rel.filter((r) => r.store === "app_store"), live = versions.find((r) => LIVE.has(r.status))
  const next = versions.find((r) => !LIVE.has(r.status) && !PASSIVE.has(r.status) && (!live || r.created > live.created))
  const build = rel.find((r) => r.store === "testflight" && r.status !== "EXPIRED"), direct = rel.find((r) => r.store === "direct" && r.status === "published")
  if (live) facts.push(fact("Live", live, false))
  if (next) facts.push({ ...fact("Next", next), build: build && build.version === next.version ? build.build : "" })
  if (build && build.version !== live?.version && build.version !== next?.version) facts.push(fact("TestFlight", build))
  if (direct) facts.push(fact(live ? "Direct" : "Live", direct, false))
  return facts
}

/** Platforms with the same releases (an iPhone and Mac app shipped together) share one line. */
export function releaseLines(data: AppsData, app: App) {
  const lines: { platforms: string[]; facts: ReleaseFact[] }[] = []
  for (const p of app.platformKeys) {
    const facts = platformFacts(data, app, p), key = JSON.stringify(facts)
    const same = lines.find((l) => JSON.stringify(l.facts) === key)
    if (same) same.platforms.push(p); else lines.push({ platforms: [p], facts })
  }
  return lines
}

/** Which imports have stopped arriving, by how long each normally takes (the server's `importLimits` in Alerts.kt). One that never arrived is not set up. */
export function staleImports(imports: Record<string, number> | undefined, now = Date.now()) {
  const limits: [string, number, string][] = [["commits", 30, "commits"], ["releases", 45, "store releases"], ["purchases", 180, "purchases"], ["analytics", 180, "PostHog analytics"], ["sentry", 180, "Sentry issues"], ["portraits", 180, "customer portraits"], ["reviews", 420, "store reviews"], ["uptime", 30, "uptime checks"], ["ads", 840, "Apple Ads figures"], ["website", 180, "website analytics"], ["aso", 12960, "ASO reports"]]
  return limits.filter(([key, minutes]) => imports?.[key] && now - imports[key] > minutes * 60000).map(([key, , label]) => ({ key, label, at: imports![key] }))
}

/** A commit's testing guide: where to go in the app, what to prepare, the steps and what should happen. */
export type TestGuide = { none: string | null; where: string[]; setup: string[]; steps: string[]; expect: string[] }
const GUIDE_HEAD = /^\s*(?:#{1,3}\s*)?(?:how to test|test plan|testing guide|test steps)\s*:?\s*(.*)$/i
const NOTHING = /^(?:nothing(?: to test)?|no manual test(?:ing)?(?: needed)?|not user[- ]facing|n\/a|none)\b\s*[—–:,.-]?\s*/i

/**
 * Split a commit body into its description and its "How to test:" section, written as
 * `Where:` / `Setup:` lines, numbered or bulleted steps and `Expect:` lines, or `How to test: nothing to test — reason`.
 */
export function splitGuide(details: string): { text: string; guide: TestGuide | null } {
  const lines = String(details || "").split("\n")
  const start = lines.findIndex((l) => GUIDE_HEAD.test(l) && (/:/.test(l) || /^\s*#/.test(l)))
  if (start < 0) return { text: details, guide: null }
  const guide: TestGuide = { none: null, where: [], setup: [], steps: [], expect: [] }
  const listFor = (label: string) => label === "where" ? guide.where : /^(expect|result|check)/.test(label) ? guide.expect : guide.setup
  const inline = lines[start].match(GUIDE_HEAD)![1].trim()
  // `last` takes wrapped lines; `open` takes bullets after a label written on its own line ("Expect:" then "- ...").
  let last: string[] | null = null, open: string[] | null = null
  const add = (list: string[], value: string) => { list.push(value); last = list }
  if (inline && NOTHING.test(inline)) guide.none = inline.replace(NOTHING, "").replace(/^./, (c) => c.toUpperCase()) || "Nothing to test by hand."
  else if (inline) add(guide.steps, inline)
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim()
    if (!line) continue
    const labelled = line.match(/^(where|setup|needs|before|prepare|expect(?:ed)?|result|check)\s*:\s*(.*)$/i)
    if (labelled) {
      const list = listFor(labelled[1].toLowerCase()), value = labelled[2].trim()
      if (value) { add(list, value); open = null } else { open = list; last = null }
      continue
    }
    const item = line.match(/^(\d+[.)]|[-*•])\s+(.*)$/)
    if (item) {
      if (/^\d/.test(item[1])) open = null
      add(open ?? guide.steps, item[2].trim())
      continue
    }
    // A wrapped line continues the previous item.
    const previous = last as string[] | null
    if (previous?.length) previous[previous.length - 1] += ` ${line}`
    else add(open ?? guide.steps, line)
  }
  if (!guide.none && !guide.where.length && !guide.steps.length && !guide.expect.length) return { text: details, guide: null }
  return { text: lines.slice(0, start).join("\n").trim(), guide }
}

/** Change types that add nothing a person can try in the app: version bumps, tests, docs, tooling, store listing, marketing, refactors. */
const UNTESTABLE = new Set(["release", "tests", "docs", "tooling", "aso", "marketing", "refactor"])
/**
 * Whether a change gets a mark toggle: only when it introduces something to check. A commit's own testing guide decides
 * first ("nothing to test" never, real steps always); otherwise technical change types have none.
 */
export function markable(change: Pick<Change, "type" | "details">) {
  const { guide } = splitGuide(change.details)
  if (guide) return !guide.none
  return !UNTESTABLE.has(change.type)
}
