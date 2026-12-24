import { describe, expect, it } from "vitest"
import { accessEnds, inTrial, locationCountry, storeCountry, deviceLocale, localeLanguage, acquisition, utcDay, activitySeries, atRisk, monthlyValue, matchedId, matchesSearch, sortCustomers, breakdown, contact, customerPlatform, normalizePlatform, customerState, readAnalysis, eventLabel, firstSeen, journey, overview, place, usesNow, sentryCustomerLink, sentryIssueLink, sessionsOf, type Customer, type RecentEvent } from "@/lib/customers"
import type { CustomerEvent } from "@/lib/applog"

const D = 86400000, NOW = Date.UTC(2026, 10, 14, 15)
const sub = (extra: Record<string, unknown> = {}) => ({ product: "Yearly", period: "year", store: "app_store", status: "active", autoRenew: "will_renew", startsAt: NOW - 30 * D, periodStartsAt: NOW - 30 * D, periodEndsAt: NOW + 5 * D, endsAt: NOW + 5 * D, access: true, usd: 20, country: "US", offering: "", ...extra })
function customer(extra: Partial<Customer> = {}, rc: Record<string, unknown> = {}): Customer {
  return { id: "$RCAnonymousID:abc", status: "active", spent: 20, updated: NOW, posthog: null, sentry: null, revenuecat: { firstSeen: NOW - 40 * D, lastSeen: NOW - D, appVersion: "1.0", country: "US", platform: "iOS", platformVersion: "", entitlements: [], attributes: {}, aliases: [], subscriptions: [sub()], purchases: [], experiment: null, ...rc }, ...extra }
}

describe("plan value a month", () => {
  it("uses the catalog price, not everything the plan has earned", () => {
    const plan = (extra: Record<string, unknown>) => ({ ...sub(), period: "year", usd: 119.97, ...extra }) as Parameters<typeof monthlyValue>[0]
    expect(monthlyValue(plan({ priceUsd: 39.99 }))).toBeCloseTo(3.33, 2)
    // Without a USD price in the catalog, what it brought in stands in.
    expect(monthlyValue(plan({ priceUsd: null }))).toBeCloseTo(10, 2)
    // ... split over the years it ran: three yearly payments are $40 a year.
    expect(monthlyValue(plan({ priceUsd: null, startsAt: NOW - 1090 * D, periodEndsAt: NOW + 5 * D }))).toBeCloseTo(3.33, 2)
    // A Google Play trial has no catalog price and no payment yet: the App Store price of the same plan stands in.
    expect(monthlyValue(plan({ priceUsd: null, usd: 0, otherStoreUsd: 24 }))).toBe(2)
    // A Family Sharing member pays nothing themselves.
    expect(monthlyValue(plan({ priceUsd: 39.99, ownership: "family_shared" }))).toBe(0)
  })
})

describe("customer state", () => {
  it("names what the customer is now and what happens next", () => {
    expect(customerState(customer())).toMatchObject({ label: "Subscriber", tone: "live", note: expect.stringMatching(/^renews /) })
    expect(customerState(customer({ status: "free", spent: 0 }, { subscriptions: [] }))).toEqual({ label: "Free user", tone: "neutral", note: "no trial or purchase" })
    expect(customerState(customer({}, { subscriptions: [sub({ autoRenew: "will_not_renew" })] }))).toMatchObject({ label: "Cancelled", tone: "pending", note: expect.stringMatching(/^access until /) })
    expect(customerState(customer({ status: "trialing", spent: 0 }))).toMatchObject({ label: "In trial", tone: "ready", note: expect.stringMatching(/^pays /) })
    expect(customerState(customer({ status: "trialing", spent: 0 }, { subscriptions: [sub({ autoRenew: "will_not_renew" })] })).label).toBe("Trial cancelled")
    expect(customerState(customer({ status: "in_billing_retry" })).tone).toBe("bad")
    expect(customerState(customer({ status: "expired" }, { subscriptions: [sub({ access: false })] })).label).toBe("Lapsed")
    expect(customerState(customer({ status: "expired", spent: 0 }, { subscriptions: [sub({ access: false })] })).label).toBe("Trial ended")
    expect(customerState(customer({ status: "purchase" }, { subscriptions: [], purchases: [{ product: "Pro Lifetime", store: "app_store", at: NOW, usd: 7, status: "owned", country: "FR", offering: "" }] }))).toMatchObject({ label: "Bought", note: expect.stringMatching(/^on Nov 14/) })
  })

  it("shows a long free offer and a $0 purchase as free, not as a cancelled trial or a sale", () => {
    const offer = (extra: Record<string, unknown> = {}) => customer({ status: "trialing", spent: 0 }, { subscriptions: [sub({ status: "trialing", autoRenew: "will_not_renew", usd: 0, periodStartsAt: NOW, periodEndsAt: NOW + 365 * D, ...extra })] })
    expect(customerState(offer())).toMatchObject({ label: "Free access", tone: "ready", note: expect.stringMatching(/^until /) })
    expect(atRisk(offer())).toBeNull(); expect(inTrial(offer())).toBe(false); expect(overview([offer(), customer({ status: "trialing", spent: 0 })]).trials).toBe(1)
    // A store trial that someone cancelled is short, and an offer that renews can still be cancelled.
    expect(customerState(offer({ periodEndsAt: NOW + 7 * D })).label).toBe("Trial cancelled")
    expect(customerState(offer({ autoRenew: "will_renew" })).label).toBe("In trial")
    const bought = (usd: number, spent = usd) => customer({ status: "purchase", spent }, { subscriptions: [], purchases: [{ product: "Pro Lifetime", store: "app_store", at: NOW, usd, status: "owned", country: "FR", offering: "" }] })
    expect(customerState(bought(0)).label).toBe("Free purchase"); expect(customerState(bought(7)).label).toBe("Bought")
  })

  it("shows access granted in RevenueCat as free access, not a cancelled subscription", () => {
    const grant = (extra: Record<string, unknown> = {}) => sub({ product: "", period: "", store: "promotional", autoRenew: "will_not_renew", usd: 0, periodEndsAt: Date.now() + 200 * 365 * D, ...extra })
    const lifetime = customer({ spent: 0 }, { subscriptions: [grant()] })
    expect(customerState(lifetime)).toEqual({ label: "Free access", tone: "ready", note: "for life" })
    expect(atRisk(lifetime)).toBeNull()
    expect(overview([lifetime]).subscribers).toBe(0)
    expect(customerState(customer({ spent: 0 }, { subscriptions: [grant({ periodEndsAt: Date.now() + 30 * D })] })).note).toMatch(/^until /)
    // A paid subscription decides over a grant running alongside it.
    expect(customerState(customer({}, { subscriptions: [grant(), sub({ autoRenew: "will_not_renew" })] })).label).toBe("Cancelled")
  })
})

describe("AI analysis", () => {
  it("reads the first analyses, with plain-text points and actions, in today's shape", () => {
    const old = readAnalysis({ headline: "H", summary: "S", outlook: { verdict: "at risk", why: "W" }, sections: [{ title: "Money", points: ["Paid $26.68."] }, { title: "Empty", points: [] }], actions: ["Check in."], gaps: ["No ads data."] })
    expect(old).toEqual({ headline: "H", summary: "S", outlook: { verdict: "at risk", why: "W" }, highlights: [], actions: [{ text: "Check in.", priority: "medium" }],
      sections: [{ title: "Money", kind: "other", points: [{ text: "Paid $26.68.", tone: "neutral" }] }], gaps: ["No ads data."] })
    expect(readAnalysis({ highlights: [{ text: "x", tone: "loud" }], actions: [{ text: "y", priority: "urgent" }] })).toMatchObject({ highlights: [{ tone: "neutral" }], actions: [{ priority: "medium" }] })
    expect(readAnalysis(null)).toMatchObject({ headline: "", sections: [], gaps: [] })
  })
})

describe("contact", () => {
  it("names the customer from what the app gave RevenueCat", () => {
    expect(contact(customer({}, { attributes: { $displayName: "Olena K", $email: "olena@example.com", $attConsentStatus: "denied" } }))).toEqual({ name: "Olena K", email: "olena@example.com", phone: "" })
    expect(contact(customer())).toEqual({ name: "", email: "", phone: "" })
  })
})

describe("what they use now", () => {
  it("normalizes Apple and Android names without inferring a platform from a purchase", () => {
    for (const p of ["Mac OS X", "macOS", "Mac", "uikitformac", "Mac Catalyst", "darwin"]) expect(normalizePlatform(p)).toBe("mac")
    for (const p of ["iOS", "iPadOS", "iPhone", "iPad"]) expect(normalizePlatform(p)).toBe("ios")
    expect(normalizePlatform("Android")).toBe("android")
    expect(normalizePlatform("")).toBe("unknown")
    expect(normalizePlatform("visionOS")).toBe("other")
    expect(customerPlatform(customer({}, { platform: "", subscriptions: [sub({ store: "app_store" })] }))).toBe("unknown")
  })
  it("uses the latest observed platform and falls back when that observation has no OS", () => {
    const ph = { firstSeen: NOW - D, lastSeen: NOW, events: 1, days: 1, sessions: 1, os: "Android", appVersion: "2.0" }
    expect(customerPlatform(customer({ posthog: ph }))).toBe("android")
    expect(customerPlatform(customer({ posthog: { ...ph, os: "" } }))).toBe("ios")
    expect(customerPlatform(customer({ posthog: ph }, { platform: "uikitformac", lastSeen: NOW + D }))).toBe("mac")
    expect(usesNow(customer({ posthog: { ...ph, appVersion: "" } }))).toEqual({ system: "Android", version: "" })
    const [session] = sessionsOf([[NOW, "opened", "s1", "2.0", "Home", {}, "Android"]])
    expect(session.platform).toBe("Android")
  })
  it("takes the app version and system from whichever source saw them last", () => {
    const ph = { firstSeen: NOW - 30 * D, lastSeen: NOW - 20 * D, events: 1, days: 1, sessions: 1, appVersion: "1.8", os: "iOS", osVersion: "26.5.2" }
    const c = customer({ posthog: ph }, { lastSeen: NOW - D, appVersion: "1.12", platform: "iOS", platformVersion: "Version 27.2.1 (Build 24B156)" })
    expect(usesNow(c)).toEqual({ version: "1.12", system: "iOS 27.2.1" })
    expect(usesNow(customer({ posthog: { ...ph, lastSeen: NOW } }, { lastSeen: NOW - D, appVersion: "1.12" }))).toEqual({ version: "1.8", system: "iOS 26.5.2" })
  })
  it("names a place once when the city shares its region's name", () => {
    expect(place("Lviv", "Lviv", "Ukraine")).toBe("Lviv, Ukraine")
    expect(place(undefined, "", "Ukraine")).toBe("Ukraine")
  })
})

describe("first seen", () => {
  it("ignores RevenueCat's placeholder date of Aug 1, 2013", () => {
    const placeholder = Date.UTC(2013, 7, 1, 7), opened = NOW - 40 * D
    const c = customer({ posthog: { firstSeen: opened, lastSeen: NOW, events: 1, days: 1, sessions: 1 } }, { firstSeen: placeholder })
    expect(firstSeen(c)).toBe(opened)
    expect(firstSeen(customer({}, { firstSeen: placeholder }))).toBe(0)
    expect(journey(customer({}, { firstSeen: placeholder }), []).flatMap((d) => d.items).some((x) => x.kind === "seen")).toBe(false)
  })
})

describe("acquisition", () => {
  it("takes RevenueCat attribution first, then the app's own Apple Search Ads lookup", () => {
    const ads = acquisition(customer({}, { attributes: { $mediaSource: "Apple Search Ads", $campaign: "Captions Bro Ukraine", $adGroup: "Discovery", $keyword: "субтитри", $conversionType: "Download" } }))
    expect(ads).toMatchObject({ source: "Apple Search Ads", ads: true, known: true })
    expect(ads.details).toEqual([["Campaign", "Captions Bro Ukraine"], ["Ad group", "Discovery"], ["Keyword", "субтитри"], ["Install", "New download"]])
    expect(acquisition(customer({ posthog: { firstSeen: 0, lastSeen: 0, events: 0, days: 0, sessions: 0, properties: { asa_attributed: "true", asa_campaign_id: "123" } } }))).toMatchObject({ source: "Apple Search Ads", ads: true, details: [["Campaign ID", "123"]] })
    expect(acquisition(customer({ posthog: { firstSeen: 0, lastSeen: 0, events: 0, days: 0, sessions: 0, properties: { asa_attributed: "false" } } }))).toMatchObject({ source: "Organic", ads: false, known: true })
    expect(acquisition(customer({}, { attributes: { $mediaSource: "organic" } })).ads).toBe(false)
    expect(acquisition(customer())).toMatchObject({ source: "Unknown", known: false })
  })
})

describe("sessions", () => {
  const e = (at: number, event: string, session = "", screen = "", detail: Record<string, string> = {}): RecentEvent => [at, event, session, "1.1", screen, detail]
  it("groups events by session, keeps loose events together within 30 minutes and collapses repeats", () => {
    const sessions = sessionsOf([
      e(NOW, "export_failed", "b", "Export"), e(NOW - 1000, "export_failed", "b", "Export"), e(NOW - 2000, "$screen", "b", "Export"), e(NOW - 3000, "$screen", "b", "Editor"),
      e(NOW - 2 * 3600000, "mcp_tool_called"), e(NOW - 2 * 3600000 + 60000, "mcp_tool_called"), e(NOW - 5 * 3600000, "mcp_tool_called"),
      e(NOW - D, "project_created", "a", "Projects"),
    ])
    expect(sessions.map((s) => s.id || "loose")).toEqual(["b", "loose", "loose", "a"])
    const [b, loose] = sessions
    expect(b.screens).toEqual(["Editor", "Export"])
    expect(b.failures).toBe(2)
    expect(b.steps.map((x) => [x.event, x.screen, x.count])).toEqual([["$screen", "Editor", 1], ["$screen", "Export", 1], ["export_failed", "", 2]])
    expect(loose.steps).toMatchObject([{ event: "mcp_tool_called", count: 2 }])
    expect(loose.end - loose.start).toBe(60000)
  })

  it("reads events as sentences", () => {
    expect(eventLabel("teleprompter_recording_completed")).toBe("Teleprompter recording completed")
    expect(eventLabel("$screen", "Editor")).toBe("Opened Editor")
    expect(eventLabel("mcp_tool_called")).toBe("MCP tool called")
    expect(eventLabel("$exception")).toBe("Exception")
  })
})

describe("journey", () => {
  it("merges payments, sessions and errors by day, newest first", () => {
    const issue = { id: "77", shortId: "APP-1", title: "SIGSEGV", level: "fatal", unhandled: true, platform: "android", events: 3, firstSeen: NOW - 2 * D, lastSeen: NOW - D + 3600000, versions: ["1.1"] }
    const c = customer({
      posthog: { firstSeen: NOW - 10 * D, lastSeen: NOW, events: 3, days: 2, sessions: 2, recent: [[NOW - 60000, "export_started", "s", "1.1", "", {}], [NOW - 3 * D, "project_created", "t", "1.0", "", {}]] },
      sentry: { issues: [issue], days: [[new Date(NOW - D).toISOString().slice(0, 10), "77", 2], [new Date(NOW - D).toISOString().slice(0, 10), "77", 1], [new Date(NOW - 2 * D).toISOString().slice(0, 10), "77", 1], ["2026-01-01", "missing", 4]] },
    })
    const events = [{ id: 1, appId: 1, at: NOW - 9 * D, kind: "trial", project: "p", customer: c.id, product: "Yearly", period: "year", store: "app_store", country: "US", usd: 0, amount: 0, currency: "USD" }] as CustomerEvent[]
    const days = journey(c, events)
    const flat = days.flatMap((d) => d.items.map((x) => x.kind))
    expect(flat).toEqual(["session", "error", "error", "session", "payment", "seen"])
    const errors = days.flatMap((d) => d.items).filter((x) => x.kind === "error")
    // Two rows for one issue on one day add up; the day's time is the issue's last or first time when it falls on that day.
    expect(errors.map((x) => x.kind === "error" && [x.count, x.at, x.exact])).toEqual([[3, issue.lastSeen, true], [1, issue.firstSeen, true]])
    expect(days[0].items[0].at).toBe(NOW - 60000)
  })
})

describe("charts and overview", () => {
  it("fills days without activity and ends today", () => {
    const series = activitySeries([[new Date(NOW).toISOString().slice(0, 10), 5, 1], [new Date(NOW - 2 * D).toISOString().slice(0, 10), 3, 2]], 4, NOW)
    expect(series.map((d) => d.events)).toEqual([0, 3, 0, 5])
    expect(series[3].day).toBe(new Date(NOW).toISOString().slice(0, 10))
  })

  it("folds small groups into Other and adds up spend", () => {
    const list = ["US", "US", "DE", "FR", "UA", "PL", "GB", "IT"].map((country, i) => customer({ id: String(i), spent: 10 }, { country }))
    const rows = breakdown(list, (c) => c.revenuecat?.country ?? "", 4)
    expect(rows.map((r) => [r.label, r.customers, r.revenue])).toEqual([["US", 2, 20], ["DE", 1, 10], ["FR", 1, 10], ["Other", 4, 40]])
  })

  it("counts paying, subscribed, active, attributed and crashed customers", () => {
    const crash = { id: "1", shortId: "", title: "", level: "error", unhandled: true, platform: "ios", events: 1, firstSeen: NOW, lastSeen: NOW, versions: [] }
    const o = overview([
      customer({}, { attributes: { $mediaSource: "Apple Search Ads" } }),
      customer({ status: "trialing", spent: 0, sentry: { issues: [crash] } }),
      customer({ status: "expired", spent: 5 }, { lastSeen: NOW - 30 * D, subscriptions: [sub({ access: false })] }),
    ], NOW)
    expect(o).toMatchObject({ paying: 2, revenue: 25, subscribers: 1, trials: 1, active: 2, fromAds: 1, attributed: 1, withErrors: 1, crashed: 1 })
  })

  it("links to the customer's Sentry issues by user ID or rc_user_id tag", () => {
    expect(new URL(sentryCustomerLink("$RCAnonymousID:abc")).searchParams.get("query")).toBe('user.id:"$RCAnonymousID:abc" OR rc_user_id:"$RCAnonymousID:abc"')
    expect(sentryIssueLink("123", "x")).toMatch(/^https:\/\/nineva-studios\.sentry\.io\/issues\/123\/\?query=/)
    expect(sentryIssueLink("../x", "x")).toBeNull()
  })
})

describe("sorting and finding customers", () => {
  const ids = (list: Customer[]) => list.map((c) => c.id)
  it("orders by a figure either way, keeps customers without it last and breaks ties by spend", () => {
    const a = customer({ id: "a", spent: 50 }, { lastSeen: NOW - 3 * D }), b = customer({ id: "b", spent: 10 }, { lastSeen: NOW - D })
    const never = customer({ id: "never", spent: 0 }, { lastSeen: 0 }), tie = customer({ id: "tie", spent: 60 }, { lastSeen: NOW - D })
    expect(ids(sortCustomers([b, never, a], "spent"))).toEqual(["a", "b", "never"])
    // Spending nothing is a figure, so it leads "Least revenue"; never being seen is not, so it trails "Longest inactive".
    expect(ids(sortCustomers([b, never, a], "spent", true))).toEqual(["never", "b", "a"])
    expect(ids(sortCustomers([never, a, b, tie], "active", false, NOW))).toEqual(["tie", "b", "a", "never"])
    expect(ids(sortCustomers([never, a, b, tie], "active", true, NOW))).toEqual(["a", "tie", "b", "never"])
  })

  it("reads ending soonest first, with nothing running last", () => {
    const soon = customer({ id: "soon" }, { subscriptions: [sub({ autoRenew: "will_not_renew", periodEndsAt: NOW + D })] })
    const later = customer({ id: "later" }, { subscriptions: [sub({ periodEndsAt: NOW + 9 * D })] })
    const free = customer({ id: "free", status: "free", spent: 0 }, { subscriptions: [] })
    expect(accessEnds(free)).toBe(0)
    expect(ids(sortCustomers([free, later, soon], "ends"))).toEqual(["soon", "later", "free"])
    expect(ids(sortCustomers([free, later, soon], "ends", true))).toEqual(["later", "soon", "free"])
    const grant = (ends: number) => sub({ product: "", period: "", store: "promotional", autoRenew: "will_not_renew", usd: 0, periodEndsAt: ends })
    expect(accessEnds(customer({ spent: 0 }, { subscriptions: [grant(NOW + 2 * D)] }))).toBe(NOW + 2 * D)
    expect(accessEnds(customer({ spent: 0 }, { subscriptions: [grant(Date.now() + 200 * 365 * D)] }))).toBe(0)
  })

  it("counts no events in 30 days as least used, ahead of customers whose activity isn't imported", () => {
    const idle = customer({ id: "idle", posthog: { daily: [[utcDay(NOW - 40 * D), 9, 1]] } as unknown as Customer["posthog"] })
    const busy = customer({ id: "busy", posthog: { daily: [[utcDay(NOW), 5, 1], [utcDay(NOW - 29 * D), 2, 1]] } as unknown as Customer["posthog"] })
    const unknown = customer({ id: "unknown", posthog: null })
    expect(ids(sortCustomers([unknown, idle, busy], "usage", false, NOW))).toEqual(["busy", "idle", "unknown"])
    expect(ids(sortCustomers([unknown, busy, idle], "usage", true, NOW))).toEqual(["idle", "busy", "unknown"])
  })

  it("finds customers by any of the words in their ID, name, email, country or plan", () => {
    const c = customer({ id: "$RCAnonymousID:00000000000000000000000000e2348a" }, { country: "DE", attributes: { $displayName: "Olena K", $email: "olena@example.com" } })
    for (const q of ["e2348a", "#e2348a", "olena", "EXAMPLE.com", "germany", "de yearly", "  "]) expect(matchesSearch(c, q)).toBe(true)
    for (const q of ["france", "olena monthly"]) expect(matchesSearch(c, q)).toBe(false)
  })

  it("finds customers by their other IDs and says which one matched", () => {
    const alias = "$RCAnonymousID:11111111111111111111111111decade", person = "9c8817f3-e912-5613-bc9f-424afd9980a9"
    const c = customer({ id: "$RCAnonymousID:00000000000000000000000000e2348a", posthog: { persons: [person], properties: { asa_keyword_id: "7654321", asa_campaign_id: "123" } } as unknown as Customer["posthog"] },
      { aliases: [alias], attributes: { $appleAdsCampaignId: "1234567890", asa_campaign_id: "456", $campaign: "Summer 998877", last_product_id: "pro_lifetime" } })
    for (const q of [alias, "#decade", "DECADE"]) expect(matchedId(c, q)).toMatchObject({ label: "Other RevenueCat ID", id: alias })
    expect(matchedId(c, person)).toMatchObject({ label: "PostHog person", id: person })
    expect(matchedId(c, "1234567890")).toEqual({ label: "$appleAdsCampaignId", id: "1234567890" })
    expect(matchedId(c, "7654321")).toEqual({ label: "asa_keyword_id", id: "7654321" })
    // Both sources keep their value, and a full ID can be short.
    for (const id of ["123", "456"]) expect(matchedId(c, id)).toEqual({ label: "asa_campaign_id", id })
    for (const q of [alias, person, "1234567890", "e2348a decade"]) expect(matchesSearch(c, q)).toBe(true)
    // The main ID needs no explanation. Short parts match by chance, attributes match only in full, and a campaign name is not an ID.
    expect(matchedId(c, "e2348a")).toBeUndefined()
    for (const q of ["decad", "998877", "france decade", "lifetime", "123456"]) expect(matchesSearch(c, q)).toBe(false)
  })
})

describe("where a customer is from", () => {
  it("tells location, store country and device language apart", () => {
    const c = customer({ posthog: { firstSeen: NOW, lastSeen: NOW, events: 1, days: 1, sessions: 1, locale: "uk-UA", properties: { $geoip_country_code: "PL" } } }, { country: "US", subscriptions: [sub({ country: "GB" })] })
    expect([locationCountry(c), storeCountry(c), deviceLocale(c), localeLanguage(deviceLocale(c))]).toEqual(["PL", { country: "GB", store: "app_store" }, "uk-UA", "Ukrainian"])
    expect(locationCountry(customer({}, { country: "US" }))).toBe("US")
  })
  it("takes the store country of the plan that gives access, else the newest subscription or purchase", () => {
    const old = sub({ access: false, status: "expired", country: "US", startsAt: NOW - 400 * D })
    const lifetime = { product: "Pro Lifetime", store: "play_store", at: NOW - 10 * D, usd: 7, status: "owned", country: "DE", offering: "" }
    expect(storeCountry(customer({}, { subscriptions: [old], purchases: [lifetime] }))).toEqual({ country: "DE", store: "play_store" })
    expect(storeCountry(customer({}, { subscriptions: [sub({ country: "GB", startsAt: NOW - 500 * D }), old], purchases: [lifetime] }))).toEqual({ country: "GB", store: "app_store" })
    expect(storeCountry(customer({}, { subscriptions: [], purchases: [] }))).toEqual({ country: "", store: "" })
  })
})
