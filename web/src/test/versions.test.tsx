import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { App, AppsData, Change, Release } from "@/lib/applog"
import { atRisk, monthlyValue, type Customer } from "@/lib/customers"
import type { Analytics } from "@/lib/health"
import { reviewGrowth, type ReviewsData } from "@/lib/insights"
import { appKpis, buildLabel, byBuild, productionCut, testingQueue, versionsOf } from "@/lib/versions"
import { mockApi, renderApp } from "./harness"
import { apps, member, purchasesToYesterday, routes } from "./fixtures"

const D = 86400000, now = Date.now()
const app = { id: 1, slug: "captions-bro", name: "Captions Bro", platformKeys: ["ios", "android"] } as App
const change = (id: number, ago: number, extra: Partial<Change> = {}) => ({ id, appId: 1, day: null, at: now - ago, title: `Change ${id}`, details: "", platforms: "ios", source: "git", repo: "o/r", sha: null, url: "", author: "", coauthors: "", type: "feature", minor: false, marked: false, markedAt: null, ...extra }) as Change
const release = (id: number, extra: Partial<Release>) => ({ id, appId: 1, platform: "ios", store: "testflight", track: "", version: "1.0", build: "1", status: "VALID", url: "", notes: "", created: now, updated: now, ...extra }) as Release
const guide = "Fixes a thing.\n\nHow to test:\nWhere: iOS › Editor\n1. Open a project.\nExpect: It opens."
const data = (extra: Partial<AppsData>) => ({ apps: [app], platforms: [], imports: {}, changes: [], releases: [], events: [], purchases: [], customers: [], ...extra }) as AppsData

describe("versions", () => {
  it("lists a platform's versions newest first with the commits made before each first build", () => {
    const d = data({
      releases: [
        release(1, { store: "app_store", version: "1.11", status: "READY_FOR_SALE", created: now - 20 * D }),
        release(2, { version: "1.11", build: "160", created: now - 21 * D }),
        release(3, { version: "1.12", build: "171", created: now - 2 * D }),
        release(4, { store: "app_store", version: "1.12", status: "WAITING_FOR_REVIEW", created: now - D }),
        release(5, { platform: "android", store: "play", track: "production", version: "3 (1.12)", build: "3", created: now - D }),
      ],
      changes: [change(1, 25 * D), change(2, 10 * D, { title: "In 1.12" }), change(3, 3 * D, { platforms: "android" }), change(4, 3 * D, { platforms: "" , title: "Shared code" }), change(5, 1 * D, { title: "After the build" })],
    })
    const versions = versionsOf(d, app, "ios")
    expect(versions.map((v) => v.version)).toEqual(["1.12", "1.11"])
    // The live version stands out: where it is live, since when (approximate without a status event) and the build that shipped.
    expect(versions.map((v) => v.stage)).toEqual(["next", "live"])
    expect(versions[1]).toMatchObject({ liveRelease: { id: 1 }, liveSince: { at: now - 20 * D, approximate: true }, shippedBuild: "160" })
    const dated = versionsOf({ ...d, events: [{ id: 9, releaseId: 1, at: now - 19 * D, status: "READY_FOR_SALE", first: 0, dated: 1, baseline: 0, appId: 1, platform: "ios", store: "app_store", track: "", version: "1.11", build: "", url: "", notes: "" }] }, app, "ios")
    expect(dated[1].liveSince).toEqual({ at: now - 19 * D, approximate: false })
    expect(versionsOf(data({ releases: [release(1, { version: "2.0" })] }), app, "ios")[0].stage).toBe("unreleased")
    expect(versions[0]).toMatchObject({ first: now - 2 * D, previous: "1.11", live: false })
    expect(versions[0].changes.map((c) => c.title)).toEqual(["Shared code", "In 1.12"])
    expect(versions[1]).toMatchObject({ live: true, previous: null })
    expect(versions[1].changes.map((c) => c.id)).toEqual([1])
    // Google Play names versions "3 (1.12)"; they read as 1.12.
    expect(versionsOf(d, app, "android").map((v) => v.version)).toEqual(["1.12"])
    expect(buildLabel(d.releases[4])).toBe("Production 1.12 (3)")
    expect(buildLabel(d.releases[2])).toBe("TestFlight 1.12 (171)")
  })

  it("lists every change to test since each platform's production build, checked ones included", () => {
    const d = data({
      releases: [
        release(1, { store: "app_store", version: "1.11", status: "READY_FOR_SALE", created: now - 20 * D }),
        release(2, { version: "1.11", build: "160", created: now - 21 * D }), release(3, { version: "1.11", build: "161", created: now - 19 * D }),
        release(4, { version: "1.12", build: "171", created: now - 5 * D }), release(5, { version: "1.12", build: "172", created: now - D }),
        release(6, { platform: "android", store: "play", track: "internal", version: "3 (1.12)", build: "3", created: now - 4 * D }),
        release(7, { platform: "android", store: "play", track: "production", version: "3 (1.12)", build: "3", created: now - D / 2 }),
      ],
      changes: [
        change(1, 25 * D, { details: guide, title: "Shipped in 1.11" }), change(2, 10 * D, { details: guide, title: "In 171" }),
        change(3, 3 * D, { details: guide, platforms: "android", title: "Android after production" }), change(4, 0, { details: guide, title: "Too new" }),
        change(5, 3 * D, { details: guide, marked: true, title: "Checked" }), change(6, 3 * D, { details: "Bigger buttons", title: "Feature without a guide" }),
        change(7, 3 * D, { details: "x\n\nHow to test: nothing to test — docs", title: "Docs" }), change(8, 5 * D, { platforms: "android", title: "Android before production" }),
        change(9, 3 * D, { platforms: "", title: "Shared code" }), change(10, 3 * D, { type: "tests", title: "Tests only" }),
      ],
    })
    expect(productionCut(d, app, "ios")).toMatchObject({ version: "1.11", at: now - 19 * D })
    expect(productionCut(d, app, "android")).toMatchObject({ version: "1.12", at: now - 4 * D })
    const queue = testingQueue(d, app, "all", now)
    expect(queue.map((q) => q.change.title)).toEqual(["Too new", "Android after production", "Checked", "Feature without a guide", "Shared code", "In 171"])
    const by = Object.fromEntries(queue.map((q) => [q.change.title, q]))
    expect(by["In 171"].build?.build).toBe("171")
    expect(by["Android after production"].build && buildLabel(by["Android after production"].build)).toBe("Production 1.12 (3)")
    expect(by["Too new"].build).toBeNull()
    expect(by["Feature without a guide"].guide).toBeNull()
    expect(by["Shared code"].platforms).toEqual(["ios", "android"])
    expect(testingQueue(d, app, "android", now).map((q) => q.change.title)).toEqual(["Android after production", "Shared code"])
    expect(byBuild(queue).map((g) => g.build ? buildLabel(g.build) : "none")).toEqual(["none", "Production 1.12 (3)", "TestFlight 1.12 (172)", "TestFlight 1.12 (171)"])
  })

  it("sums the last week against the one before and reads the newest subscription snapshot", () => {
    const day = (ago: number) => new Date(now - ago * D).toISOString().slice(0, 10)
    const p = (ago: number, revenue: number, extra: Record<string, unknown> = {}) => ({ appId: 1, day: day(ago), currency: "USD", revenue, transactions: 1, subscriptions: 1, trials: 2, refunds: 0, expired: 0, cancellations: null, incomplete: 0, ...extra })
    const d = data({ purchases: [p(0, 30, { mrr: 150, actives: 40, activeTrials: 3 }), p(3, 20), p(7, 30), p(8, 25), p(30, 5, { mrr: 100, actives: 30 })] as AppsData["purchases"] })
    const kpis = Object.fromEntries(appKpis(d, app, undefined, [{ label: "App Store", average: 4.6, count: 120 }], now).map((k) => [k.key, k]))
    expect(kpis.mrr).toMatchObject({ value: 150, change: 0.5 })
    expect(kpis.actives).toMatchObject({ value: 40, note: "and 3 in a trial" })
    // Seven full days to yesterday: today's $30 is not in the figure. $25 the week before is too little for a percentage: the figure gives the difference.
    expect(kpis.revenue).toMatchObject({ value: 50, change: null, delta: 25 })
    expect(kpis.revenue.spark?.slice(-3)).toEqual([20, 0, 0])
    expect(kpis.subscriptions).toMatchObject({ value: 2, note: "7 days to yesterday · 4 trials started" })
    expect(kpis.rating).toMatchObject({ value: 4.6, note: "120 ratings" })
    // Crash-free users of each live version, when Sentry has enough people on it.
    const live = data({ releases: [release(1, { store: "app_store", version: "1.11", status: "READY_FOR_SALE" })] })
    const analytics = { versions: [], days: [], crashFree: [{ appId: 1, platform: "ios", version: "1.11", release: "", sessions: 900, users: 400, crashFreeUsers: 0.995, crashFreeSessions: 0.999, newIssues: 0, url: "" }] } as unknown as Analytics
    expect(appKpis(live, app, analytics, [], now).find((k) => k.key === "crash-ios")).toMatchObject({ value: 0.995, label: "Crash-free, iOS 1.11" })
  })
})

describe("customers at risk", () => {
  const sub = (status: string, autoRenew: string, period = "year", usd = 39.98) => ({ id: "c", status, spent: 39.98, updated: now, posthog: null, sentry: null,
    revenuecat: { subscriptions: [{ product: "Yearly", period, store: "app_store", status, autoRenew, startsAt: 0, periodStartsAt: 0, periodEndsAt: now + 3 * D, endsAt: 0, access: true, usd, country: "US", offering: "" }] } }) as unknown as Customer
  it("flags turned-off renewals, failing payments and cancelled trials, with what they are worth a month", () => {
    expect(atRisk(sub("active", "will_renew"))).toBeNull()
    expect(atRisk(sub("active", "will_not_renew"))).toMatchObject({ reason: "Turned off renewal", ends: now + 3 * D })
    expect(atRisk(sub("in_billing_retry", "will_renew"))?.reason).toBe("Payment failing")
    expect(atRisk(sub("trialing", "will_not_renew"))?.reason).toBe("Cancelled the trial")
    expect(atRisk(sub("expired", "will_not_renew"))).toBeNull()
    expect(monthlyValue({ usd: 39.98, period: "year" } as never)).toBeCloseTo(3.33, 2)
    expect(monthlyValue({ usd: 4.99, period: "month" } as never)).toBeCloseTo(4.99, 2)
  })
})

describe("app page tabs", () => {
  it("gives members versions and a testing queue they can mark, but no customers", async () => {
    const base = routes(member)
    const calls = mockApi((path) => path.startsWith("/api/purchases") ? purchasesToYesterday() : base(path))
    await renderApp("#apps?app=captions-bro&tab=testing")
    const user = userEvent.setup()
    expect(await screen.findByRole("tab", { name: /Testing\s*2/ })).toHaveAttribute("aria-selected", "true")
    expect(screen.queryByRole("tab", { name: /Customers/ })).toBeNull()
    const item = await waitFor(() => { const el = document.querySelector('[data-test="14"]'); expect(el).not.toBeNull(); return el as HTMLElement })
    expect(item.closest(".test-group")).toHaveAttribute("data-build", "none")
    // Since each platform's production build, checked changes included, with platform icons on the chips and filters.
    expect(document.querySelector(".production-since")).toHaveTextContent(/Since the production release:.*iOS.*1\.11.*Mac.*1\.13.*Android.*0\.1\.18/)
    expect(document.querySelector(".testing-progress")).toHaveTextContent("1 of 3 changes checked")
    expect(document.querySelector('[data-test="12"]')).toHaveAttribute("data-marked", "true")
    expect(item.querySelector("svg")).not.toBeNull()
    await user.click(screen.getByRole("radio", { name: "Android" }))
    expect([...document.querySelectorAll(".test-item")].map((i) => i.getAttribute("data-test"))).toEqual(["14"])
    expect(item).toHaveTextContent(/Android playhead fix.*Android.*Where.*Android › Editor.*Drag the playhead.*Expected.*moves from where you dropped it/)
    // The commit's screenshots show as thumbnails, as in the log.
    expect([...item.querySelectorAll(".screens img")].map((i) => i.getAttribute("src"))).toEqual(["/api/screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-t.jpg", "/api/screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-t.jpg"])
    await user.click(within(item).getByRole("button", { name: /Mark checked/ }))
    await waitFor(() => expect(calls.find((c) => c.path === "/api/changes/14" && c.method === "POST")?.body).toEqual({ marked: true }))
    await user.click(screen.getByRole("tab", { name: "Versions" }))
    const card = await waitFor(() => { const el = document.querySelector('[data-version="ios-1.12"]'); expect(el).not.toBeNull(); return el as HTMLElement })
    expect(card).toHaveTextContent(/1\.12.*iOS.*Next.*App Store.*Waiting for Review/i)
    expect(card).toHaveAttribute("data-stage", "next")
    const live = document.querySelector('[data-version="ios-1.11"]') as HTMLElement
    expect(live).toHaveAttribute("data-stage", "live"); expect(live).toHaveAttribute("aria-current", "true")
    expect(live).toHaveTextContent(/1\.11.*Live on App Store.*live since/)
    expect(live.querySelector("[data-live-entry]")).toHaveTextContent(/App Store/)
    // Headline figures sit above the tabs: last week's revenue from the purchases import.
    expect(document.querySelector('[data-kpi="revenue"]')).toHaveTextContent(/Revenue\$12\.50.*7 days to yesterday/)
  })
})

describe("countries", () => {
  it("reads two- and three-letter codes in any case, with flags and names", async () => {
    const { countryCode, countryName, flag, languageName } = await import("@/lib/countries")
    expect(["UKR", "ua", "UA", "USA", "gb", "GBR", "DEU", "XKS"].map(countryCode)).toEqual(["UA", "UA", "UA", "US", "GB", "GB", "DE", "XK"])
    expect([countryName("UKR"), countryName("gb"), flag("UKR"), flag("usa")]).toEqual(["Ukraine", "United Kingdom", "🇺🇦", "🇺🇸"])
    expect([countryCode("ZZZ"), flag(""), countryName("ZZZ")]).toEqual(["", "", "ZZZ"])
    expect([languageName("uk"), languageName("de_DE")]).toEqual(["Ukrainian", "German (Germany)"])
  })
})

describe("reviews, ads, uptime and conversion", () => {
  const review = (id: string, rating: number, extra: Record<string, unknown> = {}) => ({ appId: 1, store: "app_store", id, at: Date.now() - 86400000, rating, title: `Title ${id}`, body: `Body ${id}`, territory: "USA", language: "", version: "", responded: false, ...extra })
  const reviews = { reviews: [review("a", 5, { platform: "ios", version: "1.12" }), review("unknown", 5), review("b", 1, { responded: true, territory: "UKR", platform: "mac", version: "1.11" }), review("c", 2, { store: "play", territory: "", language: "de", version: "0.1.18", title: "" })], ratings: [],
    summary: [{ appId: 1, platform: "ios", day: "2026-11-14", count: 120, rating: 4.62, version: "1.11", versionCount: 30, versionRating: 4.4, countries: ["us", "ua"] }] }
  const ads = { since: "2026-10-15", currency: "USD", revenueCurrency: "USD", customers: { attributed: 9, sinceFirstAdDay: 8, matched: 6 },
    campaigns: [{ campaignId: 1, campaign: "Captions Bro US", firstDay: "2026-10-15", lastDay: "2026-11-13", spend: 120, currency: "USD", impressions: 9000, taps: 400, installs: 80, totalInstalls: 90, customers: 6, trials: 6, paying: 3, revenue: 119.94, costPerTrial: 20, costPerPaying: 40 }],
    adGroups: [], keywords: [{ campaignId: 1, campaign: "Captions Bro US", adGroupId: 2, adGroup: "Exact", keywordId: 3, keyword: "subtitles", matchType: "EXACT", spend: 80, currency: "USD", impressions: 5000, taps: 250, installs: 50, totalInstalls: 55, customers: 4, trials: 4, paying: 2, revenue: 79.96, costPerTrial: 20, costPerPaying: 40 }] }

  it("shows ratings, low-rated reviews and the rating in the headline figures", async () => {
    mockApi((path) => path.startsWith("/api/reviews") ? reviews : routes()(path))
    await renderApp("#apps?app=captions-bro&tab=reviews")
    const user = userEvent.setup()
    expect(await screen.findByRole("tab", { name: /Reviews\s*2/ })).toHaveAttribute("aria-selected", "true")
    expect(await waitFor(() => { const c = document.querySelector('[data-rating="ios"]'); expect(c).not.toBeNull(); return c })).toHaveTextContent(/App Store.*🇺🇸 🇺🇦.*4\.62.*120 ratings.*Version 1\.11: 4\.40 ★ from 30 ratings/)
    expect(document.querySelector('[data-kpi="rating"]')).toHaveTextContent(/Rating, App Store4\.6 ★120 ratings/)
    expect(document.querySelector('[data-review="a"]')).toHaveTextContent("iOS / iPadOS")
    expect(document.querySelector('[data-review="unknown"]')).toHaveTextContent("Platform unavailable")
    expect(document.querySelector('[data-review="unknown"]')).toHaveTextContent("Version unavailable")
    expect(document.querySelector('[data-review="b"]')).toHaveTextContent(/macOS.*Ukraine.*Version 1.11/)
    // One store at a time: App Store first, with each store's review count and its unanswered 1–2 star reviews.
    expect(document.querySelector('[data-review="c"]')).toBeNull()
    const stores = screen.getByRole("radiogroup", { name: "Store" })
    expect(within(stores).getByRole("radio", { name: "App Store: 3 reviews" })).toHaveTextContent("App Store3")
    expect(within(stores).getByRole("radio", { name: "Google Play: 1 review, 1 unhappy without a reply" })).toHaveTextContent("Google Play1· 1 to answer")
    await user.click(screen.getByRole("radio", { name: /1–2 ★ 1/ }))
    let shown = [...document.querySelectorAll(".review-item")].map((r) => r.textContent)
    // App Store territories are three letters: UKR is Ukraine, not the United Kingdom.
    expect(shown).toHaveLength(1); expect(shown[0]).toMatch(/★☆☆☆☆.*Title b.*Replied.*Body b.*🇺🇦 Ukraine/)
    await user.click(within(stores).getByRole("radio", { name: /Google Play/ }))
    expect(location.hash).toContain("store=play")
    expect(document.querySelector('[data-rating="ios"]')).toBeNull()
    expect(document.querySelector('[data-rating="play"]')).toHaveTextContent(/2\.00.*average of 1 review$/)
    shown = [...document.querySelectorAll(".review-item")].map((r) => r.textContent)
    // Google Play gives a language, not a country.
    expect(shown).toHaveLength(1); expect(shown[0]).toMatch(/★★☆☆☆.*Body c.*Android.*German.*Version 0\.1\.18/)
  })

  it("counts how written reviews and star ratings grew", () => {
    const at = Date.parse("2026-12-24T10:00:00Z"), ago = (n: number) => at - n * D, day = (n: number) => new Date(ago(n)).toISOString().slice(0, 10)
    const rating = (n: number, country: string, count: number, platform = "ios") => ({ appId: 1, platform, country, day: day(n), count })
    const data = { summary: [], totals: [{ appId: 1, store: "app_store", count: 12 }], reviews: [review("a", 5, { at: ago(1) }), review("b", 4, { at: ago(1) }), review("c", 4, { at: ago(20) }), review("d", 4, { at: ago(1), store: "play" }), review("e", 4, { at: ago(1), appId: 2 })],
      // The UK is read from day 2 on: its 5 old ratings are not growth. Day 1 has no US snapshot.
      ratings: [rating(6, "us", 10), rating(3, "us", 12), rating(2, "us", 12), rating(0, "us", 13), rating(2, "gb", 5), rating(0, "gb", 5), rating(4, "us", 1, "mac")] } as unknown as ReviewsData
    const g = reviewGrowth(data, 1, "app_store", 5, at)
    expect(g.days.map((d) => [d.day, d.reviews, d.added, d.ratings])).toEqual([[day(4), 10, 0, 16], [day(3), 10, 0, 18], [day(2), 10, 0, 18], [day(1), 12, 2, 18], [day(0), 12, 0, 19]])
    expect([g.newReviews, g.newRatings, g.ratingsSince]).toEqual([2, 3, day(6)])
    // Before the first snapshot the ratings are not known, and growth counts from that snapshot.
    const long = reviewGrowth(data, 1, "app_store", 30, at)
    expect(long.days[22].ratings).toBeNull(); expect(long.days[23].ratings).toBe(16)
    expect([long.newReviews, long.newRatings, long.days[0].reviews]).toEqual([3, 3, 9])
    // Google Play has no ratings. Without totals, the listed reviews count.
    const play = reviewGrowth(data, 1, "play", 30, at)
    expect([play.newReviews, play.newRatings, play.days.at(-1)!.reviews, play.days.at(-1)!.ratings]).toEqual([1, 0, 1, null])
  })

  it("charts the review growth of one store and shows when the stores were checked", async () => {
    const utc = (n: number) => new Date(Date.now() - n * D).toISOString().slice(0, 10)
    const data = { ...reviews, totals: [{ appId: 1, store: "app_store", count: 9 }, { appId: 1, store: "play", count: 1 }], ratings: [{ appId: 1, platform: "ios", country: "us", day: utc(10), count: 100 }, { appId: 1, platform: "ios", country: "us", day: utc(0), count: 120 }] }
    const base = routes()
    mockApi((path) => path.startsWith("/api/reviews") ? data : path === "/api/apps" ? { ...apps(), imports: { reviews: Date.now() - 2 * 3600000 } } : base(path))
    await renderApp("#apps?app=captions-bro&tab=reviews")
    const user = userEvent.setup()
    const card = await screen.findByRole("region", { name: "Review growth" })
    expect(card).toHaveTextContent(/\+3 written reviews in 90 days.*\+20 star ratings since.*Written reviews 9.*Star ratings 120/)
    expect(screen.getByText("Stores checked 2h ago · every 3 hours")).toBeInTheDocument()
    const chart = within(card).getByRole("group", { name: /Review growth, last 90 days/ })
    chart.focus()
    await user.keyboard("{ArrowLeft}")
    expect(card.querySelector(".chart-readout")).toHaveTextContent(/9written reviews \(3 new\)100star ratings/)
    await user.click(within(card).getByRole("radio", { name: "30 days" }))
    expect(location.hash).toContain("range=30")
    await user.click(screen.getByRole("radio", { name: /Google Play: 1 review/ }))
    const play = screen.getByRole("region", { name: "Review growth" })
    expect(play).toHaveTextContent(/\+1 written review in 30 days1 in total/)
    expect(play).not.toHaveTextContent("Star ratings")
  })

  it("shows Apple Ads in its own tab: totals against the period before, campaigns with status and budget, and their keywords", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * D).toISOString().slice(0, 10)
    // $5 and 5 installs of the totals are from today, which is not over: the comparison leaves them out.
    const compared = { spend: 115, installs: 75 }
    const paused = { ...ads.campaigns[0], campaignId: 2, campaign: "Captions Bro Canada", status: "PAUSED", dailyBudget: 5, countries: ["CA"], firstDay: null, lastDay: null, spend: 0, impressions: 0, taps: 0, installs: 0, totalInstalls: 0, customers: 0, trials: 0, paying: 0, revenue: 0, costPerTrial: null, costPerPaying: null }
    const data = { ...ads, updated: Date.now() - 3600000, campaigns: [{ ...paused, previous: { spend: 0, installs: 0, compared: { spend: 0, installs: 0 } } }, { ...ads.campaigns[0], status: "RUNNING", dailyBudget: 10, countries: ["US"], previous: { spend: 60, installs: 30, compared } }],
      keywords: [{ ...ads.keywords[0], status: "RUNNING", bid: 1.4 }, { ...ads.keywords[0], campaignId: 2, campaign: "Captions Bro Canada", keywordId: 4, keyword: "untertitel", spend: 5 }],
      days: [{ day: day(1), campaignId: 1, campaign: "Captions Bro US", spend: 120, currency: "USD", impressions: 9000, taps: 400, installs: 80, totalInstalls: 90 }] }
    const asked: string[] = []
    mockApi((path) => {
      if (!path.startsWith("/api/ads")) return routes()(path)
      asked.push(path); const days = Number(new URLSearchParams(path.split("?")[1]).get("days")) || null
      // The 30 days before spent $60 for 30 installs; the import does not reach back 90 days before the 90-day window.
      return { ...data, rangeDays: days, since: days ? day(days - 1) : data.since, previous: days ? { spend: 60, installs: 30, complete: days === 30, compared } : null }
    })
    await renderApp("#apps?app=captions-bro&tab=ads")
    expect(await screen.findByRole("tab", { name: /Apple Ads\s*1/ })).toHaveAttribute("aria-selected", "true")
    await waitFor(() => expect(document.querySelector('[data-ad-kpi="spend"]')).toHaveTextContent(/Spend, last 30 days\$120\.00\+?\$55\.00vs the 30 days before/))
    expect(asked).toContain("/api/ads?app=1&days=30")
    expect(document.querySelector('[data-ad-kpi="cpi"]')).toHaveTextContent(/Cost per install\$1\.50\$0\.47vs \$2\.00/)
    expect(document.querySelector('[data-ad-kpi="paying"]')).toHaveTextContent(/Paying customers3\$40\.00 a payer/)
    expect(document.querySelector('[data-ad-kpi="revenue"]')).toHaveTextContent(/They paid\$119\.94.*0\.99× the spend/)
    // The running campaign first, with its budget and countries; the paused one stays listed.
    let rows = [...document.querySelectorAll(".ad-row")].map((r) => r.textContent)
    // Without the app's name in front; each row against the 30 days before: spend +$55.00, cost per install down $0.47.
    expect(rows[0]).toMatch(/^US.*Running.*🇺🇸.*\$120\.00\+?\$55\.00\$10\.00.*9,000.*400.*4%.*80\$1\.50\$0\.47.*6.*3.*\$119\.94.*\$40\.00/)
    expect(rows[1]).toMatch(/^Canada.*Paused.*🇨🇦.*No delivery in this period.*\$0\.00\$5\.00/)
    const user = userEvent.setup()
    // A column heading sorts. Select it again to reverse the order, and a third time to show running campaigns first.
    await user.click(screen.getByRole("button", { name: "Per install" }))
    expect(location.hash).toMatch(/adsort=cpi/)
    expect(screen.getByRole("columnheader", { name: "Per install" })).toHaveAttribute("aria-sort", "ascending")
    await user.click(screen.getByRole("button", { name: "Campaign" }))
    rows = [...document.querySelectorAll(".ad-row")].map((r) => r.textContent)
    expect(rows[0]).toMatch(/^Canada/)
    await user.click(screen.getByRole("button", { name: "Campaign" }))
    expect(location.hash).toMatch(/adsort=-name/)
    expect([...document.querySelectorAll(".ad-row")][0].textContent).toMatch(/^US/)
    await user.click(screen.getByRole("button", { name: "Campaign" }))
    expect(location.hash).not.toMatch(/adsort/)
    // Only rows that spent something.
    await user.click(screen.getByRole("button", { name: "Only with spend" }))
    expect(document.querySelectorAll(".ad-row")).toHaveLength(1)
    expect(screen.getByText("1 row without spend hidden.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Only with spend" }))
    // A campaign opens its keywords, and the chart shows only its spend.
    await user.click(screen.getByRole("button", { name: "US" }))
    expect(location.hash).toMatch(/ads=keywords/); expect(location.hash).toMatch(/campaign=1/)
    rows = [...document.querySelectorAll(".ad-row")].map((r) => r.textContent)
    expect(rows).toHaveLength(1); expect(rows[0]).not.toMatch(/Captions Bro US/); expect(rows[0]).toMatch(/subtitles.*Running.*Exact.*exact.*\$80\.00.*\$1\.40/)
    expect(screen.getByText("Last 30 days, US, UTC days")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /All campaigns/ }))
    expect(document.querySelectorAll(".ad-row")).toHaveLength(2)
    expect(document.querySelector('[data-ad-kpi="installs"]')).toHaveTextContent(/Installs80150%.*vs before/)
    // Without the full 90 days before, no comparison: the spend a day instead.
    await user.click(screen.getByRole("radio", { name: "90d" }))
    await waitFor(() => expect(document.querySelector('[data-ad-kpi="spend"]')).toHaveTextContent(/Spend, last 90 days\$120\.00\$1\.33 a day/))
    await user.click(screen.getByRole("radio", { name: "All" }))
    await waitFor(() => expect(asked).toContain("/api/ads?app=1"))
    expect(document.querySelector('[data-ad-kpi="spend"]')).toHaveTextContent(/Spend, all time\$120\.00/)
  })

  it("narrows the Apple Ads figures and chart to a selected campaign, and keeps short names apart", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * D).toISOString().slice(0, 10)
    const us = { ...ads.campaigns[0], status: "RUNNING", dailyBudget: 10, previous: { spend: 100, installs: 40, compared: { spend: 120, installs: 80 } } }
    const de = { ...ads.campaigns[0], campaignId: 5, campaign: "Captions Bro Germany", status: "RUNNING", dailyBudget: 7, spend: 30, installs: 10, paying: 0, revenue: 0, costPerPaying: null, previous: { spend: 0, installs: 0, compared: { spend: 30, installs: 10 } } }
    // "captions bro us" would show as "us", the same as "Captions Bro US" without case: both keep their full names.
    const twin = { ...de, campaignId: 6, campaign: "captions bro us", spend: 5, installs: 1, previous: null }
    const data = { ...ads, since: day(29), rangeDays: 30, previous: { spend: 100, installs: 40, complete: true, compared: { spend: 155, installs: 91 } }, campaigns: [us, de, twin], keywords: [],
      days: [{ day: day(1), campaignId: 1, campaign: "Captions Bro US", spend: 120, currency: "USD", impressions: 9000, taps: 400, installs: 80, totalInstalls: 90 },
        { day: day(2), campaignId: 5, campaign: "Captions Bro Germany", spend: 30, currency: "USD", impressions: 900, taps: 40, installs: 10, totalInstalls: 10 }] }
    mockApi((path) => path.startsWith("/api/ads") ? data : routes()(path))
    await renderApp("#apps?app=captions-bro&tab=ads")
    await waitFor(() => expect(document.querySelector('[data-ad-kpi="spend"]')).toHaveTextContent(/Spend, last 30 days\$155\.00/))
    const names = [...document.querySelectorAll(".ad-row")].map((r) => r.textContent)
    expect(names[0]).toMatch(/^Captions Bro US/); expect(names.some((n) => /^Germany/.test(n ?? ""))).toBe(true); expect(names.some((n) => /^captions bro us/.test(n ?? ""))).toBe(true)
    // Germany spent nothing in the 30 days before: "new". US: $120 against $100, up 20%.
    expect(names[0]).toMatch(/\$120\.0020%/)
    expect(screen.getAllByRole("img", { name: "up" }).length).toBeGreaterThan(0)
    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: /^Germany/ }))
    expect(document.querySelector('[data-ad-kpi="spend"]')).toHaveTextContent(/Spend, last 30 days\$30\.00/)
    expect(document.querySelector('[data-ad-kpi="installs"]')).toHaveTextContent(/Installs10/)
    expect(screen.getByText("Figures for Germany")).toBeInTheDocument()
    expect(screen.queryByText(/campaigns running/)).toBeNull()
    expect(screen.getByText("Last 30 days, Germany, UTC days")).toBeInTheDocument()
  })

  it("leaves the Apple Ads tab out for an app without campaigns", async () => {
    mockApi((path) => path.startsWith("/api/ads") ? { since: null, currency: null, revenueCurrency: "USD", days: [], campaigns: [], adGroups: [], keywords: [], customers: { attributed: 0, sinceFirstAdDay: 0, matched: 0 } } : routes()(path))
    await renderApp("#apps?app=captions-bro&tab=customers")
    await screen.findByRole("tab", { name: /Customers/ })
    expect(screen.queryByRole("tab", { name: /Apple Ads/ })).toBeNull()
  })

  it("lists website uptime with failures first and certificates about to expire", async () => {
    mockApi((path) => path === "/api/monitoring" ? { metrics: [], incidents: [], alerts: true, appAlerts: true, weeklyDigest: true, health: [], errors: [],
      uptime: [{ uuid: "site", url: "https://captionsbro.app/", lastCheck: Date.now(), ok: true, status: 200, error: "", certDays: 9, checks: 720, succeeded: 720, successPct: 100, medianMs: 180 },
        { uuid: "bot", url: "https://bot.example/", lastCheck: Date.now(), ok: false, status: 502, error: "HTTP 502", certDays: 60, checks: 720, succeeded: 700, successPct: 97.2, medianMs: 300 }] } : routes()(path))
    await renderApp("#monitoring")
    const rows = await waitFor(() => { const r = [...document.querySelectorAll(".uptime-row")]; expect(r).toHaveLength(2); return r.map((x) => x.textContent) })
    expect(rows[0]).toMatch(/bot\.example.*HTTP 502.*97\.2% up.*300 ms.*certificate 60 days/)
    expect(rows[1]).toMatch(/captionsbro\.app.*HTTP 200.*100% up.*180 ms.*certificate 9 days/)
  })

  it("compares paywall-to-purchase conversion with the version before, higher being better", async () => {
    const { releaseHealth } = await import("@/lib/health")
    const row = (version: string, users: number, paywall: [number, number], purchase: [number, number]) => ({ appId: 1, platform: "ios", version, firstSeen: 1, lastSeen: 2, users, weekUsers: users, events: { $paywall: paywall, $purchase: purchase } })
    const a = { versions: [row("", 2000, [0, 0], [0, 0]), row("1.1", 900, [600, 400], [10, 8]), row("1.2", 1000, [700, 420], [40, 34])], days: [] } as unknown as Analytics
    expect(releaseHealth(a, 1, ["ios"], "1.2")!.conversion).toMatchObject({ now: { failed: 34, of: 420 }, before: { failed: 8, of: 400 }, tone: "better" })
  })
})
