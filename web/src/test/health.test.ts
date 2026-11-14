import { describe, expect, it } from "vitest"
import { byDay, entries, staleImports, timeline, type AppsData } from "@/lib/applog"
import { compareVersions, failureLabel, healthLink, notableIssues, percent, percentFine, plainVersion, releaseHealth, signalLink, signals, type Analytics, type UsageRow } from "@/lib/health"
import { analytics, apps, changes, purchases, releases, utcDay } from "./fixtures"

const data = (): AppsData => ({ ...apps(), ...changes(), ...releases(), ...purchases() } as unknown as AppsData)
const usage = () => analytics() as unknown as Analytics

describe("app health", () => {
  it("names failures, reads store version names and orders versions", () => {
    expect(failureLabel("export_failed")).toBe("Export failures")
    expect(failureLabel("entitlement_resolve_timed_out")).toBe("Entitlement resolve timeouts")
    expect(failureLabel("mcp_server_start_failed")).toBe("MCP server start failures")
    expect(failureLabel("$exception")).toBe("Exceptions")
    expect(plainVersion("2 (1.1)")).toBe("1.1")
    expect(plainVersion("0.1.18")).toBe("0.1.18")
    expect(["1.9", "1.11", "1.10", "0.1.18", "1.4.13"].sort(compareVersions)).toEqual(["0.1.18", "1.4.13", "1.9", "1.10", "1.11"])
    expect([percent(0), percent(0.004), percent(0.0833), percent(1)]).toEqual(["0%", "0.4%", "8%", "100%"])
  })

  it("compares a released version with the one before it, by people", () => {
    const h = releaseHealth(usage(), 1, ["android"], "0.1.17")!
    expect(h).toMatchObject({ version: "0.1.17", users: 112, previous: "0.1.15", early: false })
    expect(percent(h.share!)).toBe("37%")
    // Paywall offerings: 20 of 126 people (16%) on 0.1.15, 6 of 112 (5%) on 0.1.17: a real improvement.
    const paywall = h.lines.find((l) => l.event === "paywall_offering_failed")!
    expect(paywall).toMatchObject({ attempts: false, now: { failed: 6, of: 112 }, before: { failed: 20, of: 126 }, tone: "better" })
    // Exports are measured against the people who started one: 2 of 25 before, none of 23 now, too few for a verdict.
    const exports = h.lines.find((l) => l.event === "export_failed")!
    expect(exports).toMatchObject({ attempts: true, now: { failed: 0, of: 23 }, before: { failed: 2, of: 25 }, tone: null, events: 0, tries: 44 })
    // A version with too few people for rates says so, and versions PostHog never saw get nothing.
    expect(releaseHealth(usage(), 1, ["android"], "0.1.18")!.lines.map((l) => l.event)).toEqual(["entitlement_resolve_timed_out", "paywall_offering_failed"])
    expect(releaseHealth(usage(), 1, ["android"], "0.1.18")!.lines.every((l) => l.tone === null)).toBe(true)
    expect(releaseHealth(usage(), 1, ["android"], "9.9")).toBeNull()
    expect(releaseHealth(undefined, 1, ["android"], "0.1.17")).toBeNull()
  })

  it("measures exceptions against everyone on the version, not against themselves", () => {
    const row = (version: string, users: number, events: Record<string, [number, number]>) => ({ appId: 1, platform: "ios", version, firstSeen: 1, lastSeen: 2, users, weekUsers: users, events })
    const a = { versions: [row("", 500, {}), row("1.1", 200, { $exception: [40, 30] }), row("1.2", 300, { $exception: [50, 35] })], days: [] } as unknown as Analytics
    const line = releaseHealth(a, 1, ["ios"], "1.2")!.lines.find((l) => l.event === "$exception")!
    expect(line).toMatchObject({ attempts: false, tries: null, now: { failed: 35, of: 300 }, before: { failed: 30, of: 200 } })
    expect(percent(line.now.rate)).toBe("12%")
  })

  it("flags a day when a failure hit many more people than usual", () => {
    const found = signals(usage(), new Set([1]), "all")
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ day: utcDay(3), event: "paywall_offering_failed", label: "Paywall offering failures", people: 15, usual: 1, events: 34, continued: false })
    expect(found[0].top).toEqual([{ platform: "android", version: "0.1.15", people: 12 }, { platform: "android", version: "0.1.17", people: 3 }])
    expect(found[0].version).toMatchObject({ version: "0.1.15", failed: 20, of: 126 })
    expect(found[0].newer).toMatchObject({ version: "0.1.18", failed: 3, of: 31 })
    // Other platforms and apps see nothing.
    expect(signals(usage(), new Set([1]), "ios")).toEqual([])
    expect(signals(usage(), new Set([2]), "all")).toEqual([])
    expect(signalLink(483956, found[0])).toMatch(/^https:\/\/us\.posthog\.com\/project\/483956\/sql\?open_query=SELECT/)
    expect(decodeURIComponent(signalLink(483956, found[0]))).toContain("WHERE event = 'paywall_offering_failed'")
    expect(decodeURIComponent(healthLink(483956, releaseHealth(usage(), 1, ["android"], "0.1.17")!))).toContain("properties.$os IN ('Android')")
  })

  it("needs a week of history, at least five people and a higher share of active people", () => {
    const base = usage()
    const only = (days: UsageRow[]) => signals({ ...base, days }, new Set([1]), "all")
    const active = (n: number, people = 120) => Array.from({ length: n }, (_, i) => [1, utcDay(i), "android", "", "$active", 1, people] as UsageRow)
    const spike = (people: number, ago = 0) => [1, utcDay(ago), "android", "0.1.17", "export_failed", people, people] as UsageRow
    expect(only([...active(5), spike(9)])).toEqual([])
    expect(only([...active(15), spike(4)])).toEqual([])
    expect(only([...active(15), spike(9)])).toHaveLength(1)
    // Usually 4 of 120 people; three times as many failing on a day with twenty times the people is not unusual.
    const usual = Array.from({ length: 14 }, (_, i) => spike(4, i + 1)), busy = [...active(15).slice(1), [1, utcDay(0), "android", "", "$active", 1, 2400] as UsageRow]
    expect(only([...busy, ...usual, spike(12)])).toEqual([])
    expect(only([...active(15), ...usual, spike(12)])).toHaveLength(1)
    // Two unusual days in a row: the second says it is still high.
    expect(only([...active(16), spike(9, 1), spike(30)]).map((s) => s.continued)).toEqual([true, false])
  })

  it("adds Sentry's crash-free users and new issues to a release, next to the version before it", () => {
    expect([percentFine(0.9274), percentFine(0.99996), percentFine(1)]).toEqual(["92.7%", "100%", "100%"])
    const crash = releaseHealth(usage(), 1, ["android"], "0.1.18")!.crash!
    expect(crash).toMatchObject({ users: 30, rate: 0.95, before: { version: "0.1.17", rate: 0.9274, users: 124 }, tone: null, newIssues: 1 })
    expect(crash.url).toMatch(/^https:\/\/nineva-studios\.sentry\.io\/issues\//)
    // Too few people for a rate still lists the new issues; Sentry alone is enough for a card.
    expect(releaseHealth(usage(), 1, ["android"], "0.1.19")).toMatchObject({ posthog: false, share: null, early: false, crash: { users: 4, rate: null, before: null } })
    expect(releaseHealth({ ...usage(), versions: [] }, 1, ["android"], "0.1.17")).toMatchObject({ posthog: false, crash: { rate: 0.9274, before: { version: "0.1.15" } } })
    expect(releaseHealth(usage(), 1, ["ios"], "0.1.18")).toBeNull()
  })

  it("lists errors and crashes that hit at least five people as new issues in the log", () => {
    expect(notableIssues(usage(), new Set([1]), "all").map((i) => i.id)).toEqual(["7812421531", "7812421532"])
    expect(notableIssues(usage(), new Set([1]), "ios")).toEqual([])
    // One fixture instance: its times come from Date.now(), which can tick between calls.
    const u = usage(), items = timeline(data(), new Set([1]), "all", "releases", u).filter((x) => x.kind === "issue")
    expect(items.map((x) => x.at)).toEqual([u.issues![0].firstSeen, u.issues![1].firstSeen])
    expect(timeline(data(), new Set([1]), "all", "purchases", usage()).some((x) => x.kind === "issue")).toBe(false)
    expect(staleImports({ sentry: Date.now() - 4 * 3600000 }).map((s) => s.label)).toEqual(["Sentry issues"])
  })

  it("puts unusual days at the top of their day in the log, and warns when analytics stop", () => {
    const items = timeline(data(), new Set([1]), "all", "all", usage())
    const day = byDay(items).find((d) => d.day === utcDay(3))!
    expect(entries(day.items)[0].kind).toBe("signal")
    expect(timeline(data(), new Set([1]), "all", "changes", usage()).some((x) => x.kind === "signal")).toBe(false)
    expect(timeline(data(), new Set([1]), "all", "releases", usage()).some((x) => x.kind === "signal")).toBe(true)
    expect(staleImports({ analytics: Date.now() - 4 * 3600000 }).map((s) => s.label)).toEqual(["PostHog analytics"])
  })
})
