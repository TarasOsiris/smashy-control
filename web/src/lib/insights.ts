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

const PLATFORM_STORE: Record<string, string> = { ios: "App Store", mac: "Mac App Store" }
/** Ratings for the headline figures: one per platform, named after its store. */
export const ratingsFor = (data: ReviewsData | undefined, appId: number) =>
  (data?.summary ?? []).filter((s) => s.appId === appId).map((s) => ({ label: PLATFORM_STORE[s.platform] ?? s.platform, average: s.rating, count: s.count }))

/** "★★★★☆" for a 1–5 rating. */
export const stars = (rating: number) => "★".repeat(Math.max(0, Math.min(5, Math.round(rating)))) + "☆".repeat(5 - Math.max(0, Math.min(5, Math.round(rating))))
