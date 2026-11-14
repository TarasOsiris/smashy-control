import { isProduction, liveVersion, markable, platformsOf, splitGuide, STORES, TRACKS, type App, type AppsData, type Change, type Purchase, type Release, type ReleaseEvent, type TestGuide } from "./applog"
import { compareVersions, plainVersion, releaseHealth, type Analytics, type ReleaseHealth } from "./health"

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

/** A platform's versions, newest first, from the store imports. */
export function versionsOf(data: AppsData, app: App, platform: string, analytics?: Analytics, limit = 12): VersionInfo[] {
  const groups = new Map<string, Release[]>()
  for (const r of data.releases) {
    if (r.appId !== app.id || r.platform !== platform) continue
    const v = plainVersion(r.version)
    if (v) groups.set(v, [...(groups.get(v) ?? []), r])
  }
  const order = [...groups.keys()].sort((a, b) => compareVersions(b, a))
  const first = (v: string) => Math.min(...groups.get(v)!.map((r) => r.created))
  const live = liveVersion(data, app, platform), changes = data.changes.filter((c) => c.appId === app.id && touches(c, platform))
  return order.slice(0, limit).map((v, i) => {
    const previous = order[i + 1] ?? null, start = first(v)
    // The oldest known version gets the two months before it, not the whole history.
    const from = previous ? first(previous) : start - 60 * DAY
    const isLive = !!live && plainVersion(live.version) === v
    const stage: VersionInfo["stage"] = !live ? "unreleased" : isLive ? "live" : compareVersions(v, plainVersion(live.version)) > 0 ? "next" : "older"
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

/**
 * Where a platform's production stands: the release live in its store and when the build that shipped was made. Changes
 * made after that are not in production yet, so they are what testers check. The shipped build is the newest TestFlight
 * (or direct-download) build of the live version, or for Google Play the first sighting of the production build number;
 * without one, when the store entry appeared.
 */
export type ProductionCut = { platform: string; release: Release; version: string; at: number }
export function productionCut(data: AppsData, app: App, platform: string): ProductionCut | null {
  const live = liveVersion(data, app, platform)
  if (!live) return null
  const version = plainVersion(live.version)
  const same = data.releases.filter((r) => r.appId === app.id && r.platform === platform && plainVersion(r.version) === version)
  let at = live.created
  if (live.store === "play") { const builds = same.filter((r) => r.store === "play" && (!live.build || r.build === live.build)); if (builds.length) at = Math.min(...builds.map((r) => r.created)) }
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

/** One headline figure of an app: what it is now, and a short comparison or context. */
export type Kpi = { key: string; label: string; value: number | null; format: "money" | "number" | "percent" | "rating"; note?: string; change?: number | null }
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
/** Subscription snapshots the purchases import may carry (MRR, active subscriptions and trials), newest day that has them. */
type Snapshot = Purchase & { mrr?: number | null; actives?: number | null; activeTrials?: number | null }
export type Rating = { label: string; average: number | null; count: number | null }

/**
 * How an app is doing at a glance: revenue and new subscribers over the last seven days against the seven before,
 * subscription snapshots when the import carries them, the store rating, and crash-free users on each live version.
 */
export function appKpis(data: AppsData, app: App, analytics?: Analytics, ratings: Rating[] = [], now = Date.now()): Kpi[] {
  const rows = data.purchases.filter((p) => p.appId === app.id) as Snapshot[]
  const window = (from: number, to: number) => { const days = new Set(Array.from({ length: to - from }, (_, i) => utcDay(now - (from + i) * DAY))); return rows.filter((r) => days.has(r.day)) }
  const week = window(0, 7), before = window(7, 14)
  const sum = (list: Snapshot[], key: "revenue" | "subscriptions" | "trials") => list.reduce((n, r) => n + (Number(r[key]) || 0), 0)
  const change = (now: number, then: number) => (then > 0 ? (now - then) / then : null)
  const kpis: Kpi[] = []
  const latest = [...rows].sort((x, y) => y.day.localeCompare(x.day)).find((r) => r.mrr != null)
  if (latest) {
    const ago = rows.find((r) => r.day === utcDay(Date.parse(`${latest.day}T00:00:00Z`) - 30 * DAY))
    kpis.push({ key: "mrr", label: "Monthly recurring revenue", value: Number(latest.mrr), format: "money", change: ago?.mrr != null ? change(Number(latest.mrr), Number(ago.mrr)) : null, note: ago?.mrr != null ? "vs 30 days ago" : undefined })
    if (latest.actives != null) kpis.push({ key: "actives", label: "Active subscriptions", value: Number(latest.actives), format: "number", note: latest.activeTrials != null ? `and ${latest.activeTrials} in a trial` : undefined })
  }
  if (rows.length) {
    kpis.push({ key: "revenue", label: "Revenue, last 7 days", value: sum(week, "revenue"), format: "money", change: change(sum(week, "revenue"), sum(before, "revenue")), note: "vs the 7 days before" })
    kpis.push({ key: "subscriptions", label: "New subscribers, 7 days", value: sum(week, "subscriptions"), format: "number", note: `${sum(week, "trials")} trials started` })
  }
  const rated = ratings.filter((r) => r.average != null && (r.count ?? 0) > 0).sort((x, y) => (y.count ?? 0) - (x.count ?? 0))[0]
  if (rated) kpis.push({ key: "rating", label: `Rating, ${rated.label}`, value: rated.average, format: "rating", note: `${rated.count} ratings` })
  for (const p of app.platformKeys) {
    const live = liveVersion(data, app, p)
    const crash = live ? releaseHealth(analytics, app.id, [p], live.version)?.crash : null
    if (crash && crash.rate !== null) kpis.push({ key: `crash-${p}`, label: `Crash-free users, ${p === "ios" ? "iOS" : p === "android" ? "Android" : p === "mac" ? "Mac" : p} ${plainVersion(live!.version)}`, value: crash.rate, format: "percent", note: crash.before ? `${crash.before.version}: ${(crash.before.rate * 100).toFixed(1)}%` : `${crash.users} users` })
  }
  return kpis
}
