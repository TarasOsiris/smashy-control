import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { App, AppsData, Change, Release, ReleaseEvent } from "@/lib/applog"
import { funnel } from "@/lib/funnel"
import type { Analytics, Issue } from "@/lib/health"
import type { AdsData, Review } from "@/lib/insights"
import { appSummaries, attention, totals } from "@/lib/portfolio"
import { appKpis, crashTone, newIssuesLink, relativeChange, releaseChecklist, versionsOf } from "@/lib/versions"
import { mockApi, renderApp } from "./harness"
import { member, routes } from "./fixtures"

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
    expect(kpis.users).toMatchObject({ value: 394, note: "iOS 246 · Android 148" })
    expect(kpis.users.spark?.slice(-2)).toEqual([50, 100])
    expect(kpis["rating-play"]).toMatchObject({ value: 3, note: "average of 2 reviews, 6 months", tone: "bad" })
    expect(kpis["crash-android"]).toMatchObject({ label: "Crash-free, Android 0.1.18", tone: "bad", href: expect.stringContaining("project=4512288825868288") })
    expect(kpis.issues).toMatchObject({ value: 1, tone: "bad", note: "1 crash, the widest hit 21 people" })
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
      { key: "store", label: "App Store", done: false, detail: "Preparing for submission for 4 days", tone: "warn" },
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
    const summaries = appSummaries(d, [app], analytics, undefined, [{ appId: 1, customers: 9, paying: 5, subscribedNow: 3, inTrial: 0, atRisk: 18, atRiskMonthly: 60.63 }], now)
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
    expect(attention(data({}), appSummaries(data({}), [app], undefined, undefined, undefined, now), undefined, [], now)).toEqual([])
  })

  it("adds up recurring revenue, revenue and customers at risk across apps", () => {
    const other = { ...app, id: 2, slug: "screenshot-bro" } as App
    const d = data({ apps: [app, other], purchases: [purchase(0, 60, { mrr: 150 }), purchase(30, 0, { mrr: 100 }), purchase(9, 30), { ...purchase(0, 40, { mrr: 50 }), appId: 2 }] as AppsData["purchases"] })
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
    mockApi(routes())
    await renderApp()
    const row = await waitFor(() => { const r = document.querySelector('[data-app="captions-bro"]'); expect(r).not.toBeNull(); return r as HTMLElement })
    expect(row).toHaveTextContent(/Captions Bro.*iOS 1\.11.*Android 0\.1\.18.*\$50\.94/)
    expect(within(row).getByRole("link", { name: /Captions Bro/ })).toHaveAttribute("href", "#apps?app=captions-bro")
    expect(await screen.findByRole("columnheader", { name: "At risk" })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-kind="risk"]')).toHaveTextContent(/2 customers are about to stop paying.*\$7\.32 a month/))
    expect(document.querySelector('[data-kind="reviews"] a')).toHaveAttribute("href", "#apps?app=captions-bro&tab=reviews&rating=low")
  })

  it("never asks for customers for members", async () => {
    const calls = mockApi(routes(member))
    await renderApp()
    await waitFor(() => expect(document.querySelector('[data-app="captions-bro"]')).not.toBeNull())
    expect(screen.queryByRole("columnheader", { name: "At risk" })).toBeNull()
    expect(calls.some((c) => c.path.startsWith("/api/customers"))).toBe(false)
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
    await renderApp("#apps?app=captions-bro&tab=reviews")
    const user = userEvent.setup()
    const review = await waitFor(() => { const r = document.querySelector('[data-review="gp:unhappy"]'); expect(r).not.toBeNull(); return r as HTMLElement })
    await user.click(within(review).getByRole("button", { name: /Draft a reply/ }))
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/review/reply?app=1&id=play%3Agp%3Aunhappy")).toBe(true))
    expect(await within(review).findByRole("status")).toHaveTextContent(/Codex is writing the reply/)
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
    await renderApp("#apps?app=captions-bro&tab=reviews")
    await waitFor(() => expect(document.querySelector('[data-review="gp:unhappy"]')).not.toBeNull())
    expect(screen.queryByRole("button", { name: /Draft a reply/ })).toBeNull()
  })
})
