import { localDay } from "./format"

export type App = {
  id: number; slug: string; name: string; platforms: string[]; platformKeys: string[]; repos: string[]
  website: string; appStore: string; playStore: string; ascId: string; playPackage: string
  icon: string; iconAt: number; total: number; lastAt: number
}
export type Change = {
  id: number; appId: number; day: string | null; at: number; title: string; details: string; platforms: string
  source: string; repo: string; sha: string | null; url: string; author: string; coauthors: string
  type: string; minor: boolean; marked: boolean; markedAt: number | null
}
export type Release = { id: number; appId: number; platform: string; store: string; track: string; version: string; build: string; status: string; url: string; created: number; updated: number }
export type ReleaseEvent = { id: number; releaseId: number; at: number; status: string; first: number; dated: number; baseline: number; appId: number; platform: string; store: string; track: string; version: string; build: string; url: string }
export type Purchase = { appId: number; day: string; currency: string; revenue: number; transactions: number; subscriptions: number; trials: number; refunds: number; expired: number; cancellations: number | null; incomplete: number }
export type AppsData = { apps: App[]; platforms: string[]; imports: Record<string, number>; changes: Change[]; releases: Release[]; events: ReleaseEvent[]; purchases: Purchase[] }

export const PLATFORMS: Record<string, string> = { ios: "iOS", mac: "Mac", android: "Android", windows: "Windows", linux: "Linux", web: "Web" }
export const PLATFORM_ORDER = Object.keys(PLATFORMS)
export const STORES: Record<string, string> = { app_store: "App Store", testflight: "TestFlight", play: "Google Play" }
export const TRACKS: Record<string, string> = { production: "Production", beta: "Open testing", alpha: "Closed testing", internal: "Internal testing" }
const RELEASE_STATUS: Record<string, string> = {
  READY_FOR_SALE: "Released", READY_FOR_DISTRIBUTION: "Released", PROCESSING_FOR_DISTRIBUTION: "Processing for release",
  PENDING_DEVELOPER_RELEASE: "Approved · waiting for you to release", PENDING_APPLE_RELEASE: "Approved · releasing", ACCEPTED: "Approved",
  IN_REVIEW: "In review", WAITING_FOR_REVIEW: "Waiting for review", READY_FOR_REVIEW: "Ready for review", PREPARE_FOR_SUBMISSION: "Preparing for submission",
  REJECTED: "Rejected", METADATA_REJECTED: "Metadata rejected", DEVELOPER_REJECTED: "Pulled from review", INVALID_BINARY: "Invalid binary",
  REPLACED_WITH_NEW_VERSION: "Replaced by a newer version", REMOVED_FROM_SALE: "Removed from sale", DEVELOPER_REMOVED_FROM_SALE: "Removed from sale",
  NOT_APPLICABLE: "Not applicable", PROCESSING: "Processing", VALID: "Ready to test", FAILED: "Processing failed", INVALID: "Invalid", EXPIRED: "Expired",
  completed: "Released", inProgress: "Rolling out", halted: "Halted", draft: "Draft",
}
export const LIVE = new Set(["READY_FOR_SALE", "READY_FOR_DISTRIBUTION"])
export type Tone = "live" | "ready" | "pending" | "bad" | "neutral"

export function statusLabel(status: string) {
  const [word, ...rest] = String(status || "").split(" ")
  return [RELEASE_STATUS[word] || word.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()), ...rest].join(" ")
}
export function isProduction(r: { store: string; track: string; status: string }) {
  const word = String(r.status || "").split(" ")[0]
  return (r.store === "app_store" && LIVE.has(word)) || (r.store === "play" && r.track === "production" && word === "completed")
}
export function statusTone(status: string, release?: { store: string; track: string; status: string }): Tone {
  const word = String(status || "").split(" ")[0]
  if (LIVE.has(word) || (word === "completed" && release?.track === "production")) return "live"
  if (["VALID", "completed", "ACCEPTED", "PENDING_DEVELOPER_RELEASE", "PENDING_APPLE_RELEASE"].includes(word)) return "ready"
  if (["IN_REVIEW", "WAITING_FOR_REVIEW", "READY_FOR_REVIEW", "PROCESSING", "PROCESSING_FOR_DISTRIBUTION", "inProgress"].includes(word)) return "pending"
  if (["REJECTED", "METADATA_REJECTED", "INVALID_BINARY", "FAILED", "INVALID", "halted"].includes(word)) return "bad"
  return "neutral"
}

export const platformsOf = (c: Pick<Change, "platforms">) => String(c.platforms || "").split(",").filter(Boolean)
export const changeDay = (c: Pick<Change, "day" | "at">) => c.day || localDay(c.at)
export const onPlatform = (platform: string, keys: string[]) => platform === "all" || keys.includes(platform)

export type LogView = "all" | "releases" | "purchases"
export type MergedRelease = ReleaseEvent & { platforms: string[]; tracks: string[]; builds: string[] }
export type LogItem =
  | { kind: "change"; day: string; at: number; item: Change }
  | { kind: "release"; day: string; at: number; item: MergedRelease; prod: boolean }
  | { kind: "purchases"; day: string; at: number; item: Purchase }

/** Everything that happened in some apps, filtered by platform and view, before grouping by day. */
export function timeline(data: AppsData, appIds: Set<number>, platform: string, view: LogView): LogItem[] {
  const items: LogItem[] = []
  if (view === "all") for (const c of data.changes) if (appIds.has(c.appId) && onPlatform(platform, platformsOf(c))) items.push({ kind: "change", day: changeDay(c), at: Number(c.at), item: c })
  if (view === "all" || view === "releases")
    for (const e of data.events)
      if (!(e.baseline && !e.dated) && appIds.has(e.appId) && onPlatform(platform, [e.platform]))
        items.push({ kind: "release", day: localDay(e.at), at: Number(e.at), item: { ...e, platforms: [e.platform], tracks: e.store === "play" && e.track ? [e.track] : [], builds: e.build ? [e.build] : [] }, prod: isProduction(e) })
  if ((view === "all" || view === "purchases") && platform === "all")
    for (const p of data.purchases)
      if (appIds.has(p.appId) && (p.revenue || p.transactions || p.trials || p.refunds || p.expired || p.cancellations))
        items.push({ kind: "purchases", day: p.day, at: Date.parse(`${p.day}T23:59:59Z`), item: p })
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
    g.at = Math.max(g.at, x.at)
  }
  for (const g of groups.values()) { g.item.platforms.sort((a, b) => PLATFORM_ORDER.indexOf(a) - PLATFORM_ORDER.indexOf(b)); g.item.builds.sort((a, b) => Number(a) - Number(b)) }
  return out
}

/** Days newest first, each with its items newest first and release states merged. */
export function byDay(items: LogItem[]) {
  const days = new Map<string, LogItem[]>()
  for (const x of items) { if (!days.has(x.day)) days.set(x.day, []); days.get(x.day)!.push(x) }
  return [...days.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([day, list]) => ({ day, items: mergeReleases(list.sort((a, b) => b.at - a.at)) }))
}

/** A day's rows for one app: purchases, product changes, store updates, then minor changes collapsed per type when there are several. */
export function arrange(items: LogItem[]) {
  const purchases = items.filter((x) => x.kind === "purchases")
  const product = items.filter((x) => x.kind === "change" && !x.item.minor)
  const stores = items.filter((x) => x.kind === "release")
  const minor = new Map<string, Change[]>()
  for (const x of items) if (x.kind === "change" && x.item.minor) { const t = x.item.type || "feature"; if (!minor.has(t)) minor.set(t, []); minor.get(t)!.push(x.item) }
  return { purchases, product, stores, minor: [...minor.entries()] }
}

export function liveVersion(data: AppsData, app: App, platform: string) {
  const rel = data.releases.filter((x) => x.appId === app.id && x.platform === platform)
  return platform === "android" ? rel.find((x) => x.store === "play" && x.track === "production") : rel.find((x) => x.store === "app_store" && LIVE.has(x.status))
}

export function platformRows(data: AppsData, app: App, platform: string) {
  const rel = data.releases.filter((r) => r.appId === app.id && r.platform === platform).sort((x, y) => y.created - x.created)
  if (platform === "android") {
    const tracks = [...new Set(rel.filter((r) => r.store === "play").map((r) => r.track))]
    return ["production", "beta", "alpha", "internal", ...tracks].filter((t, i, all) => tracks.includes(t) && all.indexOf(t) === i)
      .map((t) => ({ label: TRACKS[t] || t, release: rel.find((r) => r.store === "play" && r.track === t) }))
  }
  const versions = rel.filter((r) => r.store === "app_store"), live = versions.find((r) => LIVE.has(r.status))
  const next = versions.find((r) => !LIVE.has(r.status) && !["REPLACED_WITH_NEW_VERSION", "REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE"].includes(r.status) && (!live || r.created > live.created))
  const build = rel.find((r) => r.store === "testflight")
  if (!versions.length && !build) return []
  return [{ label: "Live", release: live }, ...(next ? [{ label: "Next", release: next }] : []), { label: "TestFlight", release: build }]
}

/** Which imports have stopped arriving, by how long each normally takes. */
export function staleImports(imports: Record<string, number> | undefined, now = Date.now()) {
  const limits: [string, number, string][] = [["commits", 30, "commits"], ["releases", 45, "store releases"], ["purchases", 180, "purchases"]]
  return limits.filter(([key, minutes]) => imports?.[key] && now - imports[key] > minutes * 60000).map(([key, , label]) => ({ key, label, at: imports![key] }))
}
