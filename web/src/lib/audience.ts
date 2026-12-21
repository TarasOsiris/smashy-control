/** People active per day in an app, and the paying customers among them, by platform and by where they came from. */
import { PLATFORM_ORDER, PLATFORMS } from "./applog"
import { utcDay } from "./customers"
import type { UsageRow } from "./health"

type Source = "ads" | "organic" | "unknown"
/** One UTC day's people on one platform from one source. Each person counts once a day, so rows add up. `customers` is null without RevenueCat data. */
export type AudienceDay = { day: string; platform: string; source: Source; users: number; customers: number | null }
export type AudienceData = { updated: number; days: AudienceDay[] }

export const BREAKDOWNS = ["platform", "source", "total"] as const
export type Breakdown = (typeof BREAKDOWNS)[number]
type Metric = "users" | "customers"
type Series = { key: string; label: string; color: string; average: number }
export type AudienceView = {
  series: Series[]
  /** One entry per day, oldest first; `parts` follow `series`. */
  days: { day: string; total: number; parts: number[] }[]
  /** People per full day, without today. `previous` covers the same number of days before, or is null when the import does not reach that far. */
  average: number
  previous: number | null
}

const DAY = 86400000
/** A color belongs to one platform or source, whatever else the chart shows. The order is the stack order, from the bottom. */
const SERIES: Record<Breakdown, { key: string; label: string; color: string }[]> = {
  platform: [["ios", "bg-viz-1"], ["android", "bg-viz-2"], ["mac", "bg-viz-3"], ["windows", "bg-viz-4"], ["linux", "bg-viz-5"], ["web", "bg-viz-6"]].map(([key, color]) => ({ key, color, label: PLATFORMS[key] })),
  source: [{ key: "ads", label: "Ads", color: "bg-viz-ads" }, { key: "organic", label: "Organic", color: "bg-viz-1" }, { key: "unknown", label: "Unknown", color: "bg-viz-none" }],
  total: [{ key: "total", label: "Total", color: "bg-viz-1" }],
}

/** Results an app reports to PostHog that the Analytics tab counts per day. The host import reads the same events (OUTCOME_EVENTS in scripts/maintenance.py). */
export const OUTCOMES = [
  { event: "transcription_completed", title: "Captions generated", description: "Times the app generated captions without an error that day. One person can count more than one time.", noun: "caption generations" },
] as const

/**
 * One outcome event's daily counts in an app in the shape of audience rows, so the same chart can show them. Each day the
 * import covered (a day with active people) gets a zero row too, so days without the event count as 0 in the averages.
 */
export const outcomeDays = (rows: UsageRow[], app: number, event: string): AudienceDay[] =>
  rows.filter(([appId, , , version, name]) => appId === app && (name === event || (name === "$active" && !version)))
    .map(([, day, platform, , name, count]) => ({ day, platform, source: "unknown", users: name === event ? count : 0, customers: null }))

/** The platforms the app has people on, in the order the panel lists platforms. */
export const audiencePlatforms = (rows: AudienceDay[]) => PLATFORM_ORDER.filter((p) => rows.some((r) => r.platform === p))

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0)

export function audienceView(rows: AudienceDay[], metric: Metric, by: Breakdown, platform: string, count: number, now = Date.now()): AudienceView {
  const today = utcDay(now)
  const byDay = new Map<string, Map<string, number>>()
  // Days without RevenueCat data have an unknown number of customers, not zero.
  const known = rows.filter((r) => r[metric] !== null)
  for (const r of known) {
    if (platform !== "all" && r.platform !== platform) continue
    const day = byDay.get(r.day) ?? new Map<string, number>()
    for (const key of by === "total" ? ["total"] : ["total", r[by]]) day.set(key, (day.get(key) ?? 0) + (r[metric] ?? 0))
    byDay.set(r.day, day)
  }
  const at = (day: string, key: string) => byDay.get(day)?.get(key) ?? 0
  const total = (day: string) => at(day, "total")
  // Days before the first import are unknown, not zero.
  const first = known.reduce((min, r) => (r.day < min ? r.day : min), today)
  const list = Array.from({ length: count }, (_, i) => utcDay(now - (count - 1 - i) * DAY))
  const full = list.filter((d) => d >= first && d < today)
  const used = SERIES[by].filter((s) => by === "total" || list.some((d) => at(d, s.key)))
  const before = full.map((d) => utcDay(Date.parse(d) - full.length * DAY))
  return {
    series: used.map((s) => ({ ...s, average: mean(full.map((d) => at(d, s.key))) })),
    days: list.map((day) => ({ day, total: total(day), parts: used.map((s) => at(day, s.key)) })),
    average: mean(full.map(total)),
    previous: before[0] >= first ? mean(before.map(total)) : null,
  }
}

/** A round axis maximum at or above a value, so that its half is a whole number: 4, 6, 8, 10, 12, 16, 20, 30 … */
export function axisMax(value: number) {
  if (value <= 4) return 4
  const unit = 10 ** Math.floor(Math.log10(value))
  return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((n) => Math.round(n * unit)).find((n) => n >= value && n % 2 === 0)!
}
