/** Pumf.it App Review reports: the weekly market and ASO report of each market (an app in one store country). */
import { PLATFORMS, type Tone } from "./applog"

export type AsoMetric = { key: string; label: string; value: number | null; of?: number | null; note?: string | null }
export type AsoKeyword = { keyword: string; ranks?: Record<string, number | null>; leader?: string | null; verdict?: string; reason?: string; suggested?: boolean }
export type AsoCheck = { key: string; label: string; status: string; finding: string }
export type AsoRecommendation = { key: string; type?: string; target?: string; priority?: number; action: string; why?: string; effort?: string; watch_metric?: string; expected?: string }
export type AsoResult = { rec_key: string; verdict: string; evidence?: string; action?: string; done_at?: string; before?: number | null; after?: number | null }
export type AsoCompetitor = { app_id: string; name: string; rating?: number | null; reviews?: string; position?: string; why_relevant?: string }
export type AsoListing = { lang: string; store_country?: string; title?: string; subtitle?: string | null; keywords?: string | null; short_description?: string | null; removed?: { word: string; reason: string }[]; chars?: Record<string, number> }
export type AsoTheme = { id: string; label: string; kind: string; count: number; share?: number; avg_rating?: number | null; trend?: string | null; quotes?: { text: string; rating?: number; date?: string }[] }
export type AsoVoiceApp = { id: string; name: string; role: string; n: number; avg_rating?: number | null; themes?: AsoTheme[] }
export type AsoStrategy = { title?: string; subtitle?: string; keywords?: string; short_description?: string; covers?: number; of?: number; facts?: string[]; impact?: { impressions?: number; installs?: number; gained?: string[]; lost?: number } }
export type AsoReport = {
  summary?: { verdict?: string; headline?: string; bullets?: string[] }
  metrics?: AsoMetric[]
  checks?: AsoCheck[]
  recommendations?: AsoRecommendation[]
  results?: AsoResult[]
  data_warnings?: string[]
  niche?: { definition?: string; demand?: string; demand_note?: string; competition?: string; competition_note?: string; competitors?: AsoCompetitor[]; gaps?: string[] }
  metadata?: { listings?: AsoListing[] }
  listing_now?: Record<string, { title?: string; subtitle?: string | null; short_description?: string | null }>
  keywords?: AsoKeyword[]
  /** Google interest per keyword, keyed in lower case. */
  keyword_trends?: { items?: Record<string, { stats?: { change_pct?: number | null } }> }
  voices?: { actions?: { app_id?: string; action: string; target?: string }[]; apps?: AsoVoiceApp[] }
  unused?: { total?: number; items?: { phrase: string; potential?: string; reason?: string; google_volume?: number | null }[] }
  strategies?: { items?: Record<string, Record<string, AsoStrategy>> }
}
export type AsoRun = { runId: number; dataDate: string; verdict: string; metrics: AsoMetric[]; ranks: Record<string, Record<string, number | null>> }
export type AsoMarket = {
  market: number; platform: string; storeId: string; country: string; name: string; runId: number; dataDate: string; finishedAt: number; schemaVersion: number; updated: number
  report: AsoReport; history: AsoRun[]
}
export type AsoData = { appId: number; markets: AsoMarket[] }
export type AsoBrief = Omit<AsoMarket, "report" | "history"> & { summary?: AsoReport["summary"]; metrics?: AsoMetric[]; recommendations: number }
export type AsoOverview = { apps: { appId: number; markets: AsoBrief[] }[] }

const VERDICTS: Record<string, [string, Tone]> = {
  fix_first: ["Fix first", "pending"], grow: ["Grow", "live"], hold: ["Hold", "ready"], keep: ["Keep going", "live"], keep_going: ["Keep going", "live"],
  pivot: ["Rethink", "bad"], stop: ["Rethink", "bad"],
}
export const humanize = (v: string) => v.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase())
/** The report's verdict as a label and tone: fix_first is "Fix first" in amber, grow is green. */
export const verdictLabel = (v?: string): [string, Tone] => VERDICTS[v ?? ""] ?? [v ? humanize(v) : "No verdict", "neutral"]
export const keywordTone = (verdict?: string): Tone => verdict === "target" ? "ready" : verdict === "keep" ? "live" : verdict === "drop" ? "bad" : "neutral"
/** Outcome of last report's advice: worked is good, no change is amber, worse is red. */
export function resultTone(verdict: string): Tone {
  if (/work|improv|up|better|success/.test(verdict)) return "live"
  if (/worse|down|drop|fail/.test(verdict)) return "bad"
  return "pending"
}
export const marketLabel = (m: Pick<AsoMarket, "platform" | "country">) => `${PLATFORMS[m.platform] ?? humanize(m.platform)} · ${m.country.toUpperCase()}`

/** Chart positions count down to better; everything else (rating, ratings, keywords ranked) counts up. */
export const lowerIsBetter = (key: string) => key.includes("chart_rank")
/** A metric's values over the report history, oldest first. */
export function metricSeries(history: AsoRun[], key: string) {
  return [...history].reverse().map((r) => r.metrics.find((m) => m.key === key)?.value ?? null)
}
/** The metric's change against the previous report, signed so that positive is better. */
export function metricDelta(history: AsoRun[], metric: AsoMetric) {
  const before = history[1]?.metrics.find((m) => m.key === metric.key)?.value
  if (metric.value == null || before == null) return null
  const d = metric.value - before
  return lowerIsBetter(metric.key) ? -d : d
}

/** How a keyword's rank changed since the previous report: newly tracked, moved, entered or dropped out of the top 200. */
export type RankChange = "new" | "moved" | "entered" | "dropped" | null
export type KeywordRow = AsoKeyword & { rank: number | null; improved: number | null; change: RankChange; series: (number | null)[]; trend: number | null }
/**
 * The keyword table for one store country: rank now, places gained (positive) or lost since the previous report and how
 * the rank changed, the rank over the report history oldest first, and the change of Google interest over the last year.
 * Targets first, then kept and dropped keywords, best ranked first.
 */
export function keywordRows(m: AsoMarket): KeywordRow[] {
  const order: Record<string, number> = { target: 0, keep: 1, drop: 2 }
  const trends = m.report.keyword_trends?.items ?? {}
  return (m.report.keywords ?? []).map((k) => {
    const rank = k.ranks?.[m.country] ?? null
    const before = m.history[1]?.ranks?.[k.keyword]
    const previous = before === undefined ? undefined : before[m.country] ?? null
    const improved = rank != null && previous != null ? previous - rank : null
    const change: RankChange = previous === undefined ? "new" : improved ? "moved" : rank != null && previous == null ? "entered" : rank == null && previous != null ? "dropped" : null
    const series = [...m.history].reverse().map((r) => r.ranks?.[k.keyword]?.[m.country] ?? null)
    return { ...k, rank, improved, change, series, trend: trends[k.keyword.toLowerCase()]?.stats?.change_pct ?? null }
  }).sort((a, b) => (order[a.verdict ?? ""] ?? 3) - (order[b.verdict ?? ""] ?? 3) || (a.rank ?? 999) - (b.rank ?? 999))
}

/** A competitor's store page, for App Store and Google Play markets. */
export function storeLink(platform: string, country: string, id: string) {
  if (platform === "android") return /^[A-Za-z0-9_.]+$/.test(id) ? `https://play.google.com/store/apps/details?id=${id}&gl=${country}` : null
  return /^\d+$/.test(id) ? `https://apps.apple.com/${country}/app/id${id}${platform === "mac" ? "?platform=mac" : ""}` : null
}

export const STRATEGY_LABEL: Record<string, string> = { installs: "Max installs", reach: "Max impressions", balanced: "Balanced", battle: "Competitor battle" }
