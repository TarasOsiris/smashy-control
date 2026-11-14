/**
 * App health from PostHog and Sentry: how many people run each version, how often its actions fail and how many stay
 * crash-free, the days when a failure suddenly hit many more people than usual, and new crashes and errors. Rates count
 * people, not events, so one person retrying the same failing export twenty times reads as one person.
 */

/** One app version on one platform over the last 90 days; the empty version holds the platform's totals. Events map to [count, people]. */
export type VersionStats = { appId: number; platform: string; version: string; firstSeen: number; lastSeen: number; users: number; weekUsers: number; events: Record<string, [number, number]> }
/** A day's figure: [app, day (UTC), platform, version, event, events, people]. `$active` rows (no version) hold the people active that day. */
export type UsageRow = [number, string, string, string, string, number, number]
/** One release on one platform from Sentry: its sessions, people, crash-free rates and the issues it introduced (`url` lists them). */
export type CrashFree = { appId: number; platform: string; version: string; release: string; sessions: number; users: number; crashFreeUsers: number | null; crashFreeSessions: number | null; newIssues: number; url: string }
/** An error or crash Sentry grouped: the release it first appeared in, and everyone it has hit so far. */
export type Issue = { appId: number; id: string; shortId: string; platform: string; title: string; culprit: string; level: string; unhandled: number; status: string; substatus: string; firstSeen: number; lastSeen: number; events: number; users: number; version: string; url: string }
export type Analytics = { versions: VersionStats[]; days: UsageRow[]; crashFree?: CrashFree[]; issues?: Issue[] }

export const POSTHOG = "https://us.posthog.com"
/** Fewer people than this on a version or behind an action and its rates say little. */
export const MIN_PEOPLE = 20
const FAILURE = /(_failed|_timed_out)$|^\$exception$/
export const isFailure = (event: string) => FAILURE.test(event)
/** The event that counts attempts of a failure: export_failed is an attempt of export_started. */
export const attemptOf = (event: string) => event.replace(/(_failed|_timed_out)$/, "_started")

/** "export_failed" → "Export failures", "entitlement_resolve_timed_out" → "Entitlement resolve timeouts". */
export function failureLabel(event: string) {
  if (event === "$exception") return "Exceptions"
  const base = event.replace(/(_failed|_timed_out)$/, "").replace(/_/g, " ").replace(/\b(mcp|api|ui|ai|url)\b/gi, (w) => w.toUpperCase())
  return `${base.charAt(0).toUpperCase()}${base.slice(1)} ${event.endsWith("_timed_out") ? "timeouts" : "failures"}`
}

/** A store version as the app reports it: Google Play release names can wrap it ("2 (1.1)"). */
export const plainVersion = (v: string) => (String(v || "").match(/\(([\d.]+)\)\s*$/)?.[1] ?? String(v || "")).trim()
export function compareVersions(a: string, b: string) {
  const x = a.split(/\D+/).filter(Boolean).map(Number), y = b.split(/\D+/).filter(Boolean).map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/** "95.4%", "100%": crash-free rates live close to 100%, so they keep a decimal. */
export function percentFine(rate: number) {
  const p = rate * 100
  return p >= 99.95 ? "100%" : `${p.toFixed(1)}%`
}

/** "8%", "0.4%", "0%". */
export function percent(rate: number) {
  const p = rate * 100
  return p === 0 ? "0%" : p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`
}

type Totals = { users: number; weekUsers: number; events: Record<string, [number, number]> }
/** A version's figures over several platforms: each person uses the app on one platform, so people add up. */
function combine(rows: VersionStats[]): Totals {
  const events: Record<string, [number, number]> = {}
  for (const r of rows) for (const [name, [n, people]] of Object.entries(r.events ?? {})) { const e = (events[name] ??= [0, 0]); e[0] += n; e[1] += people }
  return { users: rows.reduce((n, r) => n + r.users, 0), weekUsers: rows.reduce((n, r) => n + r.weekUsers, 0), events }
}

/** How many of whom a failure hit: of the people who started the action when the app records attempts, otherwise of everyone on the version. */
export type Share = { failed: number; of: number; rate: number }
function share(t: Totals, event: string, attempts: boolean): Share {
  const failed = t.events[event]?.[1] ?? 0, of = attempts ? t.events[attemptOf(event)]?.[1] ?? 0 : t.users
  return { failed, of, rate: of ? Math.min(1, failed / of) : 0 }
}
/** Whether a failure is measured against attempts: `$exception` has no `_started` event, so it never is (it would count itself). */
const hasAttempts = (event: string, ...totals: (Totals | null)[]) => attemptOf(event) !== event && totals.some((t) => !!t?.events[attemptOf(event)])

export type HealthLine = { event: string; label: string; attempts: boolean; now: Share; events: number; tries: number | null; before: Share | null; tone: "better" | "worse" | null }
/** Sentry's view of a release: the share of its people who never crashed, next to the version before it, and the issues it introduced. */
export type CrashLine = { users: number; rate: number | null; before: { version: string; rate: number; users: number } | null; tone: HealthLine["tone"]; newIssues: number; url: string }
/** Of the people who saw the paywall on a version (`$paywall`), the share who started a trial or bought (`$purchase`), next to the version before it. */
export type ConversionLine = { now: Share; before: Share | null; tone: HealthLine["tone"] }
export type ReleaseHealth = { version: string; platforms: string[]; posthog: boolean; users: number; weekUsers: number; share: number | null; previous: string | null; lines: HealthLine[]; early: boolean; crash: CrashLine | null; conversion?: ConversionLine | null }

/**
 * Better or worse only when the change is large (three points and half again, or down by 40%) and unlikely to be chance:
 * a two-proportion z-test of at least 2, with at least three people affected on one side.
 */
function tone(now: Share, before: Share | null): HealthLine["tone"] {
  if (!before || Math.max(now.failed, before.failed) < 3) return null
  const pooled = (now.failed + before.failed) / (now.of + before.of), error = Math.sqrt(pooled * (1 - pooled) * (1 / now.of + 1 / before.of))
  const diff = now.rate - before.rate
  if (!error || Math.abs(diff / error) < 2) return null
  if (diff >= 0.03 && now.rate >= before.rate * 1.5) return "worse"
  if (-diff >= 0.03 && now.rate <= before.rate * 0.6) return "better"
  return null
}

/**
 * How a released version is doing on some platforms: people on it (and their share of the platforms' people this
 * week), and each failure's rate next to the version it follows, the newest older one enough people used.
 */
export function releaseHealth(a: Analytics | undefined, appId: number, platforms: string[], version: string): ReleaseHealth | null {
  const v = plainVersion(version)
  const mine = (a?.versions ?? []).filter((x) => x.appId === appId && platforms.includes(x.platform))
  const current = mine.filter((x) => x.version === v), crash = crashLine(a, appId, platforms, v)
  if (!v || (!current.length && !crash)) return null
  const now = combine(current), all = combine(mine.filter((x) => x.version === ""))
  const older = [...new Set(mine.filter((x) => x.version && compareVersions(x.version, v) < 0).map((x) => x.version))].sort((x, y) => compareVersions(y, x))
  const previous = older.find((p) => combine(mine.filter((x) => x.version === p)).users >= MIN_PEOPLE) ?? null
  const before = previous ? combine(mine.filter((x) => x.version === previous)) : null
  const lines: HealthLine[] = []
  for (const event of new Set([...Object.keys(now.events), ...Object.keys(before?.events ?? {})].filter(isFailure))) {
    const attempts = hasAttempts(event, now, before), mineNow = share(now, event, attempts)
    if (mineNow.of < MIN_PEOPLE) continue
    const was = before ? share(before, event, attempts) : null, comparable = was && was.of >= MIN_PEOPLE ? was : null
    if (!mineNow.failed && !comparable?.failed) continue
    lines.push({ event, label: failureLabel(event), attempts, now: mineNow, events: now.events[event]?.[0] ?? 0, tries: attempts ? now.events[attemptOf(event)]?.[0] ?? 0 : null, before: comparable, tone: tone(mineNow, comparable) })
  }
  lines.sort((x, y) => Number(y.tone === "worse") - Number(x.tone === "worse") || y.now.rate - x.now.rate)
  const posthog = current.length > 0
  // Conversion rises when things go well, so the failure verdict reads the other way round.
  const bought = (t: Totals): Share => { const failed = t.events.$purchase?.[1] ?? 0, of = t.events.$paywall?.[1] ?? 0; return { failed, of, rate: of ? Math.min(1, failed / of) : 0 } }
  const sold = bought(now), soldBefore = before ? bought(before) : null
  const flipped = (t: HealthLine["tone"]): HealthLine["tone"] => (t === "worse" ? "better" : t === "better" ? "worse" : null)
  const conversion = sold.of >= MIN_PEOPLE ? { now: sold, before: soldBefore && soldBefore.of >= MIN_PEOPLE ? soldBefore : null, tone: soldBefore && soldBefore.of >= MIN_PEOPLE ? flipped(tone(sold, soldBefore)) : null } : null
  return { version: v, platforms, posthog, users: now.users, weekUsers: now.weekUsers, share: posthog && all.weekUsers ? Math.min(1, now.weekUsers / all.weekUsers) : null, previous, lines: lines.slice(0, 4), early: posthog && now.users < MIN_PEOPLE, crash, conversion }
}

/** A release's Sentry figures over some platforms: people add up, the crash-free rate is weighted by them. */
function crashTotals(rows: CrashFree[]) {
  const users = rows.reduce((n, r) => n + r.users, 0), rated = rows.filter((r) => r.crashFreeUsers !== null && r.users)
  const weight = rated.reduce((n, r) => n + r.users, 0)
  return { users, rate: weight ? rated.reduce((n, r) => n + (r.crashFreeUsers ?? 0) * r.users, 0) / weight : null, newIssues: rows.reduce((n, r) => n + r.newIssues, 0), url: [...rows].sort((x, y) => y.users - x.users)[0]?.url ?? "" }
}
function crashLine(a: Analytics | undefined, appId: number, platforms: string[], v: string): CrashLine | null {
  const mine = (a?.crashFree ?? []).filter((x) => x.appId === appId && platforms.includes(x.platform)), current = mine.filter((x) => plainVersion(x.version) === v)
  if (!v || !current.length) return null
  const now = crashTotals(current)
  const older = [...new Set(mine.map((x) => plainVersion(x.version)).filter((x) => compareVersions(x, v) < 0))].sort((x, y) => compareVersions(y, x))
  const previous = older.map((version) => ({ version, ...crashTotals(mine.filter((x) => plainVersion(x.version) === version)) })).find((t) => t.users >= MIN_PEOPLE && t.rate !== null)
  const rate = now.users >= MIN_PEOPLE ? now.rate : null
  const crashed = (t: { users: number; rate: number | null }): Share => ({ failed: Math.round(t.users * (1 - (t.rate ?? 1))), of: t.users, rate: 1 - (t.rate ?? 1) })
  const before = rate !== null && previous ? { version: previous.version, rate: previous.rate!, users: previous.users } : null
  return { users: now.users, rate, before, tone: rate !== null && previous ? tone(crashed(now), crashed(previous)) : null, newIssues: now.newIssues, url: now.url }
}

/** New errors and crashes worth a row in the log: errors or crashes that hit at least five people. */
export const ISSUE_MIN_PEOPLE = 5
export function notableIssues(a: Analytics | undefined, appIds: Set<number>, platform: string): Issue[] {
  return (a?.issues ?? []).filter((i) => appIds.has(i.appId) && (platform === "all" || i.platform === platform) && i.users >= ISSUE_MIN_PEOPLE && (i.unhandled || i.level === "fatal" || i.level === "error"))
}

/** A failure's rate over one version's life on one platform. */
export type VersionShare = Share & { platform: string; version: string; attempts: boolean }

/** A day on which a failure hit far more people than in the two weeks before. */
export type Signal = {
  appId: number; day: string; event: string; label: string
  /** People it happened to that day, and the median over the previous 14 days. */
  people: number; usual: number; events: number
  /** Share of that day's active people, and the same share over the previous 14 days. */
  rate: number | null; usualRate: number | null
  /** The day before was unusual too. */
  continued: boolean
  /** Where it happened most: platform and version with the people affected there. */
  top: { platform: string; version: string; people: number }[]
  /** The most affected version's rate over its life, and the newest later version on that platform if enough people use it. */
  version: VersionShare | null
  newer: VersionShare | null
}

export const SPIKE = { minPeople: 5, ratio: 2.5, rateRatio: 2, baseline: 14, minHistory: 7 }
const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86400000).toISOString().slice(0, 10)
function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Days when a failure hit at least five people, two and a half times the usual number (the median of the 14 days
 * before), and at least twice the usual share of active people, so a day with more visitors is not unusual by itself.
 * Each app needs a week of history first.
 */
export function signals(a: Analytics | undefined, appIds: Set<number>, platform: string): Signal[] {
  type Day = { people: number; events: number; by: Map<string, number> }
  const apps = new Map<number, { failures: Map<string, Map<string, Day>>; active: Map<string, number> }>()
  for (const [appId, day, p, version, event, count, people] of a?.days ?? []) {
    if (!appIds.has(appId) || (platform !== "all" && p !== platform)) continue
    let app = apps.get(appId)
    if (!app) apps.set(appId, (app = { failures: new Map(), active: new Map() }))
    if (event === "$active") { app.active.set(day, (app.active.get(day) ?? 0) + people); continue }
    if (!isFailure(event)) continue
    let days = app.failures.get(event)
    if (!days) app.failures.set(event, (days = new Map()))
    const d = days.get(day) ?? { people: 0, events: 0, by: new Map() }
    d.people += people; d.events += count; d.by.set(`${p}|${version}`, (d.by.get(`${p}|${version}`) ?? 0) + people)
    days.set(day, d)
  }
  const out: Signal[] = []
  for (const [appId, app] of apps) {
    // Days the import covered: every day with active people.
    const covered = [...app.active.keys()].sort()
    for (const [event, days] of app.failures) {
      let last = ""
      for (const day of covered) {
        const today = days.get(day)
        if (!today || today.people < SPIKE.minPeople) continue
        const from = shift(day, -SPIKE.baseline), prior = covered.filter((d) => d >= from && d < day)
        if (prior.length < SPIKE.minHistory) continue
        const series = prior.map((d) => days.get(d)?.people ?? 0), usual = median(series)
        if (today.people < SPIKE.ratio * Math.max(usual, 1)) continue
        const active = app.active.get(day) ?? 0, priorActive = prior.reduce((n, d) => n + (app.active.get(d) ?? 0), 0)
        const rate = active ? today.people / active : null, usualRate = priorActive ? series.reduce((n, x) => n + x, 0) / priorActive : null
        if (rate !== null && usualRate && rate < SPIKE.rateRatio * usualRate) continue
        const top = [...today.by].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([key, people]) => ({ platform: key.split("|")[0], version: key.slice(key.indexOf("|") + 1), people }))
        out.push({ appId, day, event, label: failureLabel(event), people: today.people, usual: Math.round(usual), events: today.events, rate, usualRate, continued: last === shift(day, -1), top, ...versionShares(a, appId, top[0], event) })
        last = day
      }
    }
  }
  return out.sort((x, y) => y.day.localeCompare(x.day) || y.people - x.people)
}

/** The life-long rate of the version a spike came from, and of the newest later version on its platform that enough people use. */
function versionShares(a: Analytics | undefined, appId: number, top: Signal["top"][number] | undefined, event: string): Pick<Signal, "version" | "newer"> {
  if (!top?.version) return { version: null, newer: null }
  const rows = (a?.versions ?? []).filter((x) => x.appId === appId && x.platform === top.platform && x.version)
  const at = (version: string) => combine(rows.filter((x) => x.version === version))
  const later = [...new Set(rows.filter((x) => compareVersions(x.version, top.version) > 0).map((x) => x.version))].sort((x, y) => compareVersions(y, x)).find((v) => at(v).users >= MIN_PEOPLE)
  const mine = at(top.version), next = later ? at(later) : null, attempts = hasAttempts(event, mine, next)
  const one = (t: Totals | null, version: string) => { if (!t) return null; const s = share(t, event, attempts); return s.of >= MIN_PEOPLE ? { ...s, platform: top.platform, version, attempts } : null }
  return { version: one(mine, top.version), newer: later ? one(next, later) : null }
}

const OS: Record<string, string> = { ios: "'iOS', 'iPadOS'", mac: "'macOS'", android: "'Android'", windows: "'Windows'", linux: "'Linux'" }
/** A link that opens a query in PostHog's SQL editor. */
export const sqlLink = (project: number, sql: string) => `${POSTHOG}/project/${project}/sql?open_query=${encodeURIComponent(sql)}`
/** A PostHog SQL query with a failure per day, platform and version around an unusual day. */
export function signalLink(project: number, s: Signal) {
  return sqlLink(project, [
    "SELECT toDate(timestamp) AS day, properties.$os AS os, properties.$app_version AS version, uniq(person_id) AS people, count() AS events",
    "FROM events",
    `WHERE event = '${s.event}' AND timestamp >= toDateTime('${shift(s.day, -SPIKE.baseline)}') AND timestamp < toDateTime('${shift(s.day, 2)}')`,
    "GROUP BY day, os, version",
    "ORDER BY day DESC, people DESC",
  ].join("\n"))
}
/** A PostHog SQL query with every version's people and failures on some platforms. */
export function healthLink(project: number, h: ReleaseHealth) {
  const os = h.platforms.map((p) => OS[p]).filter(Boolean).join(", ")
  return sqlLink(project, [
    "SELECT properties.$app_version AS version, event, uniq(person_id) AS people, count() AS events",
    "FROM events",
    `WHERE timestamp >= now() - INTERVAL 90 DAY${os ? ` AND properties.$os IN (${os})` : ""} AND (match(event, '(_failed|_timed_out|_started)$') OR event = '$exception')`,
    "GROUP BY version, event",
    "ORDER BY version DESC, people DESC",
  ].join("\n"))
}
