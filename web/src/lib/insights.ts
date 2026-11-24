/** Store reviews and ratings, Apple Ads spend and uptime checks, as the host imports them (see README "App log imports"). */
export type Review = { appId: number; store: "app_store" | "play"; platform?: string; id: string; at: number; rating: number; title: string; body: string; territory: string; language: string; version: string; responded: boolean }
/** The latest rating of an app on a platform, storefronts combined (counts add up, averages weighted by them). */
export type RatingSummary = { appId: number; platform: string; day: string; count: number; rating: number | null; version: string; versionCount: number; versionRating: number | null; countries: string[] }
export type ReviewsData = { reviews: Review[]; ratings: unknown[]; summary: RatingSummary[] }

export type AdTotals = { spend: number; currency: string; impressions: number; taps: number; installs: number; totalInstalls: number; customers: number; trials: number; paying: number; revenue: number; costPerTrial: number | null; costPerPaying: number | null }
export type AdsData = {
  since: string | null; currency: string; revenueCurrency: string
  campaigns: (AdTotals & { campaignId: number; campaign: string; firstDay: string; lastDay: string })[]
  adGroups: (AdTotals & { campaignId: number; campaign: string; adGroupId: number; adGroup: string })[]
  keywords: (AdTotals & { campaignId: number; campaign: string; adGroupId: number; adGroup: string; keywordId: number; keyword: string; matchType: string })[]
  customers: { attributed: number; sinceFirstAdDay: number; matched: number }
}

export type Uptime = { uuid: string; url: string; lastCheck: number; ok: boolean; status: number; error: string; certDays: number | null; checks: number; succeeded: number; successPct: number; medianMs: number | null }

export type WebsitePeriod = { users: number; newUsers: number; sessions: number; engagedSessions: number; pageviews: number; avgDuration: number }
export type WebsiteDay = WebsitePeriod & { day: string }
export type WebsiteRange = "30d" | "90d"
export type WebsiteSource = { channel: string; sourceMedium: string; users: number; sessions: number; engagedSessions: number }
export type WebsitePage = { path: string; users: number; pageviews: number; sessions: number; engagedSessions: number; avgDuration: number }
export type WebsiteCountry = { country: string; users: number; sessions: number }
export type WebsiteDevice = { device: string; users: number; sessions: number }
export type WebsiteClick = { url: string; clicks: number; users: number }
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

/** Total outbound clicks to this app's store listings or direct installers in a range. */
export function storeClickTotals(clicks: WebsiteClick[] = [], app?: { ascId?: string; playPackage?: string }) {
  let total = 0, users = 0
  for (const c of clicks) if (storeLinkKind(c.url, app)) { total += c.clicks; users += c.users }
  return { clicks: total, users }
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
