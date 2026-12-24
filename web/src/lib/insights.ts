/** Store reviews and ratings, Apple Ads spend and uptime checks, as the host imports them (see README "App log imports"). */
import { utcDay } from "./customers"
export type Review = { appId: number; store: "app_store" | "play"; platform?: string; id: string; at: number; rating: number; title: string; body: string; territory: string; language: string; version: string; responded: boolean }
/** The latest rating of an app on a platform, storefronts combined (counts add up, averages weighted by them). */
export type RatingSummary = { appId: number; platform: string; day: string; count: number; rating: number | null; version: string; versionCount: number; versionRating: number | null; countries: string[] }
/** The all-time number of star ratings of an app on one day, platform and storefront. */
export type RatingSnapshot = { appId: number; platform: string; country: string; day: string; count: number }
/** `reviews` and `ratings` cover 180 days; `totals` counts all the reviews that the panel has, the older ones too. */
export type ReviewsData = { reviews: Review[]; ratings: RatingSnapshot[]; summary: RatingSummary[]; totals?: { appId: number; store: Review["store"]; count: number }[] }

/** One UTC day: all written reviews up to its end, those written on it, and all star ratings (null before the first snapshot). */
export type GrowthDay = { day: string; reviews: number; added: number; ratings: number | null }
/**
 * How the number of an app's written reviews and star ratings grew in one store over the last `count` days, oldest first.
 * The import reads the ratings of each storefront once or more a day. A day without a snapshot keeps the last count. A storefront
 * that the import added later counts with its first number before that, so that its old ratings do not look like growth.
 */
export function reviewGrowth(data: ReviewsData, appId: number, store: Review["store"], count: number, now = Date.now()) {
  const list = Array.from({ length: count + 1 }, (_, i) => utcDay(now - (count - i) * 86400000)), first = list[1]
  const added = new Map<string, number>(), own = data.reviews.filter((r) => r.appId === appId && r.store === store && utcDay(r.at) >= first)
  for (const r of own) added.set(utcDay(r.at), (added.get(utcDay(r.at)) ?? 0) + 1)
  const listed = data.reviews.filter((r) => r.appId === appId && r.store === store).length
  const before = Math.max(0, (data.totals?.find((t) => t.appId === appId && t.store === store)?.count ?? listed) - own.length)
  const fronts = new Map<string, RatingSnapshot[]>()
  if (store === "app_store") for (const r of data.ratings) if (r.appId === appId) { const key = `${r.platform}|${r.country}`, rows = fronts.get(key); if (rows) rows.push(r); else fronts.set(key, [r]) }
  const storefronts = [...fronts.values()].map((rows) => rows.sort((a, b) => a.day.localeCompare(b.day)))
  const ratingsSince = storefronts.length ? storefronts.map((rows) => rows[0].day).sort()[0] : null
  const ratingsOn = (day: string) => ratingsSince === null || day < ratingsSince ? null : storefronts.reduce((n, rows) => n + (rows.findLast((r) => r.day <= day) ?? rows[0]).count, 0)
  let reviews = before
  const days: GrowthDay[] = list.slice(1).map((day) => { const n = added.get(day) ?? 0; reviews += n; return { day, reviews, added: n, ratings: ratingsOn(day) } })
  const start = ratingsOn(list[0]) ?? days.find((d) => d.ratings !== null)?.ratings ?? 0
  return { days, newReviews: own.length, newRatings: (days[days.length - 1].ratings ?? start) - start, ratingsSince }
}

export type AdTotals = { spend: number; currency: string; impressions: number; taps: number; installs: number; totalInstalls: number; customers: number; trials: number; paying: number; revenue: number; costPerTrial: number | null; costPerPaying: number | null
  /** Spend and installs of the same number of days before, when the import covers all of them. */
  previous?: AdComparison | null }
type AdSums = { spend: number; installs: number }
/** Two equal runs of full days: `compared` ends yesterday, and the figures beside it are the days before those. Today is not over, so it is in neither. */
export type AdComparison = AdSums & { compared: AdSums }
/** What a campaign, ad group or keyword is now, as of the last import: Apple Ads' status (RUNNING, PAUSED, ON_HOLD …), a campaign's countries. */
export type AdState = { status?: string | null; amountCurrency?: string | null; countries?: string[] }
export type AdCampaign = AdTotals & AdState & { campaignId: number; campaign: string; firstDay: string | null; lastDay: string | null; dailyBudget?: number }
export type AdGroup = AdTotals & AdState & { campaignId: number; campaign: string; adGroupId: number; adGroup: string; bid?: number }
export type AdKeyword = AdTotals & AdState & { campaignId: number; campaign: string; adGroupId: number; adGroup: string; keywordId: number; keyword: string; matchType: string; bid?: number }
/** One campaign's delivery on one UTC day. */
export type AdDay = { day: string; campaignId: number; campaign: string; spend: number; currency: string; impressions: number; taps: number; installs: number; totalInstalls: number }
export type AdsData = {
  /** The window's first day (or the first imported day), and the window asked for (null: every imported day). */
  since: string | null; rangeDays?: number | null; updated?: number | null; currency: string; revenueCurrency: string
  /** As a row's comparison, for all campaigns; `complete` when the import covers all of the days before. */
  previous?: (AdComparison & { complete: boolean }) | null
  /** Campaign days of the last 180 days, newest first, whatever the window. */
  days?: AdDay[]
  campaigns: AdCampaign[]
  adGroups: AdGroup[]
  keywords: AdKeyword[]
  /** Customers with an Apple Ads attribution; of them first seen in the window (or since the first ad day); of those matched to a row. */
  customers: { attributed: number; sinceFirstAdDay: number; matched: number }
}

/** What the campaigns spent and brought, added up, with the return on ad spend when spend and revenue are both in USD. */
export function adTotals(ads: AdsData) {
  const sum = (key: "spend" | "impressions" | "taps" | "installs" | "trials" | "paying" | "revenue") => ads.campaigns.reduce((n, c) => n + c[key], 0)
  // Money in whole cents, so that equal spend and revenue give exactly 1× and not 0.99×.
  const cents = (v: number) => Math.round(v * 100) / 100
  const spend = cents(sum("spend")), revenue = cents(sum("revenue"))
  return { spend, impressions: sum("impressions"), taps: sum("taps"), installs: sum("installs"), trials: sum("trials"), paying: sum("paying"), revenue,
    roas: spend > 0 && ads.currency === "USD" ? revenue / spend : null }
}

export type Uptime = { uuid: string; url: string; lastCheck: number; ok: boolean; status: number; error: string; certDays: number | null; checks: number; succeeded: number; successPct: number; medianMs: number | null }

type Counts = Partial<WebsiteTraffic & { clicks: number; storeClicks: number; storeClickUsers: number }>
type Marked = Counts & { automated?: Counts }
type WebsiteTraffic = { users: number; newUsers: number; sessions: number; engagedSessions: number; pageviews: number; avgDuration: number }
/** Google Analytics' own counts; `automated` is the part of them that the import found to be probably not people. */
export type WebsitePeriod = WebsiteTraffic & { automated?: WebsiteTraffic & Pick<Counts, "storeClicks" | "storeClickUsers">
  /** Clicks on links to the app's store pages and installers, and the people who made them, once each (30d and 90d). */
  storeClicks?: number; storeClickUsers?: number }
export type WebsiteDay = WebsitePeriod & { day: string }
export type WebsiteRange = "30d" | "90d"
export type WebsiteSource = { channel: string; sourceMedium: string; users: number; sessions: number; engagedSessions: number; automated?: Counts }
export type WebsitePage = { path: string; users: number; pageviews: number; sessions: number; engagedSessions: number; avgDuration: number; automated?: Counts }
export type WebsiteCountry = { country: string; users: number; sessions: number; automated?: { users: number; sessions: number } }
export type WebsiteDevice = { device: string; users: number; sessions: number; automated?: Counts }
export type WebsiteClick = { url: string; clicks: number; users: number; automated?: Counts }
export type WebsiteSummaryRow = {
  appId: number; propertyId: string; updated: number
  summary: Partial<Record<"7d" | "prev7d" | "30d" | "90d", WebsitePeriod>>
  days: WebsiteDay[]
  clicks?: Partial<Record<WebsiteRange, WebsiteClick[]>>
}
export type WebsiteOverview = { apps: WebsiteSummaryRow[] }
export type WebsiteData = WebsiteSummaryRow & {
  sources: Partial<Record<WebsiteRange, WebsiteSource[]>>
  pages: Partial<Record<WebsiteRange, WebsitePage[]>>
  countries: Partial<Record<WebsiteRange, WebsiteCountry[]>>
  devices: Partial<Record<WebsiteRange, WebsiteDevice[]>>
}

const TRAFFIC = ["users", "newUsers", "sessions", "engagedSessions", "pageviews", "clicks", "storeClicks", "storeClickUsers"] as const
/** A period, day or breakdown row without its probably automated part, as `people` in Insights.kt. */
export function realVisits<T extends Marked>(row: T): T {
  const { automated } = row
  if (!automated) return row
  const all = row.sessions ?? 0, sessions = all - (automated.sessions ?? 0), out: Marked = { ...row, automated: undefined }
  for (const key of TRAFFIC) if (row[key] != null) out[key] = Math.max(0, row[key] - (automated[key] ?? 0))
  // Google Analytics estimates its counts, so the parts can leave more engaged sessions than sessions.
  if (out.engagedSessions != null) out.engagedSessions = Math.min(out.engagedSessions, Math.max(0, sessions))
  if (row.avgDuration != null) out.avgDuration = sessions > 0 ? Math.max(0, (row.avgDuration * all - (automated.avgDuration ?? 0) * (automated.sessions ?? 0)) / sessions) : 0
  return out as T
}
/** Website analytics without probably automated visits. */
export function withoutAutomated<T extends Omit<WebsiteSummaryRow, "appId"> & Partial<Pick<WebsiteData, "sources" | "countries" | "pages" | "devices">>>(site: T): T {
  // People are counted once per group, so a row can keep sessions when no visitors are left. Clicked links have no sessions.
  const ranked = <K extends "users" | "sessions" | "pageviews" | "clicks", R extends Marked & Record<K, number>>(by: Partial<Record<WebsiteRange, R[]>>, key: K) =>
    Object.fromEntries(Object.entries(by).map(([range, rows]) => [range, rows.map(realVisits).filter((r, i) => (r.sessions ?? r[key]) > 0 || !rows[i].automated).sort((a, b) => b[key] - a[key])]))
  return {
    ...site, days: (site.days ?? []).map(realVisits),
    summary: Object.fromEntries(Object.entries(site.summary ?? {}).map(([k, p]) => [k, realVisits(p)])),
    ...(site.sources && { sources: ranked(site.sources, "sessions") }), ...(site.countries && { countries: ranked(site.countries, "users") }),
    ...(site.pages && { pages: ranked(site.pages, "pageviews") }), ...(site.devices && { devices: ranked(site.devices, "users") }), ...(site.clicks && { clicks: ranked(site.clicks, "clicks") }),
  }
}

/** Whether an outbound link points to this app's store listing or direct download installer. */
export function storeLinkKind(url: string, app?: { ascId?: string; playPackage?: string }): "app_store" | "play" | "direct" | null {
  try {
    const u = new URL(url), host = u.hostname.toLowerCase(), path = u.pathname.toLowerCase()
    if (host === "apps.apple.com" || host === "itunes.apple.com") {
      if (app?.ascId && !path.includes(`id${app.ascId}`)) return null
      return "app_store"
    }
    if (host === "play.google.com") {
      if (app?.playPackage && u.searchParams.get("id") !== app.playPackage) return null
      return "play"
    }
    if (/\.(dmg|pkg|zip|exe|msi|apk)$/.test(path) || path.includes("/download")) return "direct"
  } catch { /* ignore */ }
  return null
}

/**
 * Clicks on this app's store listings or direct installers in a range, and the people who made them. The people come from
 * the period: added up per link, someone who used two links would count twice, so without them `users` is null.
 */
export function storeClickTotals(clicks: WebsiteClick[] = [], app?: { ascId?: string; playPackage?: string }, period?: WebsitePeriod): { clicks: number; users: number | null } {
  if (period?.storeClicks != null) return { clicks: period.storeClicks, users: period.storeClickUsers ?? null }
  return { clicks: clicks.reduce((n, c) => n + (storeLinkKind(c.url, app) ? c.clicks : 0), 0), users: null }
}

/** The last `count` days of a website, oldest first, with empty days filled in. Google Analytics counts days in the property's own time zone, so today shows only once it has figures; with `fullDays` the list always ends yesterday, like the 7-day figures. */
export function websiteDays(days: WebsiteDay[] | undefined, count: number, now = Date.now(), fullDays = false): WebsiteDay[] {
  const byDay = new Map((days ?? []).map((d) => [d.day, d])), dayAt = (ago: number) => utcDay(now - ago * 86400000)
  const last = !fullDays && byDay.has(dayAt(0)) ? 0 : 1
  return Array.from({ length: count }, (_, i) => {
    const day = dayAt(count - 1 - i + last)
    return byDay.get(day) ?? { day, users: 0, newUsers: 0, sessions: 0, engagedSessions: 0, pageviews: 0, avgDuration: 0 }
  })
}

/** "1m 24s" or "42s" for an average session duration in seconds. */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60), rem = s % 60
  return rem ? `${m}m ${rem}s` : `${m}m`
}

const PLATFORM_STORE: Record<string, string> = { ios: "App Store", mac: "Mac App Store" }
/** Ratings for the headline figures: one per platform, named after its store. */
export const ratingsFor = (data: ReviewsData | undefined, appId: number) =>
  (data?.summary ?? []).filter((s) => s.appId === appId).map((s) => ({ label: PLATFORM_STORE[s.platform] ?? s.platform, average: s.rating, count: s.count }))

/** "★★★★☆" for a 1–5 rating. */
export const stars = (rating: number) => "★".repeat(Math.max(0, Math.min(5, Math.round(rating)))) + "☆".repeat(5 - Math.max(0, Math.min(5, Math.round(rating))))
