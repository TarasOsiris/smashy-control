import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { App, AppsData, Change, Release, ReleaseEvent } from "@/lib/applog"
import { funnel } from "@/lib/funnel"
import type { Analytics, Issue } from "@/lib/health"
import { storeClickTotals, websiteDays, withoutAutomated, type AdsData, type Review } from "@/lib/insights"
import { appSummaries, applySnoozes, attention, totals, type Attention } from "@/lib/portfolio"
import { riskReasons, type Customer } from "@/lib/customers"
import { appKpis, byRisk, crashTone, productionCut, newIssuesLink, relativeChange, releaseChecklist, riskMap, versionsOf, type TestItem } from "@/lib/versions"
import { mockApi, renderApp } from "./harness"
import { member, purchasesToYesterday, routes } from "./fixtures"

const D = 86400000, now = Date.now()
const app = { id: 1, slug: "captions-bro", name: "Captions Bro", platformKeys: ["ios", "mac", "android"] } as App
const release = (id: number, extra: Partial<Release>) => ({ id, appId: 1, platform: "ios", store: "testflight", track: "", version: "1.0", build: "1", status: "VALID", url: "", notes: "", created: now, updated: now, ...extra }) as Release
const event = (id: number, r: Release, at: number) => ({ id, releaseId: r.id, at, status: r.status, first: 0, dated: 1, baseline: 0, appId: r.appId, platform: r.platform, store: r.store, track: r.track, version: r.version, build: r.build, url: "", notes: "" }) as ReleaseEvent
const change = (id: number, ago: number, extra: Partial<Change> = {}) => ({ id, appId: 1, day: null, at: now - ago, title: `Change ${id}`, details: "", platforms: "ios", source: "git", repo: "o/r", sha: null, url: "", author: "", coauthors: "", type: "feature", minor: false, marked: false, markedAt: null, ...extra }) as Change
const data = (extra: Partial<AppsData>) => ({ apps: [app], platforms: [], imports: {}, changes: [], releases: [], events: [], purchases: [], customers: [], ...extra }) as AppsData
const day = (ago: number) => new Date(now - ago * D).toISOString().slice(0, 10)
const purchase = (ago: number, revenue: number, extra: Record<string, unknown> = {}) => ({ appId: 1, day: day(ago), currency: "USD", revenue, transactions: 1, subscriptions: 1, trials: 1, refunds: 0, expired: 0, cancellations: null, incomplete: 0, ...extra })
const issue = (id: string, extra: Partial<Issue>) => ({ appId: 1, id, shortId: id, platform: "android", title: `Issue ${id}`, culprit: "", level: "error", unhandled: 0, status: "unresolved", substatus: "new", firstSeen: now - D, lastSeen: now, events: 30, users: 12, version: "0.1.18", url: `https://sentry.example/${id}`, ...extra }) as Issue

describe("headline figures", () => {
  it("gives a percentage only when the earlier figure is large enough, and always the difference", () => {
    expect(relativeChange(0, 90.31, "money")).toBeNull()
    expect(relativeChange(75, 150, "money")).toBe(-0.5)
    expect(relativeChange(6, 14, "number")).toBeCloseTo(-0.571, 3)
    expect(relativeChange(2, 5, "number")).toBeNull()
    const d = data({ purchases: [purchase(1, 0), purchase(9, 90.31)] as AppsData["purchases"] })
    const revenue = appKpis(d, app, undefined, [], now).find((k) => k.key === "revenue")!
    expect(revenue).toMatchObject({ value: 0, change: null })
    expect(revenue.delta).toBeCloseTo(-90.31, 2)
    expect(revenue.spark).toHaveLength(30)
  })

  it("adds weekly users, the Google Play review average, new issues and customers at risk, and colors crash-free rates", () => {
    const analytics = {
      versions: [{ appId: 1, platform: "ios", version: "", firstSeen: 0, lastSeen: now, users: 900, weekUsers: 246, events: {} }, { appId: 1, platform: "android", version: "", firstSeen: 0, lastSeen: now, users: 500, weekUsers: 148, events: {} }],
      days: [[1, day(1), "ios", "", "$active", 0, 60], [1, day(1), "android", "", "$active", 0, 40], [1, day(2), "ios", "", "$active", 0, 50]],
      crashFree: [{ appId: 1, platform: "android", version: "0.1.18", release: "", sessions: 900, users: 129, crashFreeUsers: 0.938, crashFreeSessions: 0.99, newIssues: 6, url: "https://nineva-studios.sentry.io/issues/?project=4512288825868288&query=x" }],
      issues: [issue("A", { unhandled: 1, users: 21 }), issue("B", { firstSeen: now - 30 * D })],
    } as unknown as Analytics
    const d = data({ releases: [release(1, { platform: "android", store: "play", track: "production", version: "0.1.18", status: "completed" })] })
    const reviews = [{ appId: 1, store: "play", rating: 2 }, { appId: 1, store: "play", rating: 4 }, { appId: 1, store: "app_store", rating: 5 }] as Review[]
    const kpis = Object.fromEntries(appKpis(d, app, analytics, [], now, { reviews, risk: { atRisk: 18, atRiskMonthly: 60.63 } }).map((k) => [k.key, k]))
    expect(kpis.users).toMatchObject({ value: 394, note: "last 7 days · iOS 246 · Android 148" })
    expect(kpis.users.spark?.slice(-2)).toEqual([50, 100])
    expect(kpis["rating-play"]).toMatchObject({ value: 3, note: "average of 2 reviews, 6 months", tone: "bad" })
    expect(kpis["crash-android"]).toMatchObject({ label: "Crash-free, Android 0.1.18", tone: "bad", href: expect.stringContaining("project=4512288825868288") })
    expect(kpis.issues).toMatchObject({ value: 1, tone: "bad", note: "last 7 days · 1 crash, the widest hit 21 people" })
    expect(kpis.risk).toMatchObject({ value: 18, tone: "warn", note: "$60.63 a month at stake", href: "#apps?app=captions-bro&tab=customers&show=risk" })
    expect(newIssuesLink(analytics, app, "org")).toBe("https://org.sentry.io/issues/?project=4512288825868288&query=firstSeen%3A-7d&statsPeriod=7d&sort=user")
    expect([crashTone(0.999), crashTone(0.99), crashTone(0.95)]).toEqual(["good", "warn", "bad"])
  })
})

describe("versions on their way", () => {
  // Screenshot Bro's Mac app once used a build number as its version: "39" from April sits above the live 4.28.
  const mac = { ...app, platformKeys: ["mac"] } as App
  const stray = release(1, { platform: "mac", store: "app_store", version: "39", status: "READY_FOR_DISTRIBUTION", created: now - 230 * D })
  const live = release(2, { platform: "mac", store: "app_store", version: "4.28", status: "READY_FOR_DISTRIBUTION", created: now - 8 * D })
  const next = release(3, { platform: "mac", version: "4.29", build: "171", created: now - 4 * D })

  it("treats a long-abandoned higher version as older and lists it last, without it shaping another's changes", () => {
    const oldest = release(9, { platform: "mac", version: "4.27", build: "160", created: now - 40 * D })
    const versions = versionsOf(data({ releases: [live, stray, next, oldest] }), mac, "mac")
    expect(versions.map((v) => [v.version, v.stage, v.previous])).toEqual([["4.29", "next", "4.28"], ["4.28", "live", "4.27"], ["4.27", "older", null], ["39", "older", null]])
    // An old submission that was turned down is left behind too...
    const rejected = { ...stray, status: "REJECTED" }
    expect(versionsOf(data({ releases: [live, rejected] }), mac, "mac").map((v) => [v.version, v.stage])).toEqual([["4.28", "live"], ["39", "older"]])
    // ...unless it moved lately, and a version still in preparation is next however old its entry is.
    expect(versionsOf(data({ releases: [live, rejected], events: [event(1, rejected, now - D)] }), mac, "mac")[0]).toMatchObject({ version: "39", stage: "next" })
    expect(versionsOf(data({ releases: [live, { ...stray, status: "PREPARE_FOR_SUBMISSION" }] }), mac, "mac")[0]).toMatchObject({ version: "39", stage: "next" })
    // A dropped test build expiring long after isn't anyone working on it.
    const dropped = release(7, { platform: "mac", version: "5.0", build: "1", status: "EXPIRED", created: now - 90 * D })
    const expiry = { ...event(9, dropped, now - D), status: "EXPIRED" }
    expect(versionsOf(data({ releases: [live, dropped], events: [expiry], changes: [change(1, 95 * D, { platforms: "mac" })] }), mac, "mac").find((v) => v.version === "5.0")).toMatchObject({ stage: "older", changes: [] })
  })

  it("dates a store state from when the entry last entered it", () => {
    const entry = release(4, { platform: "mac", store: "app_store", version: "4.29", status: "PREPARE_FOR_SUBMISSION", created: now - 20 * D })
    const went = (id: number, status: string, ago: number) => ({ ...event(id, entry, now - ago * D), status })
    const d = data({ releases: [live, next, entry], events: [went(1, "PREPARE_FOR_SUBMISSION", 20), went(2, "WAITING_FOR_REVIEW", 10), went(3, "DEVELOPER_REJECTED", 9), went(4, "PREPARE_FOR_SUBMISSION", 1)] })
    expect(releaseChecklist(d, mac, versionsOf(d, mac, "mac")[0], now).find((s) => s.key === "store")).toMatchObject({ detail: "Preparing for submission for 1 day", tone: undefined })
  })

  it("counts changes first built in an earlier unreleased version, and never calls a halted rollout done", () => {
    const droid = { ...app, platformKeys: ["android"] } as App
    const prod = release(1, { platform: "android", store: "play", track: "production", version: "1.0", build: "10", status: "completed", created: now - 30 * D })
    const b11 = release(2, { platform: "android", store: "play", track: "internal", version: "1.1", build: "11", status: "completed", created: now - 10 * D })
    const b12 = release(3, { platform: "android", store: "play", track: "internal", version: "1.2", build: "12", status: "completed", created: now - 2 * D })
    const d = data({ releases: [prod, b11, b12], changes: [change(1, 12 * D, { platforms: "android" }), change(2, 3 * D, { platforms: "android", marked: true })] })
    expect(releaseChecklist(d, droid, versionsOf(d, droid, "android")[0], now).find((s) => s.key === "tested")).toMatchObject({ done: false, detail: "1 of 2 changes checked" })
    const halted = release(4, { platform: "android", store: "play", track: "production", version: "1.2", build: "12", status: "halted", created: now - D })
    const h = data({ releases: [prod, b12, halted] })
    expect(releaseChecklist(h, droid, versionsOf(h, droid, "android").find((v) => v.version === "1.2")!, now).find((s) => s.key === "store")).toMatchObject({ done: false, tone: "bad" })
  })

  it("checks the next version's build, testing, release notes and App Store state, and calls a long preparation stuck", () => {
    const entry = release(4, { platform: "mac", store: "app_store", version: "4.29", status: "PREPARE_FOR_SUBMISSION", created: now - 5 * D })
    const d = data({ releases: [live, next, entry], events: [event(1, entry, now - 4 * D)], changes: [change(1, 5 * D, { platforms: "mac", marked: true }), change(2, 4.5 * D, { platforms: "mac" })] })
    const v = versionsOf(d, mac, "mac")[0]
    expect(releaseChecklist(d, mac, v, now)).toEqual([
      { key: "build", label: "Test build", done: true, detail: "TestFlight 4.29 (171)" },
      { key: "tested", label: "Tested", done: false, detail: "1 of 2 changes checked", tone: "warn" },
      { key: "notes", label: "What’s new", done: false, detail: "No release notes in the store entry yet" },
      { key: "store", label: "App Store", done: false, detail: "Preparing for submission for 4 days", state: "Preparing for submission", since: now - 4 * D, tone: "warn" },
    ])
    const waiting = { ...entry, status: "WAITING_FOR_REVIEW", notes: "• Device frames for iPad\n• Faster export" }
    const after = releaseChecklist({ ...d, releases: [live, next, waiting], events: [] }, mac, versionsOf({ ...d, releases: [live, next, waiting] }, mac, "mac")[0], now)
    expect(after.find((s) => s.key === "notes")).toMatchObject({ done: true, detail: "Device frames for iPad" })
    expect(after.find((s) => s.key === "store")).toMatchObject({ done: true, detail: "Waiting for review for 5 days" })
  })
})

describe("apps overview", () => {
  it("lists what needs the owner, worst first", () => {
    const entry = release(5, { store: "app_store", version: "1.12", status: "PREPARE_FOR_SUBMISSION", created: now - 5 * D })
    const d = data({
      releases: [release(1, { store: "app_store", version: "1.11", status: "READY_FOR_SALE", created: now - 10 * D }), release(2, { version: "1.12", build: "329", created: now - 4 * D }), entry,
        release(3, { platform: "android", store: "play", track: "production", version: "0.1.18", status: "completed" })],
      events: [event(1, entry, now - 4 * D)],
      purchases: [purchase(1, 0), purchase(9, 90.31)] as AppsData["purchases"],
    })
    const analytics = { versions: [], days: [], crashFree: [{ appId: 1, platform: "android", version: "0.1.18", release: "", sessions: 900, users: 129, crashFreeUsers: 0.938, crashFreeSessions: 0.99, newIssues: 6, url: "" }],
      issues: [issue("ESC", { substatus: "escalating", firstSeen: now - 20 * D, users: 21 }), issue("SMALL", { users: 2 }), issue("FIXED", { status: "resolved", users: 40 })] } as unknown as Analytics
    const reviews = [{ appId: 1, store: "play", rating: 1, responded: false, at: now - D }, { appId: 1, store: "play", rating: 2, responded: true, at: now - D }] as Review[]
    const summaries = appSummaries(d, [app], analytics, undefined, [{ appId: 1, customers: 9, paying: 5, subscribedNow: 3, inTrial: 0, atRisk: 18, atRiskMonthly: 60.63,
      riskReasons: [{ reason: "turned off renewal", customers: 9, monthly: 30 }, { reason: "payment failing", customers: 6, monthly: 20 }, { reason: "cancelled the trial", customers: 3, monthly: 10.63 }] }], now)
    const items = attention(d, summaries, analytics, reviews, now)
    expect(items.map((i) => [i.kind, i.tone, i.text])).toEqual([
      ["issue", "bad", "Error escalating: Issue ESC"],
      ["crash", "bad", "Only 93.8% of people crash-free on Android 0.1.18"],
      ["risk", "warn", "18 customers are about to stop paying"],
      ["release", "warn", "1.12 on iOS: preparing for submission for 4 days"],
      ["revenue", "warn", "No revenue in the last 7 days"],
      ["reviews", "warn", "1 unhappy review without a reply"],
    ])
    expect(items.find((i) => i.kind === "release")).toMatchObject({ detail: "TestFlight 1.12 (329) is ready", href: "#apps?app=captions-bro&tab=versions&platform=ios" })
    expect(items.find((i) => i.kind === "risk")).toMatchObject({ detail: "$60.63 a month at stake · 9 turned off renewal, 6 payment failing, 3 cancelled the trial", measure: 18 })
    // Keys name the version (a snooze never covers the next one) and leave out the days counted, so they hold from day to day.
    expect(items.map((i) => i.key)).toEqual(expect.arrayContaining(["crash-1-crash-android-Android_0.1.18", "release-1-1.12-ios-Preparing_for_submission"]))
    expect(attention(d, summaries, analytics, reviews, now + D).find((i) => i.kind === "release")?.key).toBe("release-1-1.12-ios-Preparing_for_submission")
    expect(attention(data({}), appSummaries(data({}), [app], undefined, undefined, undefined, now), undefined, [], now)).toEqual([])
    // Unhappy reviews in both stores: the link opens the store with most of them and the detail names the split.
    const mixed = [...reviews, { appId: 1, store: "app_store", rating: 1, responded: false, at: now - D }, { appId: 1, store: "play", rating: 2, responded: false, at: now - D }] as Review[]
    expect(attention(d, summaries, analytics, mixed, now).find((i) => i.kind === "reviews")).toMatchObject({ text: "3 unhappy reviews without a reply",
      detail: "1–2 stars in the last 14 days · 1 on App Store, 2 on Google Play", href: "#apps?app=captions-bro&tab=reviews&store=play&rating=low" })
  })

  it("hides snoozed items until they end or get clearly worse", () => {
    const item = (key: string, measure?: number) => ({ key, appId: 1, kind: "risk", tone: "warn", text: key, measure }) as Attention
    const snooze = (key: string, measure: number | null, until = now + D) => ({ key, until, measure, by: "taras", created: now - D })
    const snoozes = [snooze("risk-1", 18), snooze("reviews-1", 1), snooze("revenue-1", null, now - 1), snooze("mrr-1", 0.2), snooze("release-1", null)]
    const { shown, snoozed } = applySnoozes([item("risk-1", 22), item("reviews-1", 2), item("revenue-1"), item("mrr-1", 0.26), item("release-1"), item("crash-1", 0.07)], snoozes, now)
    // 22 is under a quarter worse than 18; two unhappy reviews are twice one; the revenue snooze ended; recurring revenue fell 26% against 20%.
    expect(shown.map((i) => i.key)).toEqual(["reviews-1", "revenue-1", "mrr-1", "crash-1"])
    expect(snoozed.map((s) => s.item.key)).toEqual(["risk-1", "release-1"])
    expect(applySnoozes([item("risk-1", 23)], snoozes, now).shown).toHaveLength(1)
  })

  it("adds up recurring revenue, revenue and customers at risk across apps", () => {
    const other = { ...app, id: 2, slug: "screenshot-bro" } as App
    const d = data({ apps: [app, other], purchases: [purchase(0, 60, { mrr: 150 }), purchase(30, 0, { mrr: 100 }), purchase(1, 60, { mrr: 150 }), purchase(9, 30), { ...purchase(0, 0, { mrr: 50 }), appId: 2 }, { ...purchase(2, 40, { mrr: 50 }), appId: 2 }] as AppsData["purchases"] })
    const rows = appSummaries(d, [app, other], undefined, undefined, [{ appId: 1, customers: 1, paying: 1, subscribedNow: 1, inTrial: 0, atRisk: 2, atRiskMonthly: 7.5 }], now)
    expect(totals(rows)).toMatchObject({ mrr: 200, mrrDelta: 50, mrrChange: 0.5, revenue: 100, revenueDelta: 70, atRisk: 2, atRiskMonthly: 7.5 })
  })
})

describe("funnel", () => {
  it("follows people from the paywall to renewals and returns what ads paid back", () => {
    const d = data({
      purchases: [purchase(3, 10, { trials: 4, subscriptions: 2, newCustomers: 100, trialConversions: 1, completedTrials: 3, refunds: 1 }), purchase(120, 99, { trials: 50 })] as AppsData["purchases"],
      renewals: [{ appId: 1, count: 1 }, { appId: 2, count: 40 }],
    })
    const analytics = { versions: [{ appId: 1, platform: "ios", version: "", users: 2260, weekUsers: 0, firstSeen: 0, lastSeen: 0, events: { $paywall: [3000, 1949], $purchase: [80, 70] } }], days: [] } as unknown as Analytics
    const ads = { since: "2026-10-01", currency: "USD", campaigns: [{ spend: 50, revenue: 75, trials: 6, paying: 3 }] } as unknown as AdsData
    expect(funnel(d, app, analytics, ads, now)).toEqual({
      app: { people: 2260, paywall: 1949, bought: 70 },
      subscriptions: { newCustomers: 100, trials: 4, completedTrials: 3, trialConversions: 1, newPaid: 2, renewals: 1, refunds: 1 },
      ads: { since: "2026-10-01", spend: 50, currency: "USD", revenue: 75, trials: 6, paying: 3, roas: 1.5 },
    })
    // Without the server's count, renewals are unknown rather than zero.
    expect(funnel({ ...d, renewals: undefined }, app, analytics, undefined, now).subscriptions?.renewals).toBeNull()
  })
})

describe("apps home page", () => {
  it("leads with what needs attention and one row of figures per app, with customers at risk for the owner", async () => {
    const base = routes()
    mockApi((path) => path.startsWith("/api/purchases") ? purchasesToYesterday() : base(path))
    await renderApp()
    const row = await waitFor(() => { const r = document.querySelector('[data-app="captions-bro"]'); expect(r).not.toBeNull(); return r as HTMLElement })
    expect(row).toHaveTextContent(/Captions Bro.*iOS 1\.11.*Android 0\.1\.18.*\$12\.50/)
    expect(within(row).getByRole("link", { name: /Captions Bro/ })).toHaveAttribute("href", "#apps?app=captions-bro")
    expect(await screen.findByRole("columnheader", { name: "At risk" })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-kind="risk"]')).toHaveTextContent(/2 customers are about to stop paying.*\$7\.32 a month at stake · 1 turned off renewal, 1 payment failing/))
    expect(document.querySelector('[data-kind="reviews"] a')).toHaveAttribute("href", "#apps?app=captions-bro&tab=reviews&store=play&rating=low")
  })

  it("snoozes an item for a week and shows it again on request", async () => {
    let snoozes: unknown[] = []
    const base = routes()
    const calls = mockApi((path, init) => {
      if (path === "/api/attention/snoozes" && init?.method === "POST") { const b = JSON.parse(String(init.body)); snoozes = [{ key: b.key, until: now + b.days * D, measure: b.measure, by: "taras", created: now }]; return { snoozes } }
      if (path === "/api/attention/snoozes/wake") { snoozes = []; return { snoozes } }
      if (path === "/api/attention/snoozes") return { snoozes }
      return base(path)
    })
    await renderApp()
    const user = userEvent.setup()
    await waitFor(() => expect(document.querySelector('[data-kind="risk"]')).not.toBeNull())
    await user.click(screen.getByRole("button", { name: /Snooze: 2 customers are about to stop paying/ }))
    await user.click(await screen.findByRole("menuitem", { name: "For a week" }))
    await waitFor(() => expect(calls.find((c) => c.method === "POST" && c.path === "/api/attention/snoozes")?.body).toEqual({ key: "risk-1", days: 7, measure: 2 }))
    await waitFor(() => expect(document.querySelector('[data-kind="risk"]')).toBeNull())
    await user.click(screen.getByRole("button", { name: "1 snoozed" }))
    const row = screen.getByText(/2 customers are about to stop paying/).closest("li")!
    await user.click(within(row).getByRole("button", { name: "Show again" }))
    await waitFor(() => expect(calls.find((c) => c.path === "/api/attention/snoozes/wake")?.body).toEqual({ key: "risk-1" }))
    await waitFor(() => expect(document.querySelector('[data-kind="risk"]')).not.toBeNull())
  })

  it("never asks for customers or snoozes for members", async () => {
    const calls = mockApi(routes(member))
    await renderApp()
    await waitFor(() => expect(document.querySelector('[data-app="captions-bro"]')).not.toBeNull())
    expect(screen.queryByRole("columnheader", { name: "At risk" })).toBeNull()
    expect(calls.some((c) => c.path.startsWith("/api/customers") || c.path.startsWith("/api/attention"))).toBe(false)
    expect(screen.queryByRole("button", { name: /^Snooze/ })).toBeNull()
  })
})

describe("testing tab", () => {
  it("hides checked changes and marks a build's changes checked at once", async () => {
    const calls = mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=testing")
    const user = userEvent.setup()
    await waitFor(() => expect(document.querySelector('[data-test="12"]')).not.toBeNull())
    await user.click(screen.getByRole("button", { name: /Hide checked/ }))
    expect(location.hash).toContain("hide=checked")
    expect(document.querySelector('[data-test="12"]')).toBeNull()
    // Group counts still cover the checked changes they hide.
    expect([...document.querySelectorAll(".test-group h3")].map((h) => h.textContent?.match(/\d+ of \d+ checked/)?.[0])).toContain("1 of 3 checked")
    await user.click(screen.getByRole("button", { name: /Mark all 2 checked/ }))
    await waitFor(() => expect(calls.filter((c) => c.method === "POST" && /^\/api\/changes\/(11|14)$/.test(c.path)).map((c) => c.body)).toEqual([{ marked: true }, { marked: true }]))
    expect(await screen.findByText("Everything here is checked")).toBeInTheDocument()
  })
})

describe("review replies", () => {
  it("has Codex draft a reply the owner edits, copies and posts in the store's console", async () => {
    let status: "none" | "running" | "done" = "none"
    const result = { reply: "Danke! Das Exportproblem ist in 0.1.20 behoben, bitte aktualisiere die App.", language: "German", check: ["Make sure 0.1.20 is live before posting"] }
    const view = () => ({ status, job: status === "none" ? null : { id: 1, requested: now, started: now, finished: 0, error: "" }, analysis: status === "done" ? { id: 1, generated: now, model: "gpt-test", result } : null, runnerOnline: true })
    const base = routes()
    const calls = mockApi((path, init) => {
      if (path.startsWith("/api/review/reply")) { if (init?.method === "POST") status = "running"; return view() }
      return base(path)
    })
    await renderApp("#apps?app=captions-bro&tab=reviews&store=play")
    const user = userEvent.setup()
    const review = await waitFor(() => { const r = document.querySelector('[data-review="gp:unhappy"]'); expect(r).not.toBeNull(); return r as HTMLElement })
    await user.click(within(review).getByRole("button", { name: /Draft a reply/ }))
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/review/reply?app=1&id=play%3Agp%3Aunhappy")).toBe(true))
    expect(await within(review).findByRole("status")).toHaveTextContent(/Codex is writing/)
    status = "done"
    const box = await within(review).findByRole("textbox", { name: "Reply" }, { timeout: 5000 })
    expect(box).toHaveValue(result.reply)
    expect(review).toHaveTextContent(/by Codex gpt-test.*German/)
    expect(review).toHaveTextContent(/Check before posting: Make sure 0\.1\.20 is live/)
    expect(within(review).getByRole("link", { name: /Open Play Console/ })).toHaveAttribute("href", "https://play.google.com/console")
    // Google Play refuses replies over 350 characters.
    await user.clear(box); await user.type(box, "x".repeat(351))
    expect(review).toHaveTextContent(/351 \/ 350 — Google Play refuses longer replies/)
  }, 20000)

  it("offers no drafts to members", async () => {
    mockApi(routes(member))
    await renderApp("#apps?app=captions-bro&tab=reviews&store=play")
    await waitFor(() => expect(document.querySelector('[data-review="gp:unhappy"]')).not.toBeNull())
    expect(screen.queryByRole("button", { name: /Draft a reply/ })).toBeNull()
  })
})

describe("customers at risk", () => {
  const atRiskCustomer = (id: string, status: string, autoRenew: string, usd: number) => ({ id, status, spent: usd, updated: now, posthog: null, sentry: null,
    revenuecat: { firstSeen: now - 40 * D, lastSeen: now, country: "US", attributes: {}, aliases: [], purchases: [], entitlements: [], subscriptions: [{ product: "Monthly", period: "month", store: "app_store", status, autoRenew, startsAt: now - 30 * D, periodStartsAt: now - 5 * D, periodEndsAt: now + 3 * D, endsAt: now + 3 * D, access: true, usd, country: "US", offering: "" }] } })
  const list = [atRiskCustomer("a", "active", "will_not_renew", 4.99), atRiskCustomer("b", "in_billing_retry", "will_renew", 3.99), atRiskCustomer("c", "active", "will_not_renew", 2.99), atRiskCustomer("d", "active", "will_renew", 9.99)]

  it("groups them by why, biggest first", () => {
    expect(riskReasons(list as unknown as Customer[])).toEqual([{ reason: "Turned off renewal", customers: 2, monthly: 4.99 + 2.99 }, { reason: "Payment failing", customers: 1, monthly: 3.99 }])
  })

  it("shows why on the Customers tab and narrows the list to one reason", async () => {
    const base = routes()
    mockApi((path) => (path.startsWith("/api/customers?") ? { links: { project: "p", posthog: 1, posthogMatched: 0, sentry: 0, sentryMatched: 0 }, customers: list } : base(path)))
    const first = await renderApp("#apps?app=captions-bro&tab=customers&show=risk")
    const user = userEvent.setup()
    const reasons = await screen.findByRole("group", { name: "Why they are at risk" })
    expect(reasons).toHaveTextContent(/Turned off renewal2\$7\.98 a month · Access runs to the end of the paid period/)
    await user.click(within(reasons).getByRole("button", { name: /Payment failing/ }))
    expect(location.hash).toContain("reason=Payment")
    await waitFor(() => expect(document.querySelectorAll(".customer-list > li")).toHaveLength(1))
    await user.click(within(reasons).getByRole("button", { name: /Payment failing/ }))
    await waitFor(() => expect(document.querySelectorAll(".customer-list > li")).toHaveLength(3))
    // A reason no one in the list has filters nothing, so the list never empties without a card to undo it.
    first.unmount()
    const second = await renderApp("#apps?app=captions-bro&tab=customers&show=risk&reason=Cancelled%20the%20trial")
    await waitFor(() => expect(second.container.querySelectorAll(".customer-list > li")).toHaveLength(3))
  })
})

describe("release notes drafts", () => {
  it("has Codex draft the next version's What's New from the release checklist", async () => {
    let status: "none" | "done" = "none"
    const result = { notes: "• Karaoke highlighting follows each word\n• Fixed the playhead sticking after seeking", check: ["Make sure karaoke is on iOS"] }
    const base = routes()
    const calls = mockApi((path, init) => {
      if (path.startsWith("/api/release/notes")) { if (init?.method === "POST") status = "done"; return { status, job: null, analysis: status === "done" ? { id: 1, generated: now, model: "gpt-test", result } : null, runnerOnline: true } }
      return base(path)
    })
    await renderApp("#apps?app=captions-bro&tab=versions&platform=ios")
    const user = userEvent.setup()
    const checklist = await waitFor(() => { const c = document.querySelector(".release-checklist"); expect(c).not.toBeNull(); return c as HTMLElement })
    await user.click(within(checklist).getByRole("button", { name: /Draft with Codex/ }))
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/release/notes?app=1&platform=ios&version=1.12")).toBe(true))
    expect(await within(checklist).findByRole("textbox", { name: "Release notes" })).toHaveValue(result.notes)
    expect(checklist).toHaveTextContent(/What’s new in 1\.12/)
    expect(checklist).toHaveTextContent(/\/ 4000/)
    expect(checklist).toHaveTextContent(/Check before posting: Make sure karaoke is on iOS/)
    expect(within(checklist).getByRole("link", { name: /Open App Store Connect/ })).toBeInTheDocument()
  })

  it("opens the version a link asks for", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=versions&platform=ios&version=1.11")
    const card = await waitFor(() => { const c = document.querySelector("[data-version='ios-1.11']"); expect(c).not.toBeNull(); return c as HTMLElement })
    expect(card).toHaveAttribute("data-target", "true")
    expect(document.querySelectorAll("[data-target]")).toHaveLength(1)
    // A keyboard user lands on the version: its heading takes the focus.
    await waitFor(() => expect(document.activeElement).toBe(within(card).getByRole("heading", { name: "1.11" })))
  })

  it("offers no drafts to members", async () => {
    mockApi(routes(member))
    await renderApp("#apps?app=captions-bro&tab=versions&platform=ios")
    await waitFor(() => expect(document.querySelector(".release-checklist")).not.toBeNull())
    expect(screen.queryByRole("button", { name: /Draft with Codex/ })).toBeNull()
  })
})

describe("production cut", () => {
  it("dates a Google Play build by its first sighting on any track, whatever codes the releases list", () => {
    const internal = release(1, { platform: "android", store: "play", track: "internal", version: "0.1.20", build: "28,29", created: now - 5 * D })
    const live = release(2, { platform: "android", store: "play", track: "production", version: "0.1.20", build: "29", status: "completed", created: now - D })
    expect(productionCut(data({ releases: [internal, live] }), app, "android")?.at).toBe(now - 5 * D)
  })

  it("dates the newest code production lists, whatever older code it keeps", () => {
    const play = (id: number, track: string, version: string, build: string, ago: number) => release(id, { platform: "android", store: "play", track, version, build, status: "completed", created: now - ago * D })
    // Code 28 from 0.1.19 was never imported; 29 first showed on internal 3 days ago.
    const releases = [play(2, "internal", "0.1.20", "29", 3), play(3, "production", "0.1.20", "28,29", 1)]
    expect(productionCut(data({ releases }), app, "android")?.at).toBe(now - 3 * D)
  })
})

describe("testing risk ranking", () => {
  it("orders changes by Codex's risk, then the ones it hasn't ranked, newest first", () => {
    const item = (id: number, at: number) => ({ change: { id, at } }) as TestItem
    const risks = riskMap({ summary: "", changes: [{ id: 3, risk: "low", reason: "" }, { id: 1, risk: "high", reason: "" }, { id: 2, risk: "high", reason: "" }] })
    expect(byRisk([item(1, 1), item(2, 2), item(3, 3), item(4, 4), item(5, 5)], risks).map((i) => i.change.id)).toEqual([1, 2, 3, 5, 4])
  })

  it("shows Codex's risk on each change and lists the riskiest first", async () => {
    const result = { summary: "Test the playhead fix first: playback is the core of the editor.", changes: [{ id: 14, risk: "high", reason: "playback after seeking" }, { id: 11, risk: "low", reason: "highlight styling" }] }
    const base = routes()
    const calls = mockApi((path, init) => {
      if (path.startsWith("/api/testing/triage")) return { status: init?.method === "POST" ? "queued" : "done", job: null, analysis: { id: 1, generated: now - 3600000, model: "gpt-test", result }, runnerOnline: true }
      return base(path)
    })
    await renderApp("#apps?app=captions-bro&tab=testing")
    const user = userEvent.setup()
    const panel = await waitFor(() => { const p = document.querySelector(".testing-triage"); expect(p).toHaveTextContent(/Test the playhead fix first/); return p as HTMLElement })
    expect(panel).toHaveTextContent(/1 high · 1 low · ranked 1h ago/)
    expect(document.querySelector('[data-test="14"] .risk-tag')).toHaveTextContent("High risk· playback after seeking")
    await user.click(screen.getByRole("button", { name: /Riskiest first/ }))
    expect(location.hash).toContain("order=risk")
    // High, then low, then the change Codex didn't rank, with the build it is in.
    expect([...document.querySelectorAll(".test-by-risk > li")].map((li) => li.getAttribute("data-test"))).toEqual(["14", "11", "12"])
    await user.click(within(panel).getByRole("button", { name: /Rank again/ }))
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/testing/triage?app=1")).toBe(true))
  })

  it("asks members for no ranking", async () => {
    const calls = mockApi(routes(member))
    await renderApp("#apps?app=captions-bro&tab=testing")
    await waitFor(() => expect(document.querySelector('[data-test="14"]')).not.toBeNull())
    expect(document.querySelector(".testing-triage")).toBeNull()
    expect(calls.some((c) => c.path.startsWith("/api/testing/triage"))).toBe(false)
  })
})

describe("website analytics (GA4)", () => {
  const webDetail = () => ({
    appId: 1, propertyId: "456789012", updated: now - 600000,
    summary: {
      "7d": { users: 240, newUsers: 210, sessions: 310, engagedSessions: 200, pageviews: 490, avgDuration: 84 },
      prev7d: { users: 180, newUsers: 160, sessions: 230, engagedSessions: 140, pageviews: 360, avgDuration: 72 },
      "30d": { users: 920, newUsers: 810, sessions: 1200, engagedSessions: 780, pageviews: 1900, avgDuration: 81 },
      "90d": { users: 2500, newUsers: 2200, sessions: 3400, engagedSessions: 2100, pageviews: 5200, avgDuration: 79, storeClicks: 210, storeClickUsers: 150 },
    },
    days: [{ day: day(0), users: 42, newUsers: 38, sessions: 55, engagedSessions: 37, pageviews: 90, avgDuration: 91 }],
    sources: { "30d": [{ channel: "Organic Search", sourceMedium: "google / organic", users: 500, sessions: 650, engagedSessions: 450 }], "90d": [] },
    pages: { "30d": [{ path: "/", users: 900, pageviews: 1400, sessions: 1100, engagedSessions: 720, avgDuration: 80 }], "90d": [] },
    countries: { "30d": [{ country: "US", users: 400, sessions: 520 }], "90d": [] },
    devices: { "30d": [{ device: "mobile", users: 600, sessions: 750 }], "90d": [] },
    clicks: { "30d": [{ url: "https://apps.apple.com/us/app/captions-bro/id6770987720", clicks: 88, users: 75 }], "90d": [{ url: "https://apps.apple.com/us/app/captions-bro/id6770987720", clicks: 210, users: 190 }] },
  })

  it("adds Website KPI, portfolio column, funnel step and Website tab breakdowns", async () => {
    const web = webDetail()
    const base = routes()
    mockApi((path) => {
      if (path === "/api/website") return { apps: [web] }
      if (path.startsWith("/api/website?")) return web
      return base(path)
    })
    // Home page shows Website, 7 days column once connected.
    await renderApp("#apps")
    expect(await screen.findByRole("columnheader", { name: "Website, 7 days" })).toBeInTheDocument()
    const row = document.querySelector('[data-app="captions-bro"]') as HTMLElement
    expect(within(row).getByRole("link", { name: "240" })).toHaveAttribute("href", "#apps?app=captions-bro&tab=website")

    // Funnel includes Landing page (GA4) step when website data exists.
    const f = funnel(data({}), app, undefined, undefined, now, web)
    expect(f.website).toEqual({ visitors: 2500, sessions: 3400, engagedSessions: 2100, storeClicks: 210, storeClickUsers: 150 })
  })

  it("ends the daily series at the last day Google Analytics has, and counts people on store links once or not at all", () => {
    const row = (ago: number) => ({ day: day(ago), users: 5, newUsers: 0, sessions: 5, engagedSessions: 0, pageviews: 5, avgDuration: 0 })
    // The property is in a time zone where today has not begun: no empty bar for it.
    expect(websiteDays([row(1), row(3)], 3, now).map((d) => [d.day, d.users])).toEqual([[day(3), 5], [day(2), 0], [day(1), 5]])
    expect(websiteDays([row(0)], 2, now).map((d) => d.day)).toEqual([day(1), day(0)])
    const clicks = [{ url: "https://apps.apple.com/us/app/captions-bro/id6770987720", clicks: 8, users: 5 }, { url: "https://apps.apple.com/app/id6770987720", clicks: 3, users: 3 }]
    expect(storeClickTotals(clicks, { ascId: "6770987720" })).toEqual({ clicks: 11, users: null })
  })

  it("leaves probably automated visits out of the figures until they are asked for", async () => {
    const web = webDetail(), bots = { users: 700, newUsers: 700, sessions: 700, engagedSessions: 7, pageviews: 700, avgDuration: 1 }
    const marked = {
      ...web, summary: { ...web.summary, "7d": { ...web.summary["7d"], automated: { ...bots, users: 90, newUsers: 90, sessions: 100, engagedSessions: 0, pageviews: 100, avgDuration: 0 } }, "30d": { ...web.summary["30d"], automated: bots } },
      sources: { "30d": [{ channel: "Direct", sourceMedium: "(direct) / (none)", users: 760, sessions: 760, engagedSessions: 40, automated: { users: 700, sessions: 700, engagedSessions: 7 } }, ...web.sources["30d"]], "90d": [] },
      countries: { "30d": [{ country: "SG", users: 700, sessions: 700, automated: { users: 700, sessions: 700 } }, ...web.countries["30d"]], "90d": [] },
      devices: { "30d": [{ device: "desktop", users: 800, sessions: 800, automated: { users: 700, sessions: 700 } }, ...web.devices["30d"]], "90d": [] },
      pages: { "30d": [{ path: "/bots", users: 700, pageviews: 1500, sessions: 700, engagedSessions: 7, avgDuration: 1, automated: { users: 700, pageviews: 1500, sessions: 700, engagedSessions: 7, avgDuration: 1 } }, ...web.pages["30d"]], "90d": [] },
      clicks: { "30d": [{ ...web.clicks["30d"][0], automated: { clicks: 8, users: 5 } }], "90d": [] },
    }
    const real = withoutAutomated(marked)
    expect(real.summary["7d"]).toMatchObject({ users: 150, sessions: 210, engagedSessions: 200 })
    expect(real.summary["7d"]!.avgDuration).toBeCloseTo(124) // 84 s × 310 sessions, over the 210 that are left.
    expect(real.summary.prev7d).toEqual(web.summary.prev7d)
    expect(real.countries["30d"]!.map((c) => c.country)).toEqual(["US"])
    expect(real.sources["30d"]!.map((s) => [s.channel, s.sessions])).toEqual([["Organic Search", 650], ["Direct", 60]])
    // A row that the import did not mark stays, also without sessions. Estimated counts never leave more engaged sessions than sessions.
    const odd = withoutAutomated({ ...marked, countries: { "30d": [{ country: "PL", users: 1, sessions: 0 }] }, summary: { "7d": { ...bots, sessions: 701, engagedSessions: 12, automated: bots } } })
    expect(odd.countries["30d"]).toHaveLength(1)
    expect(odd.summary["7d"]).toMatchObject({ sessions: 1, engagedSessions: 1 })
    // The parts can count more visitors than the total, but the sessions that are left are still people.
    expect(withoutAutomated({ ...marked, countries: { "30d": [{ country: "SG", users: 700, sessions: 730, automated: { users: 700, sessions: 700 } }] } }).countries["30d"]).toMatchObject([{ users: 0, sessions: 30 }])
    expect(real.devices["30d"]!.map((d) => [d.device, d.users])).toEqual([["mobile", 600], ["desktop", 100]])
    expect(real.pages["30d"]!.map((p) => p.path)).toEqual(["/"])
    expect(real.clicks["30d"]![0]).toMatchObject({ clicks: 80, users: 70 })
    const base = routes()
    mockApi((path) => path === "/api/website" ? { apps: [marked] } : path.startsWith("/api/website?") ? marked : base(path))
    await renderApp("#apps?app=captions-bro&tab=website")
    const note = await waitFor(() => { const el = document.querySelector(".automated-visits") as HTMLElement; expect(el).not.toBeNull(); return el })
    expect(note).toHaveTextContent("About 700 of 920 visitors are probably automated (30d). They open the address directly from Singapore, and almost none")
    expect(document.querySelector('[data-kpi="website"]')).toHaveTextContent(/150.*without 90 probably automated/)
    const tab = document.querySelector(".website-tab") as HTMLElement
    expect(within(tab).getByText("Visitors (30d)").closest("div")).toHaveTextContent("220")
    expect(within(tab).queryByText("probably automated")).toBeNull()
    await userEvent.setup().click(within(note).getByRole("switch", { name: "Include them" }))
    expect(within(tab).getByText("Visitors (30d)").closest("div")).toHaveTextContent("920")
    expect(within(tab).getByText("probably automated").closest("li")).toHaveTextContent("Singapore")
    expect(location.hash).toContain("automated=show")
  })

  it("renders Website tab metrics, sources, pages, countries and store link clicks", async () => {
    const web = webDetail()
    const base = routes()
    mockApi((path) => {
      if (path === "/api/website") return { apps: [web] }
      if (path.startsWith("/api/website?")) return web
      return base(path)
    })
    await renderApp("#apps?app=captions-bro&tab=website")
    await waitFor(() => expect(document.querySelector(".website-tab")).not.toBeNull())
    expect(document.querySelector('[data-kpi="website"]')).toHaveTextContent(/Website visitors.*240.*7 days to yesterday/)
    const tab = document.querySelector(".website-tab") as HTMLElement
    expect(tab).toHaveTextContent(/920/)
    expect(tab).toHaveTextContent(/Organic Search/)
    expect(tab).toHaveTextContent(/United States/)
    expect(tab).toHaveTextContent(/App Store/)
    expect(tab).toHaveTextContent(/88 clicks/)
  })
})
