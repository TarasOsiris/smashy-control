import { customerName, type CustomerEvent, type Tone } from "./applog"
import { countryName, languageName } from "./countries"
import { localDay } from "./format"
import { href } from "./router"
import { isFailure, sqlLink } from "./health"

/**
 * Customer portraits: what RevenueCat, PostHog and Sentry know about each RevenueCat customer, including free users,
 * linked by RevenueCat ID. The host collects them hourly; PostHog covers 180 days and Sentry 90.
 */
/**
 * `priceUsd` is the catalog price per period; `usd` is everything the subscription has brought in, not its price.
 * `otherStoreUsd` is the App Store price of the same plan, for a Google Play plan that has no catalog price.
 */
export type RcSubscription = { priceUsd?: number | null; otherStoreUsd?: number | null; ownership?: string; product: string; period: string; store: string; status: string; autoRenew: string; startsAt: number; periodStartsAt: number; periodEndsAt: number; endsAt: number; access: boolean; usd: number; country: string; offering: string }
export type RcPurchase = { product: string; store: string; at: number; usd: number; status: string; country: string; offering: string }
export type RcDetail = {
  firstSeen: number; lastSeen: number; appVersion: string; country: string; platform: string; platformVersion: string; entitlements: string[]
  attributes: Record<string, string>; aliases: string[]; subscriptions: RcSubscription[]; purchases: RcPurchase[]; experiment: { name: string; variant: string } | null
}
/** [day (UTC), events, sessions] */
export type DayActivity = [string, number, number]
/** [event, count, last time] */
export type TopEvent = [string, number, number]
/** [time, event, session ID, app version, screen, properties of the event, optional OS] */
export type RecentEvent = [number, string, string, string, string, Record<string, string>, string?]
export type PosthogActivity = {
  persons?: string[]; firstSeen: number; lastSeen: number; events: number; days: number; sessions: number; versions?: string[]; device?: string; os?: string; osVersion?: string
  appVersion?: string; firstVersion?: string; locale?: string; daily?: DayActivity[]; top?: TopEvent[]; recent?: RecentEvent[]; properties?: Record<string, string>
  sessionUsage?: { totalMs: number; count: number; longestMs: number }; sessionDurations?: Record<string, number>
}
export type CustomerIssue = { id: string; shortId: string; title: string; level: string; unhandled: boolean; platform: string; events: number; firstSeen: number; lastSeen: number; versions: string[] }
export type SentryErrors = { issues: CustomerIssue[]; days?: [string, string, number][] }
export type Customer = { id: string; status: string; spent: number; updated: number; posthogChecked?: number; revenuecat: RcDetail | null; posthog: PosthogActivity | null; sentry: SentryErrors | null }
export type CustomerLinks = { project?: string; posthog?: number; posthogMatched?: number; sentry?: number; sentryMatched?: number; discovered?: number; pending?: number }
/** Codex's analysis of one customer (owner only): written on the host with the owner's ChatGPT login, from the portrait. */
export type FindingTone = "bad" | "warning" | "good" | "neutral"
export type Finding = { text: string; tone: FindingTone }
export type AnalysisAction = { text: string; priority: "high" | "medium" | "low" }
export type AnalysisSection = { title: string; kind: "money" | "usage" | "problems" | "acquisition" | "device" | "other"; points: Finding[] }
/** An analysis as the page shows it. Key numbers and phrases in its texts are wrapped in **double asterisks**. */
export type AnalysisResult = { headline: string; summary: string; outlook: { verdict: string; why: string }; highlights: Finding[]; actions: AnalysisAction[]; sections: AnalysisSection[]; gaps: string[] }
const TONES = new Set(["bad", "warning", "good", "neutral"]), PRIORITIES = new Set(["high", "medium", "low"]), KINDS = new Set(["money", "usage", "problems", "acquisition", "device", "other"])
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
const finding = (x: unknown): Finding => typeof x === "string" ? { text: x, tone: "neutral" }
  : { text: String((x as Finding)?.text ?? ""), tone: TONES.has((x as Finding)?.tone) ? (x as Finding).tone : "neutral" }
/** Any stored analysis in today's shape: the first ones had plain-text points and actions, and no highlights. */
export function readAnalysis(raw: unknown): AnalysisResult {
  const r = (raw ?? {}) as Record<string, unknown>, outlook = (r.outlook ?? {}) as Record<string, unknown>
  return {
    headline: String(r.headline ?? ""), summary: String(r.summary ?? ""), outlook: { verdict: String(outlook.verdict ?? ""), why: String(outlook.why ?? "") },
    highlights: list(r.highlights).map(finding).filter((f) => f.text),
    actions: list(r.actions).map((a): AnalysisAction => typeof a === "string" ? { text: a, priority: "medium" }
      : { text: String((a as AnalysisAction)?.text ?? ""), priority: PRIORITIES.has((a as AnalysisAction)?.priority) ? (a as AnalysisAction).priority : "medium" }).filter((a) => a.text),
    sections: list(r.sections).map((s) => { const x = (s ?? {}) as Record<string, unknown>
      return { title: String(x.title ?? ""), kind: (KINDS.has(String(x.kind)) ? x.kind : "other") as AnalysisSection["kind"], points: list(x.points).map(finding).filter((f) => f.text) } }).filter((s) => s.points.length),
    gaps: list(r.gaps).map(String).filter(Boolean),
  }
}
/** Something Codex writes on the host for the owner (a customer analysis, a reply draft, release notes, a testing ranking), as the panel reports it. */
export type AiJob<R> = {
  /** The newest request: waiting, being written, written or failed. */
  status: "none" | "queued" | "running" | "done" | "failed"
  job: { id: number; requested: number; started: number; finished: number; error: string } | null
  /** The newest result that was written; it stays while a refresh runs or after one fails. */
  analysis: { id: number; generated: number; model: string; result: R | null } | null
  /** Whether the host runner asked for work in the last 90 seconds. */
  runnerOnline: boolean
}
export type CustomerAnalysis = AiJob<AnalysisResult>
/** A reply draft to a store review. */
export type ReplyResult = { reply: string; language: string; check: string[] }
/** Release notes Codex drafted for a version. */
export type NotesResult = { notes: string; check: string[] }
/** How risky Codex judges a change waiting to be tested, riskiest first. */
export const RISKS = ["high", "medium", "low"] as const
export type Risk = (typeof RISKS)[number]
/** Codex's ranking of the changes waiting to be tested, riskiest first. */
export type TriageResult = { summary: string; changes: { id: number; risk: Risk; reason: string }[] }
export type CustomersData = { customers: Customer[]; links: CustomerLinks }
export type CustomerData = { customer: Customer; events: CustomerEvent[]; links: CustomerLinks }

export const SENTRY_ORG = "nineva-studios"
/** The Customers tab of an app, or one customer's portrait in it. */
export const customerHref = (slug: string, id?: string) => href("apps", { app: slug, tab: "customers", customer: id })
const DAY = 86400000
export const utcDay = (ms: number) => new Date(Number(ms)).toISOString().slice(0, 10)
/** A date with the year when it isn't this year: "Nov 12", "Oct 12, 2027". */
export const shortDate = (ms: number) => new Date(Number(ms)).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(Number(ms)).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) })

/** Free access granted in the RevenueCat dashboard rather than bought. RevenueCat never renews it, so it is never "cancelled". */
export const isGrant = (s?: RcSubscription | null) => s?.store === "promotional"
/** Store trials are far shorter; a free period longer than this is a gift. */
const FREE_OFFER_DAYS = 90
/**
 * A long free period from an offer code that never renews ("1 year free"). RevenueCat calls it a cancelled trial, but nobody
 * cancelled anything and no payment was ever due.
 */
export const isFreeOffer = (s?: RcSubscription | null) => !!s && !isGrant(s) && s.status === "trialing" && s.autoRenew === "will_not_renew" && !(Number(s.usd) > 0)
  && s.periodStartsAt > 0 && planEnds(s) - s.periodStartsAt > FREE_OFFER_DAYS * DAY
/** Access that costs nothing and leads to no payment: a grant or a long free offer. */
export const isFree = (s?: RcSubscription | null) => isGrant(s) || isFreeOffer(s)
/** Someone in a trial that can still become a payment. */
export const inTrial = (c: Customer) => c.status === "trialing" && !isFree(currentPlan(c))
/** RevenueCat's "lifetime" grants end 200 years out; anything past 50 years is for life. */
export const forLife = (ends: number, now = Date.now()) => ends - now > 50 * 365 * DAY
/** When a grant ends, as people say it: "for life", "until Aug 22". */
export const grantEnds = (ends: number) => (!ends || forLife(ends) ? "for life" : `until ${shortDate(ends)}`)

/** The subscription that decides what a customer has now: a paid one that gives access, a free one that does, else the newest. */
export function currentPlan(c: Customer): RcSubscription | null {
  const subs = c.revenuecat?.subscriptions ?? []
  return subs.find((s) => s.access && !isFree(s)) ?? subs.find((s) => s.access) ?? subs[0] ?? null
}

/** When a plan's current period (or the plan) ends; 0 when unknown. */
export const planEnds = (plan: RcSubscription | null | undefined) => Number(plan?.periodEndsAt || plan?.endsAt) || 0

/** What the customer is now, in a word, with the date that matters next. */
export function customerState(c: Customer): { label: string; tone: Tone; note: string } {
  const plan = currentPlan(c), ends = planEnds(plan), cancelled = plan?.autoRenew === "will_not_renew"
  if (isFree(plan) && plan!.access) return { label: "Free access", tone: "ready", note: grantEnds(ends) }
  switch (c.status) {
    case "free": return { label: "Free user", tone: "neutral", note: "no trial or purchase" }
    case "paused": return { label: "Paused", tone: "pending", note: "subscription paused" }
    case "trialing": return cancelled ? { label: "Trial cancelled", tone: "pending", note: ends ? `ends ${shortDate(ends)}` : "" } : { label: "In trial", tone: "ready", note: ends ? `pays ${shortDate(ends)}` : "" }
    case "active": return cancelled ? { label: "Cancelled", tone: "pending", note: ends ? `access until ${shortDate(ends)}` : "" } : { label: "Subscriber", tone: "live", note: ends ? `renews ${shortDate(ends)}` : "" }
    case "in_grace_period": case "in_billing_retry": return { label: "Billing issue", tone: "bad", note: "payment failing" }
    case "expired": return c.spent > 0 ? { label: "Lapsed", tone: "neutral", note: ends ? `ended ${shortDate(ends)}` : "" } : { label: "Trial ended", tone: "neutral", note: ends ? `on ${shortDate(ends)}` : "" }
    default: {
      const buy = c.revenuecat?.purchases?.[0]
      if (buy && buy.status !== "refunded" && !(buy.usd > 0) && !(c.spent > 0)) return { label: "Free purchase", tone: "ready", note: buy.at ? `on ${shortDate(buy.at)}` : "" }
      return buy?.status === "refunded" ? { label: "Refunded", tone: "bad", note: "" } : { label: "Bought", tone: "live", note: buy?.at ? `on ${shortDate(buy.at)}` : "" }
    }
  }
}

const PLATFORMS: Record<string, string> = { ios: "iOS", ipados: "iPadOS", android: "Android", macos: "macOS", uikitformac: "Mac", watchos: "watchOS", tvos: "tvOS", visionos: "visionOS" }
/** RevenueCat's platform name as people say it ("uikitformac" is the iPad app on a Mac). */
export const platformName = (p: string) => PLATFORMS[p.toLowerCase()] ?? p
export const CUSTOMER_PLATFORMS = { ios: "iOS", android: "Android", mac: "Mac", windows: "Windows", linux: "Linux", web: "Web", other: "Other", unknown: "Unknown platform" } as const
export type CustomerPlatform = keyof typeof CUSTOMER_PLATFORMS
/** The platform itself, never inferred from an App Store purchase (which can belong to iOS or Mac). */
export function normalizePlatform(raw?: string | null): CustomerPlatform {
  const value = (raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "")
  if (!value || ["unknown", "null", "undefined"].includes(value)) return "unknown"
  if (["ios", "ipados", "iphone", "ipad"].includes(value)) return "ios"
  if (value === "android") return "android"
  if (["mac", "macos", "macosx", "osx", "darwin", "uikitformac", "maccatalyst"].includes(value)) return "mac"
  if (value.startsWith("windows")) return "windows"
  if (value === "linux") return "linux"
  if (["web", "browser"].includes(value)) return "web"
  return "other"
}
/** Last observed platform, preferring the newer of PostHog and RevenueCat and falling back when it has no OS. */
export function customerPlatform(c: Customer): CustomerPlatform {
  const ph = normalizePlatform(c.posthog?.os || c.posthog?.properties?.$os), rc = normalizePlatform(c.revenuecat?.platform)
  const [first, second] = Number(c.posthog?.lastSeen || 0) >= Number(c.revenuecat?.lastSeen || 0) ? [ph, rc] : [rc, ph]
  return first === "unknown" ? second : first
}
const systemVersion = (v: string) => v.match(/\d+(?:\.\d+)*/)?.[0] ?? v
/**
 * The app version and system they use now, from whichever of PostHog and RevenueCat saw them last: someone who stopped
 * sending PostHog events (or switched devices) can be on a newer version in RevenueCat.
 */
export function usesNow(c: Customer): { version: string; system: string } {
  const p = c.posthog, rc = c.revenuecat, os = p?.os || p?.properties?.$os
  const ph = { version: p?.appVersion ?? "", system: os ? `${os} ${p?.osVersion ?? ""}`.trim() : "" }
  const r = { version: rc?.appVersion ?? "", system: rc?.platform ? `${platformName(rc.platform)} ${systemVersion(rc.platformVersion ?? "")}`.trim() : "" }
  const [first, second] = (Number(rc?.lastSeen) || 0) > (Number(p?.lastSeen) || 0) ? [r, ph] : [ph, r]
  const samePlatform = !os || !rc?.platform || normalizePlatform(os) === normalizePlatform(rc.platform)
  return { version: first.version || (samePlatform ? second.version : ""), system: first.system || second.system }
}
/**
 * A customer can be "from" three different countries, and each answers a different question:
 * - location: where they are, by the IP address PostHog places them at (else RevenueCat's last seen country, also by IP);
 * - store country: the App Store storefront or Google Play country of the account they paid with, which sets their price;
 * - device language: the language and region set on their device ("uk-UA"), which is the language the app shows.
 */
export function locationCountry(c: Customer) {
  return c.posthog?.properties?.$geoip_country_code || c.revenuecat?.country || ""
}
/** The store country of their plan that gives access, else of their newest subscription or purchase, with that store; empty when none says. */
export function storeCountry(c: Customer): { country: string; store: string } {
  const plan = currentPlan(c), rc = c.revenuecat
  const newest = plan?.access && plan.country ? plan
    : [...(rc?.subscriptions ?? []).map((s) => ({ at: s.startsAt, x: s })), ...(rc?.purchases ?? []).map((p) => ({ at: p.at, x: p }))]
      .filter((d) => d.x.country).sort((a, b) => Number(b.at) - Number(a.at))[0]?.x
  return { country: newest?.country ?? "", store: newest?.store ?? "" }
}
/** Their device's language setting ("uk-UA"), from the PostHog events; empty when unknown. */
export const deviceLocale = (c: Customer) => c.posthog?.locale ?? ""
/** "Ukrainian" for uk-UA: the language alone, so en-US and en-GB count as one. */
export const localeLanguage = (locale: string) => locale ? languageName(locale.split("-")[0]) : ""
/** Who the customer is, when the app told RevenueCat: their name, email and phone (empty when it didn't). */
export function contact(c: Customer): { name: string; email: string; phone: string } {
  const a = c.revenuecat?.attributes ?? {}
  const pick = (...keys: string[]) => keys.map((k) => a[k]?.trim()).find((v) => v && v !== "null") ?? ""
  return { name: pick("$displayName", "name", "display_name", "full_name"), email: pick("$email", "email"), phone: pick("$phoneNumber", "phone", "phone_number") }
}
/** "Lviv, Lviv, Ukraine" reads "Lviv, Ukraine": a city can share its region's name. */
export const place = (...parts: (string | undefined)[]) => parts.filter((x, i, all): x is string => !!x && x !== all[i - 1]).join(", ")
/** A device as people say it: Macs report only their chip ("arm64"), phones their model ("iPhone15,4"). */
export function deviceName(device: string | undefined, os: string | undefined) {
  if (!device) return ""
  if (/mac/i.test(os ?? "") && /^(arm64|x86_64)$/.test(device)) return device === "arm64" ? "Mac with Apple silicon" : "Intel Mac"
  return device
}

/**
 * Customers about to stop paying: renewal turned off while access runs, a failing payment, or a trial cancelled before
 * it converts. `ends` is when access ends (0 when RevenueCat gives no date); `monthly` is what the plan is worth a month.
 */
export function atRisk(c: Customer): { reason: string; ends: number; monthly: number } | null {
  const plan = currentPlan(c), ends = planEnds(plan)
  if (isFree(plan)) return null
  const monthly = plan ? monthlyValue(plan) : 0
  if (c.status === "in_grace_period" || c.status === "in_billing_retry") return { reason: "Payment failing", ends, monthly }
  if (plan?.autoRenew === "will_not_renew" && c.status === "active") return { reason: "Turned off renewal", ends, monthly }
  if (plan?.autoRenew === "will_not_renew" && c.status === "trialing") return { reason: "Cancelled the trial", ends, monthly }
  return null
}
/** Why customers are at risk, as `atRisk` names it, with what that means for the owner. */
export const RISK_REASONS: Record<string, string> = {
  "Turned off renewal": "Access runs to the end of the paid period. Asking why, or a win-back offer, can still keep them.",
  "Payment failing": "The store keeps retrying the payment for weeks, and many recover without you.",
  "Cancelled the trial": "The trial ends without a first payment.",
}
/** At-risk customers grouped by why (the server's brief uses its own lowercase wording), with what they pay a month. */
export type RiskReason = { reason: string; customers: number; monthly: number }
/** At-risk customers by reason, biggest first, with what they pay a month. */
export function riskReasons(list: Customer[]): RiskReason[] {
  const map = new Map<string, RiskReason>()
  for (const c of list) {
    const r = atRisk(c); if (!r) continue
    const b = map.get(r.reason) ?? { reason: r.reason, customers: 0, monthly: 0 }
    b.customers++; b.monthly += r.monthly; map.set(r.reason, b)
  }
  return [...map.values()].sort((a, b) => b.customers - a.customers || b.monthly - a.monthly)
}
const MONTHS: Record<string, number> = { week: 12 / 52, month: 1, "2 months": 2, "3 months": 3, "6 months": 6, year: 12 }
/**
 * A subscription's price per month: a yearly $39.98 plan is worth $3.33 a month. Without a USD catalog price, `usd` (all it
 * has brought in) is split over the periods it ran; before a first payment, the App Store price of the same plan stands in. A Family Sharing member pays nothing themselves.
 */
export function monthlyValue(plan: RcSubscription) {
  if (plan.ownership === "family_shared") return 0
  const months = MONTHS[plan.period] ?? 1
  const catalog = Number(plan.priceUsd) || (Number(plan.usd) > 0 ? 0 : Number(plan.otherStoreUsd) || 0)
  if (catalog > 0) return catalog / months
  const periods = plan.startsAt > 0 ? Math.max(1, Math.round((planEnds(plan) - plan.startsAt) / (months * 30.44 * DAY))) : 1
  return (Number(plan.usd) || 0) / periods / months
}

/** Paying now: subscribed (even if cancelled but still running), in a billing retry or bought for good. */
export const isPaying = (c: Customer) => c.spent > 0 && c.status !== "expired"

/** When the customer last did anything: in the app (PostHog) or with RevenueCat. */
export const lastActive = (c: Customer) => Math.max(Number(c.posthog?.lastSeen) || 0, Number(c.revenuecat?.lastSeen) || 0)
/**
 * RevenueCat gives some customers a placeholder first-seen date, Aug 1, 2013, years before any of the apps existed (seen on
 * customers granted access in its dashboard). Dates before 2018 are not real.
 */
const EARLIEST = Date.UTC(2018, 0, 1)
/** A first-seen time, or 0 when it is missing or a placeholder. */
export const seenAt = (t: unknown) => (Number(t) >= EARLIEST ? Number(t) : 0)
/** When they first showed up anywhere. */
export function firstSeen(c: Customer) {
  const times = [c.posthog?.firstSeen, c.revenuecat?.firstSeen].map(seenAt).filter((t) => t > 0)
  return times.length ? Math.min(...times) : 0
}

export type Acquisition = { source: string; known: boolean; ads: boolean; details: [string, string][] }
const CONVERSION: Record<string, string> = { Download: "New download", Redownload: "Redownload" }
/**
 * Where a customer came from: RevenueCat's attribution ($mediaSource, $campaign, ... from Apple Search Ads or an
 * attribution partner), or the app's own Apple Search Ads lookup in PostHog (asa_attributed, asa_campaign_id, ...).
 */
export function acquisition(c: Customer): Acquisition {
  const a = c.revenuecat?.attributes ?? {}, p = c.posthog?.properties ?? {}, details: [string, string][] = []
  const add = (label: string, value?: string) => { if (value && value !== "null") details.push([label, value]) }
  add("Campaign", a.$campaign); add("Ad group", a.$adGroup); add("Keyword", a.$keyword); add("Ad", a.$ad); add("Creative", a.$creative); add("Placement", a.$supplyPlacement)
  if (!a.$campaign) { add("Campaign ID", p.asa_campaign_id); add("Ad group ID", p.asa_ad_group_id); add("Keyword ID", p.asa_keyword_id) }
  add("Ad country", a.$appleAdsCountryOrRegion || p.asa_country)
  const conversion = a.$conversionType || p.asa_conversion_type
  add("Install", CONVERSION[conversion] ?? conversion); add("Ad tapped", p.asa_click_date ? shortDate(Date.parse(p.asa_click_date)) : "")
  const media = a.$mediaSource
  if (media) return { source: media, known: true, ads: !/organic/i.test(media), details }
  if (p.asa_attributed === "true") return { source: "Apple Search Ads", known: true, ads: true, details }
  if (p.asa_attributed === "false") return { source: "Organic", known: true, ads: false, details }
  return { source: "Unknown", known: false, ads: false, details }
}

/** Events per UTC day for the last `days` days, oldest first, with zero days filled in. */
export function activitySeries(daily: DayActivity[] | undefined, days: number, now = Date.now()) {
  const map = new Map((daily ?? []).map((d) => [d[0], d]))
  return Array.from({ length: days }, (_, i) => {
    const day = utcDay(now - (days - 1 - i) * DAY), d = map.get(day)
    return { day, events: Number(d?.[1]) || 0, sessions: Number(d?.[2]) || 0 }
  })
}

/** "teleprompter_recording_completed" → "Teleprompter recording completed"; screens read "Opened Editor". */
export function eventLabel(event: string, screen = "") {
  if (event === "$screen") return screen ? `Opened ${screen}` : "Changed screen"
  if (event === "$exception") return "Exception"
  const text = event.replace(/^\$/, "").replace(/[_.:-]+/g, " ").trim().replace(/\b(mcp|api|ui|ai|url|asa|id)\b/gi, (w) => w.toUpperCase())
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export type Step = { event: string; screen: string; count: number; at: number; last: number; detail: Record<string, string>; failure: boolean }
export type Session = { id: string; start: number; end: number; durationMs?: number; version: string; platform?: string; events: RecentEvent[]; steps: Step[]; screens: string[]; failures: number }
/** Repeats of one event in a row become one step ("Tool used ×12"). */
export function steps(events: RecentEvent[]): Step[] {
  const out: Step[] = []
  for (const e of events) {
    const last = out[out.length - 1]
    if (last && last.event === e[1] && last.screen === (e[1] === "$screen" ? e[4] : last.screen)) { last.count++; last.last = e[0] }
    else out.push({ event: e[1], screen: e[1] === "$screen" ? e[4] : "", count: 1, at: e[0], last: e[0], detail: e[5] ?? {}, failure: isFailure(e[1]) })
  }
  return out
}
/**
 * Recent PostHog events as sessions, newest first. Events carry their session ID; those without one join the session they
 * fall in, or a session of their own when more than 30 minutes pass.
 */
export function sessionsOf(recent: RecentEvent[] | undefined, durations: Record<string, number> = {}): Session[] {
  const sorted = [...(recent ?? [])].sort((a, b) => a[0] - b[0]), byId = new Map<string, Session>(), loose: Session[] = []
  const open = (e: RecentEvent): Session => ({
    id: e[2], start: e[0], end: e[0], durationMs: Object.hasOwn(durations, e[2]) ? durations[e[2]] : undefined,
    version: e[3], events: [], steps: [], screens: [], failures: 0,
  })
  for (const e of sorted) {
    let s = e[2] ? byId.get(e[2]) : [...byId.values(), ...loose].find((x) => e[0] >= x.start && e[0] <= x.end + 30 * 60000)
    if (!s) { s = open(e); if (e[2]) byId.set(e[2], s); else loose.push(s) }
    s.events.push(e); s.end = Math.max(s.end, e[0]); if (e[3]) s.version = e[3]; if (e[6]) s.platform = e[6]
  }
  return [...byId.values(), ...loose].map((s) => {
    const screens: string[] = []
    // Every event carries the screen it happened on, so the path follows screens with or without a screen event.
    for (const e of s.events) if (e[4] && screens[screens.length - 1] !== e[4]) screens.push(e[4])
    return { ...s, steps: steps(s.events), screens, failures: s.events.filter((e) => isFailure(e[1])).length }
  }).sort((a, b) => b.start - a.start)
}

export type JourneyItem =
  | { kind: "payment"; at: number; event: CustomerEvent }
  | { kind: "session"; at: number; session: Session }
  | { kind: "error"; at: number; issue: CustomerIssue; count: number; exact: boolean }
  | { kind: "seen"; at: number; label: string }
/**
 * Everything that happened to a customer, newest day first: RevenueCat events (trials, payments, renewals, cancellations),
 * app sessions from PostHog and the errors Sentry recorded. Errors are known per day; they take the issue's first or last time
 * when it falls on that day.
 */
export function journey(c: Customer, events: CustomerEvent[]) {
  const items: JourneyItem[] = events.map((e) => ({ kind: "payment" as const, at: Number(e.at), event: e }))
  for (const s of sessionsOf(c.posthog?.recent, c.posthog?.sessionDurations)) items.push({ kind: "session", at: s.start, session: s })
  const issues = new Map((c.sentry?.issues ?? []).map((i) => [i.id, i]))
  const seen = new Map<string, JourneyItem & { kind: "error" }>()
  for (const [day, id, count] of c.sentry?.days ?? []) {
    const issue = issues.get(id); if (!issue) continue
    const key = `${day}|${id}`, prior = seen.get(key)
    if (prior) { prior.count += Number(count) || 0; continue }
    const at = utcDay(issue.lastSeen) === day ? issue.lastSeen : utcDay(issue.firstSeen) === day ? issue.firstSeen : Date.parse(`${day}T12:00:00Z`)
    const item = { kind: "error" as const, at, issue, count: Number(count) || 0, exact: at === issue.lastSeen || at === issue.firstSeen }
    seen.set(key, item); items.push(item)
  }
  const opened = seenAt(c.posthog?.firstSeen), installed = opened || seenAt(c.revenuecat?.firstSeen)
  if (installed) items.push({ kind: "seen", at: installed, label: opened ? "First opened the app" : "First seen by RevenueCat" })
  const days = new Map<string, JourneyItem[]>()
  for (const x of items.sort((a, b) => b.at - a.at)) { const d = localDay(x.at); if (!days.has(d)) days.set(d, []); days.get(d)!.push(x) }
  return [...days.entries()].map(([day, list]) => ({ day, items: list }))
}

export type Breakdown = { label: string; customers: number; revenue: number }
/** Customers and their spend grouped by some label, largest first. */
export function breakdown(list: Customer[], label: (c: Customer) => string, top = 6): Breakdown[] {
  const map = new Map<string, Breakdown>()
  for (const c of list) {
    const key = label(c) || "Unknown", b = map.get(key) ?? { label: key, customers: 0, revenue: 0 }
    b.customers++; b.revenue += Number(c.spent) || 0; map.set(key, b)
  }
  const sorted = [...map.values()].sort((a, b) => b.customers - a.customers || b.revenue - a.revenue)
  if (sorted.length <= top) return sorted
  const rest = sorted.slice(top - 1).reduce((o, b) => ({ ...o, customers: o.customers + b.customers, revenue: o.revenue + b.revenue }), { label: "Other", customers: 0, revenue: 0 })
  return [...sorted.slice(0, top - 1), rest]
}

/** Headline figures of a set of customers. */
export function overview(list: Customer[], now = Date.now()) {
  const paying = list.filter((c) => c.spent > 0)
  return {
    paying: paying.length,
    revenue: paying.reduce((n, c) => n + c.spent, 0),
    subscribers: list.filter((c) => c.status === "active" && currentPlan(c)?.autoRenew !== "will_not_renew").length,
    trials: list.filter(inTrial).length,
    active: list.filter((c) => lastActive(c) >= now - 7 * DAY).length,
    fromAds: list.filter((c) => acquisition(c).ads).length,
    attributed: list.filter((c) => acquisition(c).known).length,
    withErrors: list.filter((c) => (c.sentry?.issues?.length ?? 0) > 0).length,
    crashed: list.filter((c) => (c.sentry?.issues ?? []).some((i) => i.unhandled || i.level === "fatal")).length,
    atRisk: list.filter((c) => atRisk(c)).length,
    atRiskMonthly: list.reduce((n, c) => n + (atRisk(c)?.monthly ?? 0), 0),
  }
}

const quoteId = (id: string) => `"${id.replace(/["\\]/g, "")}"`
/** The customer's issues in Sentry: their user ID or rc_user_id tag is the RevenueCat ID. */
export const sentryCustomerLink = (id: string) => `https://${SENTRY_ORG}.sentry.io/issues/?${new URLSearchParams({ query: `user.id:${quoteId(id)} OR rc_user_id:${quoteId(id)}`, statsPeriod: "90d" })}`
export const sentryIssueLink = (issue: string, id: string) => /^\d{1,20}$/.test(issue) ? `https://${SENTRY_ORG}.sentry.io/issues/${issue}/?${new URLSearchParams({ query: `user.id:${quoteId(id)} OR rc_user_id:${quoteId(id)}` })}` : null
/** The customer's raw events in PostHog's SQL editor. */
export function posthogCustomerLink(project: number | undefined, persons: string[] | undefined) {
  const ids = (persons ?? []).filter((p) => /^[0-9a-f-]{36}$/.test(p))
  if (!project || !ids.length) return null
  return sqlLink(project, [
    "SELECT timestamp, event, properties.$screen_name AS screen, properties.$app_version AS version, properties",
    "FROM events",
    `WHERE person_id IN (${ids.map((p) => `'${p}'`).join(", ")})`,
    "ORDER BY timestamp DESC",
    "LIMIT 1000",
  ].join("\n"))
}

/* ---------- Sorting and finding customers ---------- */

/** Events in the app over the last `days` days: what the list's activity line draws. */
export const recentEvents = (c: Customer, days = 30, now = Date.now()) => activitySeries(c.posthog?.daily, days, now).reduce((n, d) => n + d.events, 0)
/** Error events matched to the customer in Sentry. */
export const errorCount = (c: Customer) => (c.sentry?.issues ?? []).reduce((n, i) => n + (Number(i.events) || 0), 0)
/** When paid access, a trial or a dated grant ends or renews next; 0 when nothing is running or a grant is for life. */
export function accessEnds(c: Customer) {
  const risk = atRisk(c)
  if (risk?.ends) return risk.ends
  const plan = currentPlan(c), ends = plan?.access ? planEnds(plan) : 0
  return isGrant(plan) && forLife(ends) ? 0 : ends
}

export type CustomerSort = "spent" | "active" | "usage" | "newest" | "errors" | "ends"
/**
 * Each sort's name both ways, the figure it orders by (null when the customer has none: never seen, activity not imported,
 * nothing running), and whether it naturally reads smallest first.
 */
export const CUSTOMER_SORTS: Record<CustomerSort, { label: string; reversed: string; key: (c: Customer, now: number) => number | null; ascending?: boolean }> = {
  spent: { label: "Most revenue", reversed: "Least revenue", key: (c) => c.spent },
  active: { label: "Recently active", reversed: "Longest inactive", key: (c) => lastActive(c) || null },
  usage: { label: "Most used, 30 days", reversed: "Least used, 30 days", key: (c, now) => (c.posthog ? recentEvents(c, 30, now) : null) },
  newest: { label: "Newest", reversed: "Oldest", key: (c) => firstSeen(c) || null },
  errors: { label: "Most errors", reversed: "Fewest errors", key: errorCount },
  ends: { label: "Renews or ends soonest", reversed: "Renews or ends latest", key: (c) => accessEnds(c) || null, ascending: true },
}
/** Whether a sort, as picked, reads smallest first. */
export const sortsUp = (sort: CustomerSort, reversed: boolean) => !!CUSTOMER_SORTS[sort].ascending !== reversed
/** A sort’s name the way round it is picked: "Most revenue", or reversed "Least revenue". */
export const sortName = (sort: CustomerSort, reversed: boolean) => (reversed ? CUSTOMER_SORTS[sort].reversed : CUSTOMER_SORTS[sort].label)

/**
 * The customers in a sort's order, or the other way round. Customers without the figure come last either way, so
 * "Longest inactive" starts with real people rather than ones never seen. Ties go to who spent more, then who was active more recently.
 */
export function sortCustomers(list: Customer[], sort: CustomerSort, reversed = false, now = Date.now()) {
  const key = CUSTOMER_SORTS[sort].key, sign = sortsUp(sort, reversed) ? 1 : -1
  return list.map((c) => ({ c, k: key(c, now) })).sort((a, b) =>
    (a.k === null ? 1 : 0) - (b.k === null ? 1 : 0)
    || sign * ((a.k ?? 0) - (b.k ?? 0))
    || b.c.spent - a.c.spent
    || lastActive(b.c) - lastActive(a.c)
    || a.c.id.localeCompare(b.c.id),
  ).map((x) => x.c)
}

/** An ID that a customer has in addition to the RevenueCat ID in the list. `random` IDs can match in part. */
type OtherId = { label: string; id: string; random?: boolean }
/** An attribute that holds an ID, by its name: "$appleAdsCampaignId", "asa_campaign_id", "userID". */
const ID_NAME = /(?:^|_)id$|I[dD]$/
/** The customer's other IDs: RevenueCat aliases, PostHog persons and the IDs in their attributes (Apple Ads campaign, ad group, ...). */
function otherIds(c: Customer): OtherId[] {
  // RevenueCat and PostHog can hold different values under one name, so each source keeps its own.
  const attributes = [c.revenuecat?.attributes, c.posthog?.properties].flatMap((x) => Object.entries(x ?? {}))
  return [
    ...(c.revenuecat?.aliases ?? []).map((id) => ({ label: "Other RevenueCat ID", id, random: true })),
    ...(c.posthog?.persons ?? []).map((id) => ({ label: "PostHog person", id, random: true })),
    ...attributes.filter(([k, v]) => ID_NAME.test(k) && v).map(([label, id]) => ({ label, id: String(id) })),
  ]
}

/** Each customer's searchable text and other IDs, built once per customer object (the list keeps its objects until the next fetch). */
const searchable = new WeakMap<Customer, { text: string; ids: OtherId[] }>()
function searchableOf(c: Customer) {
  let found = searchable.get(c)
  if (!found) {
    const who = contact(c), rc = c.revenuecat, version = usesNow(c).version, locale = deviceLocale(c)
    const countries = [...new Set([locationCountry(c), rc?.country, storeCountry(c).country].filter((x): x is string => !!x))]
    const text = [c.id, customerName(c.id), who.name, who.email, ...countries.flatMap((x) => [x, countryName(x)]), locale && `${locale} ${languageName(locale)}`,
      ...(rc?.subscriptions ?? []).map((s) => s.product), ...(rc?.purchases ?? []).map((p) => p.product), version && `version ${version}`].join("\n").toLowerCase()
    found = { text, ids: otherIds(c) }
    searchable.set(c, found)
  }
  return found
}
const searchWords = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean)
/** The shortest part of a random ID that finds it, as long as the short IDs in the panel. A shorter part ("de") matches by chance. */
const ID_PART = 6
/** How a customer matches one word of a search: true for their main details, else the other ID that matches it. */
function matchOf(c: Customer, word: string): true | OtherId | undefined {
  const { text, ids } = searchableOf(c), part = word.replace(/^#/, "")
  if (text.includes(word)) return true
  // An attribute can hold readable text ("pro_yearly"), so only the full value matches.
  return ids.find(({ id, random }) => id.toLowerCase() === part || (random && part.length >= ID_PART && id.toLowerCase().includes(part)))
}
/**
 * Whether a customer matches a search. Every word must be in their main details or match one of their other IDs.
 * The main details are the ID (full or short), name, email, countries, device language, plans and app version.
 */
export const matchesSearch = (c: Customer, query: string) => searchWords(query).every((w) => matchOf(c, w))
/** The other ID that a search found the customer by, for the list to show. It is undefined when their main details match. */
export const matchedId = (c: Customer, query: string) => searchWords(query).map((w) => matchOf(c, w)).find((m) => typeof m === "object")
