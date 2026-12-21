/** People active per day in an app, and the paying customers among them, by platform and by where they came from. */
import { PLATFORM_ORDER, PLATFORMS, reachesUsers, type ReleaseEvent } from "./applog"
import { utcDay } from "./customers"
import { plainVersion, type UsageRow } from "./health"

type Source = "ads" | "organic" | "unknown"
/**
 * One UTC day's people on one platform from one source. Each person counts once a day, so rows add up. `customers` is null without
 * RevenueCat data. The people who installed the app that day count on their install platform: `installs` (null for days imported
 * before installs were counted), the ones that did the app's key result in 24 hours (`activated`) and the ones active again 1, 7 and
 * 30 days later (0 until that day comes).
 */
export type AudienceDay = { day: string; platform: string; source: Source; users: number; customers: number | null; installs?: number | null } & Partial<Record<Cohort, number>>
/** A part of a day's installs: activated, or active again 1, 7 or 30 days later. */
export type Cohort = "activated" | "d1" | "d7" | "d30"
export type AudienceData = { updated: number; days: AudienceDay[] }

export const BREAKDOWNS = ["platform", "source", "total"] as const
export type Breakdown = (typeof BREAKDOWNS)[number]
type Metric = "users" | "customers" | "installs"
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

/**
 * Results an app reports to PostHog that the Analytics tab counts per day. The host import reads the same events (OUTCOME_EVENTS in
 * scripts/maintenance.py). `failure` is the event of a try that failed: a second chart shows the share of tries without one.
 */
export const OUTCOMES = [
  { event: "transcription_completed", title: "Captions generated", description: "Times the app generated captions without an error that day. One person can count more than one time.", noun: "caption generations",
    failure: "transcription_failed", success: "Caption success", tries: "caption runs" },
  { event: "video_exported", title: "Videos exported", description: "Videos the app saved without an error that day. One person can count more than one time.", noun: "exports",
    failure: "export_failed", success: "Export success", tries: "exports" },
] as const
/** How long a result took (TIMINGS in scripts/maintenance.py): the daily median and 90th percentile per platform. */
export const TIMINGS = [{ name: "transcription_completed.seconds", title: "Caption time", description: "Seconds from the start of caption generation to the captions, for the runs without an error.", noun: "caption runs" }] as const
/** The result that activates a new person when it comes in the 24 hours after the install (ACTIVATION in scripts/maintenance.py). */
export const ACTIVATION: Record<string, string> = { "captions-bro": "exported a video" }

/**
 * One outcome event's daily counts in an app in the shape of audience rows, so the same chart can show them. Each day the
 * import covered (a day with active people) gets a zero row too, so days without the event count as 0 in the averages.
 */
export const outcomeDays = (rows: UsageRow[], app: number, event: string): AudienceDay[] =>
  rows.filter(([appId, , , version, name]) => appId === app && (name === event || (name === "$active" && !version)))
    .map(([, day, platform, , name, count]) => ({ day, platform, source: "unknown", users: name === event ? count : 0, customers: null }))

/** A version that went live in its store (App Store, Google Play production or direct download) on a UTC day. */
export type ReleaseMark = { day: string; platform: string; version: string; named: boolean }
/**
 * An app's production releases, oldest first: the first time each version of a platform went live, for Google Play when its
 * staged rollout started. `events` must hold each version's first live event. Without a version name, the build names the release (`named` false).
 * A version gets no mark when its first live date is not known: the first store import found it live without a date
 * (an undated baseline), or the date comes from its version-bump commit (dated 2).
 */
export function releaseMarks(events: ReleaseEvent[], app: number): ReleaseMark[] {
  const first = new Map<string, ReleaseEvent & { name: string }>()
  for (const e of events) {
    const name = plainVersion(e.version) || e.build
    if (e.appId !== app || !name || !reachesUsers(e)) continue
    const key = `${e.platform} ${name}`, seen = first.get(key)
    if (!seen || e.at < seen.at) first.set(key, { ...e, name })
  }
  return [...first.values()].filter((e) => !(e.baseline && !e.dated) && e.dated !== 2).sort((a, b) => a.at - b.at)
    .map((e) => ({ day: utcDay(e.at), platform: e.platform, version: e.name, named: !!plainVersion(e.version) }))
}

/** The releases of the platforms that have data in a chart's rows from `since` (a UTC day): a line for a platform without bars says nothing. */
export function releasesWithData<T extends { day: string; platform: string }>(marks: ReleaseMark[], rows: T[], has: (row: T) => boolean, since: string) {
  const shown = new Set(rows.filter((r) => r.day >= since && has(r)).map((r) => r.platform))
  return marks.filter((m) => shown.has(m.platform))
}

/** The platforms the app has people on, in the order the panel lists platforms. */
export const audiencePlatforms = (rows: AudienceDay[]) => PLATFORM_ORDER.filter((p) => rows.some((r) => r.platform === p))

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0)
const firstDay = (rows: { day: string }[], today: string) => rows.reduce((min, r) => (r.day < min ? r.day : min), today)
/**
 * The last `count` days, oldest first; the full days among them from `first` up to `last`, without today; and as many days just
 * before those, or null when the data (from `first`) does not reach that far.
 */
function period(first: string, count: number, now: number, last = utcDay(now)) {
  const today = utcDay(now), list = Array.from({ length: count }, (_, i) => utcDay(now - (count - 1 - i) * DAY))
  const full = list.filter((d) => d >= first && d < today && d <= last), before = full.map((d) => utcDay(Date.parse(d) - full.length * DAY))
  return { list, full, before: before.length && before[0] >= first ? before : null }
}

export function audienceView(rows: AudienceDay[], metric: Metric, by: Breakdown, platform: string, count: number, now = Date.now()): AudienceView {
  const today = utcDay(now)
  const byDay = new Map<string, Map<string, number>>()
  // Days without RevenueCat data have an unknown number of customers, and days imported before installs were counted unknown installs: not zero.
  const known = rows.filter((r) => r[metric] != null)
  for (const r of known) {
    if (platform !== "all" && r.platform !== platform) continue
    const day = byDay.get(r.day) ?? new Map<string, number>()
    for (const key of by === "total" ? ["total"] : ["total", r[by]]) day.set(key, (day.get(key) ?? 0) + (r[metric] ?? 0))
    byDay.set(r.day, day)
  }
  const at = (day: string, key: string) => byDay.get(day)?.get(key) ?? 0
  const total = (day: string) => at(day, "total")
  // Days before the first import are unknown, not zero.
  const { list, full, before } = period(firstDay(known, today), count, now)
  const used = SERIES[by].filter((s) => by === "total" || list.some((d) => at(d, s.key)))
  return {
    series: used.map((s) => ({ ...s, average: mean(full.map((d) => at(d, s.key))) })),
    days: list.map((day) => ({ day, total: total(day), parts: used.map((s) => at(day, s.key)) })),
    average: mean(full.map(total)),
    previous: before && mean(before.map(total)),
  }
}

/** A round axis maximum at or above a value, so that its half is a whole number: 4, 6, 8, 10, 12, 16, 20, 30 … */
export function axisMax(value: number) {
  if (value <= 4) return 4
  const unit = 10 ** Math.floor(Math.log10(value))
  return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((n) => Math.round(n * unit)).find((n) => n >= value && n % 2 === 0)!
}

/** The widest a version label above the bars can be, in pixels: a longer one is cut off with an ellipsis. */
export const LABEL_WIDTH = 64
/** The space between two version labels, in pixels. */
const LABEL_SPACE = 4
/** The text of a version label: one release, and how many more went live that day. */
export const labelText = (marks: ReleaseMark[]) => `${marks[0].version}${marks.length > 1 ? ` +${marks.length - 1}` : ""}`
/** About how wide a label is in pixels: the platform icon, then about 5.5 pixels for each character of 10-pixel text. */
export const labelWidth = (text: string) => Math.min(LABEL_WIDTH, Math.ceil(13 + text.length * 5.5))
export type Label = { i: number; share: number; align: "start" | "center" | "end" }
/**
 * Where version labels go above the bars, newest release first. A label centers on its line, or starts or ends at the line
 * near an edge of the plot, so it stays inside. A label that would touch a newer one gets none: its line and the readout stay.
 */
export function placeLabels(marked: { i: number; width: number }[], count: number, measured: number): Label[] {
  // Before the plot is measured, a widest label gets a sixth of the range.
  const width = measured || (count * LABEL_WIDTH) / 6, out: Label[] = []
  let free = Infinity
  for (const { i, width: w } of [...marked].reverse()) {
    const share = (i + 0.5) / count, x = share * width
    const align = x < w / 2 ? "start" : x > width - w / 2 ? "end" : "center"
    const left = align === "start" ? x : align === "end" ? x - w : x - w / 2
    if (left + w + LABEL_SPACE > free) continue
    out.push({ i, share, align }); free = left
  }
  return out
}

/**
 * Results per active user for a platform (or "all") over the full days of the last `count` days that both lists cover: the sum of
 * results divided by the sum of each day's active people. Null without active people on those days.
 */
export function perActiveUser(results: AudienceDay[], people: AudienceDay[], platform: string, count: number, now = Date.now()) {
  const today = utcDay(now), start = utcDay(now - (count - 1) * DAY), on = (r: AudienceDay) => r.day >= start && r.day < today && (platform === "all" || r.platform === platform)
  const days = (rows: AudienceDay[]) => new Set(rows.filter(on).map((r) => r.day))
  const inPeople = days(people), covered = new Set([...days(results)].filter((d) => inPeople.has(d)))
  const sum = (rows: AudienceDay[]) => rows.filter((r) => on(r) && covered.has(r.day)).reduce((n, r) => n + r.users, 0)
  const users = sum(people)
  return users > 0 ? sum(results) / users : null
}

/** A share per UTC day, platform and source: `num` of `den`, such as caption runs without an error of all runs, or new people who came back. */
export type RateRow = { day: string; platform: string; source: Source; num: number; den: number }
type Share = { num: number; den: number }
export type RateView = {
  series: (Omit<Series, "average"> & Share)[]
  /** One entry per day, oldest first; `parts` follow `series`. A day after `last` is not known yet: it has no share. */
  days: ({ day: string; known: boolean; parts: Share[] } & Share)[]
  /** The share over the full known days, without today, and over the same number of days before (null when the data does not reach that far). */
  rate: number | null
  previous: number | null
}
export const share = ({ num, den }: Share) => (den > 0 ? num / den : null)
const add = (a: Share, b: Share) => ({ num: a.num + b.num, den: a.den + b.den })
const NONE: Share = { num: 0, den: 0 }

/** The share per day of the last `count` days for a platform (or "all"), split by platform or source. Days after `last` are not known yet. */
export function rateView(rows: RateRow[], by: Breakdown, platform: string, count: number, last?: string, now = Date.now()): RateView {
  const today = utcDay(now), shown = rows.filter((r) => r.den > 0 && (platform === "all" || r.platform === platform))
  const byDay = new Map<string, Map<string, Share>>()
  for (const r of shown) {
    const day = byDay.get(r.day) ?? new Map<string, Share>()
    for (const key of by === "total" ? ["total"] : ["total", r[by]]) day.set(key, add(day.get(key) ?? NONE, r))
    byDay.set(r.day, day)
  }
  const at = (day: string, key: string) => byDay.get(day)?.get(key) ?? NONE
  const end = last ?? today
  // The period before ends where this one starts, with as many known days.
  const { list, full, before } = period(firstDay(shown, today), count, now, end)
  const used = SERIES[by].filter((s) => by === "total" || list.some((d) => d <= end && at(d, s.key).den))
  const pooled = (days: string[], key = "total") => days.reduce((sum, d) => add(sum, at(d, key)), NONE)
  return {
    series: used.map((s) => ({ ...s, ...pooled(full, s.key) })),
    days: list.map((day) => ({ day, known: day <= end, ...(day <= end ? at(day, "total") : NONE), parts: used.map((s) => (day <= end ? at(day, s.key) : NONE)) })),
    rate: share(pooled(full)),
    previous: before && share(pooled(before)),
  }
}

/**
 * The share of tries of a result that ended without an error, per UTC day and platform: `done` events of `done` plus `failure` events.
 * A platform that never reported the failure event is left out, because it may not send that event.
 */
export function successRows(rows: UsageRow[], app: number, done: string, failure: string): RateRow[] {
  const out = new Map<string, RateRow>(), failing = new Set<string>()
  for (const [appId, day, platform, , event, count] of rows) {
    if (appId !== app || (event !== done && event !== failure)) continue
    if (event === failure) failing.add(platform)
    const row = out.get(`${day} ${platform}`) ?? { day, platform, source: "unknown", num: 0, den: 0 }
    out.set(`${day} ${platform}`, { ...row, num: row.num + (event === done ? count : 0), den: row.den + count })
  }
  return [...out.values()].filter((r) => failing.has(r.platform))
}

/** The part of each day's installs that was activated or came back. */
export const cohortRows = (rows: AudienceDay[], part: Cohort): RateRow[] =>
  rows.filter((r) => r.installs).map((r) => ({ day: r.day, platform: r.platform, source: r.source, num: r[part] ?? 0, den: r.installs! }))

/** The days after the install day that a return counts on. */
export const RETURN_DAYS = { d1: 1, d7: 7, d30: 30 } as const
/** The last install day whose part is known: a person has 24 hours to be activated, and "came back 7 days later" needs that day to end. */
export const cohortLast = (part: Cohort, now = Date.now()) => utcDay(now - ((part === "activated" ? 1 : RETURN_DAYS[part]) + 1) * DAY)

/** A timing per UTC day and platform, in seconds: the median, the 90th percentile and the number of timed events. Platform "all" holds the quantiles of all platforms together. */
export type TimeRow = { day: string; platform: string; p50: number; p90: number; runs: number }
export function timeRows(rows: UsageRow[], app: number, name: string): TimeRow[] {
  const out = new Map<string, TimeRow>()
  for (const [appId, day, platform, version, event, ms, runs] of rows) {
    const quantile = appId === app && !version && event.startsWith(`${name}:`) ? event.slice(name.length + 1) : ""
    if (quantile !== "p50" && quantile !== "p90") continue
    const row = out.get(`${day} ${platform}`) ?? { day, platform, p50: 0, p90: 0, runs }
    out.set(`${day} ${platform}`, { ...row, [quantile]: ms / 1000 })
  }
  return [...out.values()]
}
export type TimeView = {
  series: (Omit<Series, "average"> & { value: number | null })[]
  days: { day: string; value: number | null; runs: number; parts: (number | null)[] }[]
  /** The mean of the full days' values, without today, and of the same number of days before (null when the data does not reach that far). */
  average: number | null
  previous: number | null
}
/**
 * One quantile of a timing per day for a platform (or "all", from the rows of all platforms together), with each platform's own
 * quantile as the parts when `byPlatform`.
 */
export function timeView(rows: TimeRow[], quantile: "p50" | "p90", byPlatform: boolean, platform: string, count: number, now = Date.now()): TimeView {
  const byKey = new Map(rows.filter((r) => r.runs > 0).map((r) => [`${r.day} ${r.platform}`, r]))
  const value = (day: string, key: string) => byKey.get(`${day} ${key}`)?.[quantile] ?? null
  const { list, full, before } = period(firstDay(rows.filter((r) => r.runs > 0 && r.platform === platform), utcDay(now)), count, now)
  const used = byPlatform ? SERIES.platform.filter((s) => (platform === "all" || s.key === platform) && list.some((d) => byKey.has(`${d} ${s.key}`))) : []
  const average = (days: string[], key: string) => { const values = days.map((d) => value(d, key)).filter((v) => v !== null); return values.length ? mean(values) : null }
  return {
    series: used.map((s) => ({ ...s, value: average(full, s.key) })),
    days: list.map((day) => ({ day, value: value(day, platform), runs: byKey.get(`${day} ${platform}`)?.runs ?? 0, parts: used.map((s) => value(day, s.key)) })),
    average: average(full, platform),
    previous: before && average(before, platform),
  }
}
