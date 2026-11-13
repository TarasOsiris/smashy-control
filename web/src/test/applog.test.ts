import { describe, expect, it } from "vitest"
import { arrange, byDay, isProduction, staleImports, statusLabel, statusTone, timeline, type AppsData } from "@/lib/applog"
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
  })
  it("filters the timeline by platform and view, skipping undated baseline releases", () => {
    const all = timeline(data(), new Set([1, 2]), "all", "all")
    expect(all.filter((x) => x.kind === "release").map((x) => x.item.id)).toEqual([21, 22])
    expect(all.some((x) => x.kind === "purchases")).toBe(true)
    const android = timeline(data(), new Set([1, 2]), "android", "all")
    expect(android.map((x) => x.kind)).toEqual(["change", "release"])
    expect(timeline(data(), new Set([1]), "ios", "purchases")).toEqual([])
    expect(timeline(data(), new Set([1]), "all", "releases").every((x) => x.kind === "release")).toBe(true)
  })
  it("merges the same release state and arranges a day's rows", () => {
    const d = data()
    d.events.push({ ...d.events[0], id: 30, platform: "mac" })
    const today = byDay(timeline(d, new Set([1]), "all", "all"))[0]
    const merged = today.items.filter((x) => x.kind === "release")
    expect(merged).toHaveLength(1)
    expect(merged[0].kind === "release" && merged[0].item.platforms).toEqual(["ios", "mac"])
    const old = byDay(timeline(d, new Set([1]), "all", "all")).find((g) => g.day === "2026-01-05")!
    const rows = arrange(old.items)
    expect(rows.product.map((x) => x.kind === "change" && x.item.title)).toEqual(["Old marked change"])
    expect(rows.minor).toEqual([["aso", expect.any(Array)]])
    expect(rows.minor[0][1]).toHaveLength(2)
  })
  it("shows Play releases dated by their version-bump commit", () => {
    const d = data(); d.events[2] = { ...d.events[2], dated: 2, baseline: 0 }
    const releases = timeline(d, new Set([1]), "android", "releases")
    expect(releases.map((x) => x.kind === "release" && x.item.track)).toEqual(["production", "internal"])
  })
  it("reports imports that stopped arriving", () => {
    expect(staleImports(apps().imports).map((s) => s.label)).toEqual(["store releases"])
  })
})
