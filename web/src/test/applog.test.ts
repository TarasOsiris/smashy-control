import { describe, expect, it } from "vitest"
import { byDay, customerName, customerUrl, daySummary, listedDays, entries, isProduction, liveVersion, markable, platformFacts, releaseLines, productName, splitGuide, staleImports, statusLabel, statusTone, timeline, trialRows, type AppsData, type CustomerEvent } from "@/lib/applog"
import { apps, changes, purchases, releases } from "./fixtures"

const data = (): AppsData => ({ ...apps(), ...changes(), ...releases(), ...purchases() } as unknown as AppsData)

describe("app log", () => {
  it("labels and tones store states", () => {
    expect(statusLabel("READY_FOR_DISTRIBUTION")).toBe("Released")
    expect(statusLabel("inProgress 20%")).toBe("Rolling out 20%")
    expect(statusLabel("SOMETHING_NEW")).toBe("Something new")
    expect(statusTone("WAITING_FOR_REVIEW")).toBe("pending")
    expect(isProduction({ store: "play", track: "production", status: "completed" })).toBe(true)
    expect(isProduction({ store: "play", track: "internal", status: "completed" })).toBe(false)
    expect(isProduction({ store: "direct", track: "", status: "published" })).toBe(true)
    expect(statusLabel("published")).toBe("Released")
  })
  it("filters the timeline by platform and view, skipping undated baseline releases", () => {
    const all = timeline(data(), new Set([1, 2]), "all", "all")
    expect(all.filter((x) => x.kind === "release").map((x) => x.item.id).sort()).toEqual([21, 22, 24, 25])
    expect(all.filter((x) => x.kind === "customer")).toHaveLength(3)
    const android = timeline(data(), new Set([1, 2]), "android", "all")
    expect(android.map((x) => x.kind)).toEqual(["change", "release", "customer"])
    expect(timeline(data(), new Set([1]), "mac", "purchases")).toEqual([])
    expect(timeline(data(), new Set([1]), "all", "releases").every((x) => x.kind === "release")).toBe(true)
    expect(timeline(data(), new Set([1]), "all", "changes").every((x) => x.kind === "change")).toBe(true)
  })
  it("turns a day into milestones, version steps and collapsed minor changes", () => {
    const d = data()
    d.events.push({ ...d.events[0], id: 30, platform: "mac" })
    const today = byDay(timeline(d, new Set([1]), "all", "all"))[0]
    const rows = entries(today.items)
    const progress = rows.filter((r) => r.kind === "progress")
    expect(progress).toHaveLength(1)
    expect(progress[0].kind === "progress" && progress[0].steps.map((s) => s.status)).toEqual(["READY_FOR_REVIEW", "WAITING_FOR_REVIEW"])
    expect(progress[0].kind === "progress" && progress[0].steps[1].platforms).toEqual(["ios", "mac"])
    // Newest first, whatever the kind.
    expect(rows.map((r) => r.at)).toEqual([...rows.map((r) => r.at)].sort((a, b) => b - a))
    const old = entries(byDay(timeline(d, new Set([1]), "all", "all")).find((g) => g.day === "2026-01-05")!.items)
    expect(old.map((r) => r.kind)).toEqual(["change", "minor"])
    // "Nothing to test" commits fold in with the minor changes.
    const quiet = entries([1, 2].map((i) => ({ kind: "change" as const, day: "2026-01-06", at: i, item: { ...d.changes[0], id: 100 + i, type: "ui", minor: false, details: "How to test: nothing to test — agent instructions" } })))
    expect(quiet.map((r) => r.kind)).toEqual(["minor"])
    expect(old[1].kind === "minor" && old[1].items).toHaveLength(2)
    const direct = entries(timeline(d, new Set([1]), "mac", "releases")).find((r) => r.kind === "milestone")
    expect(direct?.kind === "milestone" && direct.item.notes).toMatch(/Faster export/)
  })
  it("adds up a day for its header", () => {
    const d = data(), today = byDay(timeline(d, new Set([1]), "all", "all"))[0]
    expect(daySummary(today.day, today.items, d.purchases)).toMatchObject({ releases: 0, changes: 2, revenue: 19.99, source: "events", subscribers: 1, cancellations: 1, incomplete: true })
    // The capped feed's oldest day, and stores without transaction history, fall back to RevenueCat's chart.
    expect(daySummary(today.day, today.items, d.purchases, today.day)).toMatchObject({ revenue: 50.94, source: "chart" })
    const lump = today.items.map((x) => x.kind === "customer" ? { ...x, item: { ...x.item, store: "stripe", lump: 1 } } : x)
    expect(daySummary(today.day, lump, d.purchases)).toMatchObject({ revenue: 50.94, source: "chart" })
    // A refunded one-time purchase has replaced its purchase row, so it adds nothing.
    const refunded = today.items.map((x) => x.kind === "customer" && x.item.kind === "new" ? { ...x, item: { ...x.item, kind: "refund" } } : x)
    expect(daySummary(today.day, refunded, d.purchases)).toMatchObject({ revenue: 0, refunds: 1 })
    d.customers.push({ ...d.customers[0], id: 99, kind: "purchase", product: "Pro Lifetime", period: "lifetime" })
    const withPurchase = byDay(timeline(d, new Set([1]), "all", "all"))[0]
    expect(daySummary(withPurchase.day, withPurchase.items, d.purchases)).toMatchObject({ subscribers: 1, purchases: 1 })
  })
  it("shows the chart's total for a day whose payments the feed does not list, and never counts a payment on two days", () => {
    const [row] = data().purchases, day = "2026-07-20", chart = [{ ...row, day, revenue: 8, transactions: 2, refunds: 0, trials: 1 }]
    expect(daySummary(day, [], chart, "2026-07-01")).toMatchObject({ revenue: 8, source: "chart", trials: 1 })
    expect(daySummary(day, [], [{ ...chart[0], revenue: 0, transactions: 0 }], "2026-07-01")).toMatchObject({ revenue: null, trials: 1 })
    // A payment near midnight is on the chart's UTC day, but the viewer's day can be the next one.
    const paid = { ...data().customers[0], appId: row.appId, kind: "new", at: Date.parse(`${day}T23:30:00Z`) }
    expect(daySummary(day, [], chart, "2026-07-01", listedDays([paid]))).toMatchObject({ revenue: null, trials: 1 })
    expect(daySummary(day, [], chart, "2026-07-01", listedDays([paid, { ...paid, kind: "trial" }]))).toMatchObject({ revenue: null, trials: 0 })
    // A payment without an amount does not hide the chart's revenue, and events of one app do not hide the trials of another.
    expect(daySummary(day, [], chart, "2026-07-01", listedDays([{ ...paid, usd: 0, amount: 0 }]))).toMatchObject({ revenue: 8, source: "chart" })
    const other = { kind: "customer", day, at: paid.at, item: { ...paid, appId: row.appId + 1, kind: "trial" } } as Parameters<typeof daySummary>[1][number]
    expect(daySummary(day, [other], chart, "2026-07-01")).toMatchObject({ trials: 2 })
  })
  it("names customers and links them to RevenueCat", () => {
    expect(customerName("$RCAnonymousID:004264b7a623430aab5ad041d7e2348a")).toBe("#e2348a")
    expect(customerName("user-42")).toBe("user-42")
    expect(customerUrl({ project: "f6cc2c24", customer: "$RCAnonymousID:00ab" })).toBe("https://app.revenuecat.com/projects/f6cc2c24/customers/%24RCAnonymousID%3A00ab")
    expect(productName("Captions Bro Yearly", "Captions Bro")).toBe("Yearly")
    expect(productName("Lifetime", "Captions Bro")).toBe("Lifetime")
  })
  it("shows direct downloads beside the Mac App Store", () => {
    const d = data(), app = d.apps[0]
    expect(liveVersion(d, app, "mac")?.version).toBe("1.13")
    expect(platformFacts(d, app, "mac").map((f) => [f.label, f.version])).toEqual([["Live", "1.13"]])
    expect(platformFacts(d, app, "ios").map((f) => [f.label, f.version, f.note])).toEqual([["Live", "1.11", ""], ["Next", "1.12", "waiting for review"]])
  })
  it("shows Play releases dated by their version-bump commit", () => {
    const d = data(); d.events[2] = { ...d.events[2], dated: 2, baseline: 0 }
    const releases = timeline(d, new Set([1]), "android", "releases")
    expect(releases.map((x) => x.kind === "release" && x.item.track)).toEqual(["production", "internal"])
  })
  it("reports imports that stopped arriving", () => {
    expect(staleImports(apps().imports).map((s) => s.label)).toEqual(["store releases"])
    // ASO reports come once a week.
    const aso = (days: number) => staleImports({ aso: Date.now() - days * 86400000 }).some((s) => s.label === "ASO reports")
    expect([aso(2), aso(10)]).toEqual([false, true])
  })
})

describe("testing guides", () => {
  it("splits a commit body into its description and how to test it", () => {
    const { text, guide } = splitGuide([
      "Seeking no longer leaves the highlight behind.", "",
      "How to test:",
      "Where: iOS › Editor › open a project with captions › Style › Karaoke",
      "Where: Mac › same project, Style in the inspector",
      "Setup: a project with at least 30 seconds of captions",
      "1. Play the video and drag the scrubber to the middle.",
      "2. Press Play again and watch the",
      "   highlighted word.",
      "Expect:",
      "- The highlight follows the voice right away.",
      "- No word stays lit after the seek.",
    ].join("\n"))
    expect(text).toBe("Seeking no longer leaves the highlight behind.")
    expect(guide).toEqual({
      none: null,
      where: ["iOS › Editor › open a project with captions › Style › Karaoke", "Mac › same project, Style in the inspector"],
      setup: ["a project with at least 30 seconds of captions"],
      steps: ["Play the video and drag the scrubber to the middle.", "Press Play again and watch the highlighted word."],
      expect: ["The highlight follows the voice right away.", "No word stays lit after the seek."],
    })
  })
  it("understands commits with nothing to test and bodies without a guide", () => {
    expect(splitGuide("Refactor the store\n\nHow to test: nothing to test — internal refactor").guide?.none).toBe("Internal refactor")
    expect(splitGuide("How to test: n/a").guide?.none).toBe("Nothing to test by hand.")
    expect(splitGuide("We should test this later.\nTesting the waters").guide).toBeNull()
    expect(splitGuide("Plain body").text).toBe("Plain body")
  })
})

describe("marks", () => {
  it("are offered only for changes with something to check", () => {
    expect(markable({ type: "feature", details: "" })).toBe(true)
    expect(markable({ type: "fix", details: "" })).toBe(true)
    for (const type of ["release", "tests", "docs", "tooling", "aso", "marketing", "refactor"]) expect(markable({ type, details: "" })).toBe(false)
    expect(markable({ type: "feature", details: "How to test: nothing to test — internal refactor" })).toBe(false)
    expect(markable({ type: "refactor", details: "How to test:\nWhere: iOS › Settings\n1. Open Settings.\nExpect: It opens." })).toBe(true)
  })
})

describe("release lines", () => {
  it("leave out builds that match what is live and group identical platforms", () => {
    const d = data(), app = d.apps[0]
    d.releases = d.releases.filter((r) => r.store !== "direct")
    d.releases.push({ ...d.releases[0], id: 7, platform: "mac" }, { ...d.releases[1], id: 8, platform: "mac" })
    d.releases.push({ ...d.releases[2], id: 9, track: "internal" }, { ...d.releases[2], id: 10, track: "beta", version: "0.1.19", build: "28", status: "completed", created: Date.now() })
    const lines = releaseLines(d, app)
    expect(lines.map((l) => l.platforms)).toEqual([["ios", "mac"], ["android"]])
    expect(lines[1].facts.map((f) => [f.label, f.version, f.build])).toEqual([["Live", "0.1.18", "27"], ["Open test", "0.1.19", "28"]])
  })
  it("puts a trial start and its cancellation or end for the same customer and product on one row", () => {
    const e = (id: number, at: number, kind: string, customer = "a", product = "Yearly") => ({ id, appId: 1, at, kind, customer, product }) as CustomerEvent
    // Newest first, as the purchase panel orders a day.
    const rows = (events: CustomerEvent[]) => trialRows(events).map((r) => r.map((x) => x.id))
    expect(rows([e(7, 70, "trial_end"), e(6, 60, "trial_cancel"), e(5, 50, "trial_cancel", "b"), e(4, 40, "new", "c"), e(3, 30, "trial_end", "d"), e(2, 20, "trial", "d"), e(1, 10, "trial")])).toEqual([[1, 6, 7], [5], [4], [2, 3]])
    // A start alone, a cancellation before the start, two starts, and another product each keep their own row.
    expect(rows([e(2, 20, "trial"), e(1, 10, "trial_cancel")])).toEqual([[2], [1]])
    expect(rows([e(2, 20, "trial"), e(1, 10, "trial")])).toEqual([[2], [1]])
    expect(rows([e(2, 20, "trial_cancel", "a", "Yearly"), e(1, 10, "trial", "a", "Monthly")])).toEqual([[2], [1]])
  })
})
