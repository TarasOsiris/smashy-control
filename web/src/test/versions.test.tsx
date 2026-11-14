import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { App, AppsData, Change, Release } from "@/lib/applog"
import { atRisk, monthlyValue, type Customer } from "@/lib/customers"
import type { Analytics } from "@/lib/health"
import { appKpis, buildLabel, byBuild, testingQueue, versionsOf } from "@/lib/versions"
import { mockApi, renderApp } from "./harness"
import { member, routes } from "./fixtures"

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
    expect(versions[0]).toMatchObject({ first: now - 2 * D, previous: "1.11", live: false })
    expect(versions[0].changes.map((c) => c.title)).toEqual(["Shared code", "In 1.12"])
    expect(versions[1]).toMatchObject({ live: true, previous: null })
    expect(versions[1].changes.map((c) => c.id)).toEqual([1])
    // Google Play names versions "3 (1.12)"; they read as 1.12.
    expect(versionsOf(d, app, "android").map((v) => v.version)).toEqual(["1.12"])
    expect(buildLabel(d.releases[4])).toBe("Production 1.12 (3)")
    expect(buildLabel(d.releases[2])).toBe("TestFlight 1.12 (171)")
  })

  it("queues unchecked changes with a testing guide under the first build after them", () => {
    const d = data({
      releases: [release(1, { build: "171", created: now - 5 * D }), release(2, { build: "172", created: now - D }), release(3, { platform: "android", store: "play", track: "internal", version: "1.2", build: "9", created: now - 2 * D })],
      changes: [
        change(1, 6 * D, { details: guide, title: "In 171" }), change(2, 3 * D, { details: guide, title: "In 172" }), change(3, 3 * D, { details: guide, platforms: "android", title: "Android, internal 9" }),
        change(4, 0, { details: guide, title: "Too new" }), change(5, 3 * D, { details: guide, marked: true }), change(6, 3 * D, { details: "No guide" }),
        change(7, 3 * D, { details: "x\n\nHow to test: nothing to test — docs" }),
      ],
    })
    const queue = testingQueue(d, app)
    expect(queue.map((q) => q.change.title)).toEqual(["Too new", "In 172", "Android, internal 9", "In 171"])
    expect(queue.find((q) => q.change.title === "In 172")!.build?.build).toBe("172")
    expect(queue.find((q) => q.change.title === "Android, internal 9")!.build?.build).toBe("9")
    expect(queue[0].build).toBeNull()
    const groups = byBuild(queue)
    expect(groups.map((g) => g.build ? buildLabel(g.build) : "none")).toEqual(["none", "TestFlight 1.0 (172)", "Internal testing 1.2 (9)", "TestFlight 1.0 (171)"])
  })

  it("sums the last week against the one before and reads the newest subscription snapshot", () => {
    const day = (ago: number) => new Date(now - ago * D).toISOString().slice(0, 10)
    const p = (ago: number, revenue: number, extra: Record<string, unknown> = {}) => ({ appId: 1, day: day(ago), currency: "USD", revenue, transactions: 1, subscriptions: 1, trials: 2, refunds: 0, expired: 0, cancellations: null, incomplete: 0, ...extra })
    const d = data({ purchases: [p(0, 30, { mrr: 150, actives: 40, activeTrials: 3 }), p(3, 20), p(8, 25), p(30, 5, { mrr: 100, actives: 30 })] as AppsData["purchases"] })
    const kpis = Object.fromEntries(appKpis(d, app, undefined, [{ store: "app_store", average: 4.6, count: 120 }], now).map((k) => [k.key, k]))
    expect(kpis.mrr).toMatchObject({ value: 150, change: 0.5 })
    expect(kpis.actives).toMatchObject({ value: 40, note: "and 3 in a trial" })
    expect(kpis.revenue).toMatchObject({ value: 50, change: 1 })
    expect(kpis.subscriptions).toMatchObject({ value: 2, note: "4 trials started" })
    expect(kpis.rating).toMatchObject({ value: 4.6, note: "120 ratings" })
    // Crash-free users of each live version, when Sentry has enough people on it.
    const live = data({ releases: [release(1, { store: "app_store", version: "1.11", status: "READY_FOR_SALE" })] })
    const analytics = { versions: [], days: [], crashFree: [{ appId: 1, platform: "ios", version: "1.11", release: "", sessions: 900, users: 400, crashFreeUsers: 0.995, crashFreeSessions: 0.999, newIssues: 0, url: "" }] } as unknown as Analytics
    expect(appKpis(live, app, analytics, [], now).find((k) => k.key === "crash-ios")).toMatchObject({ value: 0.995, label: "Crash-free users, iOS 1.11" })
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
    const calls = mockApi(routes(member))
    await renderApp("#apps?app=captions-bro&tab=testing")
    const user = userEvent.setup()
    expect(await screen.findByRole("tab", { name: /Testing\s*1/ })).toHaveAttribute("aria-selected", "true")
    expect(screen.queryByRole("tab", { name: /Customers/ })).toBeNull()
    const item = await waitFor(() => { const el = document.querySelector('[data-test="14"]'); expect(el).not.toBeNull(); return el as HTMLElement })
    expect(item.closest(".test-group")).toHaveAttribute("data-build", "none")
    expect(item).toHaveTextContent(/Android playhead fix.*Android.*Where.*Android › Editor.*Drag the playhead.*Expected.*moves from where you dropped it/)
    await user.click(within(item).getByRole("button", { name: /Mark checked/ }))
    await waitFor(() => expect(calls.find((c) => c.path === "/api/changes/14" && c.method === "POST")?.body).toEqual({ marked: true }))
    await user.click(screen.getByRole("tab", { name: "Versions" }))
    const card = await waitFor(() => { const el = document.querySelector('[data-version="ios-1.12"]'); expect(el).not.toBeNull(); return el as HTMLElement })
    expect(card).toHaveTextContent(/1\.12.*iOS.*App Store.*Waiting for Review/i)
    expect(document.querySelector('[data-version="ios-1.11"]')).toHaveTextContent(/1\.11.*Live/)
    // Headline figures sit above the tabs: last week's revenue from the purchases import.
    expect(document.querySelector('[data-kpi="revenue"]')).toHaveTextContent(/Revenue, last 7 days\$50\.94/)
  })
})
