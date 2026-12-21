import { describe, expect, it } from "vitest"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { audienceView, axisMax, cohortLast, labelText, labelWidth, outcomeDays, perActiveUser, placeLabels, rateView, releaseMarks, releasesWithData, successRows, timeView, type AudienceDay } from "@/lib/audience"
import type { UsageRow } from "@/lib/health"
import { dayLabel } from "@/lib/format"
import { admin, audience, member, releases, routes, utcDay } from "./fixtures"
import { mockApi, renderApp } from "./harness"

const url = "#apps?app=captions-bro&tab=analytics"
const card = (name: string) => within(screen.getByRole("region", { name }))
const legend = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent)
const figure = (name: string) => screen.getByRole("region", { name }).querySelector(".audience-average")

describe("Analytics", () => {
  it("shows daily active users and customers by platform and by source", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp("#apps?app=captions-bro")
    await user.click(await screen.findByRole("tab", { name: "Analytics" }))
    await screen.findByRole("region", { name: "Daily active users" })
    expect(legend("Daily active users")).toEqual(["iOS 3570%", "Android 1530%"])
    expect(document.querySelectorAll(".audience-average")[0]).toHaveTextContent("50")
    expect(document.querySelectorAll(".audience-average")[1]).toHaveTextContent("3.0")
    await user.click(screen.getByRole("radio", { name: "Source" }))
    expect(legend("Daily active users")).toEqual(["Ads 1020%", "Organic 2040%", "Unknown 2040%"])
    expect(legend("Daily active customers")).toEqual(["Ads 1.033%", "Organic 2.067%"])
    expect(document.querySelector(".audience-note")).not.toHaveTextContent("does not report organic")
    await user.click(screen.getByRole("button", { name: "Show iOS only" }))
    expect(legend("Daily active users")).toEqual(["Ads 1029%", "Organic 2057%", "Unknown 5.014%"])
    expect(location.hash).toContain("by=source"); expect(location.hash).toContain("platform=ios")
    await user.click(screen.getByRole("radio", { name: "Android" }))
    expect(legend("Daily active users")).toEqual(["Unknown 15100%"])
    await user.click(screen.getByRole("radio", { name: "Total" }))
    expect(card("Daily active users").queryByRole("list")).toBeNull()
    await user.click(screen.getByRole("radio", { name: "90d" }))
    expect(card("Daily active users").getAllByRole("row", { hidden: true })).toHaveLength(91)
  })

  it("counts the captions generated a day, by platform or as a total", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp(url)
    await screen.findByRole("region", { name: "Captions generated" })
    // The import covered 19 full days, and the captions came on the last 9 of them.
    expect(legend("Captions generated")).toEqual(["iOS 1475%", "Android 4.725%"])
    expect(figure("Captions generated")).toHaveTextContent("19")
    await user.click(screen.getByRole("radio", { name: "Source" }))
    expect(card("Captions generated").queryByRole("list")).toBeNull()
    expect(card("Captions generated").getByText(/Not split by source/)).toBeInTheDocument()
    await user.click(screen.getByRole("radio", { name: "Android" }))
    expect(figure("Captions generated")).toHaveTextContent("4.7")
  })

  it("shows new users, how many of them export and come back, and how results go", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp(url)
    await screen.findByRole("region", { name: "Caption time" })
    // 10 installs a day: 4 on iOS and 6 on Android. 3 of them export a video in 24 hours, and 3 come back the next day.
    expect(figure("New users")).toHaveTextContent("10"); expect(legend("New users")).toEqual(["iOS 4.040%", "Android 6.060%"])
    expect(figure("Activation")).toHaveTextContent("30%"); expect(legend("Activation")).toEqual(["iOS 50%of 112", "Android 17%of 168"])
    expect(figure("Retention")).toHaveTextContent("30%")
    await user.click(card("Retention").getByRole("radio", { name: "Day 7" }))
    expect(figure("Retention")).toHaveTextContent("10%"); expect(location.hash).toContain("return=d7")
    // Day 30 is not known for any install of the last 30 days.
    await user.click(card("Retention").getByRole("radio", { name: "Day 30" }))
    expect(card("Retention").getByText(/Select 90d to see it/)).toBeInTheDocument()
    await user.click(screen.getByRole("radio", { name: "90d" }))
    expect(figure("Retention")).toHaveTextContent("0%")
    // Android reports no caption errors, so only iOS counts: 30 of 35 runs a day. 30 of 33 iOS exports work.
    expect(figure("Caption success")).toHaveTextContent("86%"); expect(legend("Caption success")).toEqual(["iOS 86%of 315"])
    expect(figure("Export success")).toHaveTextContent("91%")
    expect(screen.getByRole("region", { name: "Videos exported" }).querySelector(".per-user")).toHaveTextContent("0.4 per active user")
    expect(figure("Caption time")).toHaveTextContent("2.5 s")
    await user.click(card("Caption time").getByRole("radio", { name: "90th percentile" }))
    expect(figure("Caption time")).toHaveTextContent("30 s")
    // The readout of a share gives the counts behind it.
    const success = screen.getByRole("group", { name: /^Export success, last 90 days/ }); success.focus()
    await user.keyboard("{ArrowLeft}")
    expect(success.querySelector(".chart-readout")).toHaveTextContent("91% 30 of 33 exports")
    // Android sends no caption errors and no caption times, so it has neither card. One platform's bars have its color.
    await user.click(screen.getByRole("radio", { name: "Android" }))
    expect(screen.queryByRole("region", { name: "Caption time" })).toBeNull(); expect(screen.queryByRole("region", { name: "Caption success" })).toBeNull()
    expect(card("Activation").getAllByRole("group")[0].querySelector(".bg-viz-2")).not.toBeNull()
  })

  it("marks the days a version went live, with the platform filter", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp(url)
    const chart = await screen.findByRole("group", { name: /^Daily active users, last 30 days/ })
    await screen.findByRole("region", { name: "Captions generated" })
    const lines = () => [...chart.querySelectorAll(".release-line")].map((l) => l.closest("[data-day]")!.getAttribute("data-day"))
    // The Mac release (day 4) gets no line: no chart has Mac data.
    await waitFor(() => expect(lines()).toEqual([utcDay(2)]))
    // The test data has no Android customers, caption errors or timings, so those charts get no line for the Android release.
    expect([...document.querySelectorAll(".audience-card")].filter((c) => c.querySelector(".release-labels")).map((c) => c.getAttribute("aria-label")))
      .toEqual(["Daily active users", "New users", "Activation", "Retention", "Captions generated", "Videos exported"])
    expect(screen.getByRole("region", { name: "Daily active customers" }).querySelector(".release-line")).toBeNull()
    chart.focus()
    await user.keyboard("{ArrowLeft}{ArrowLeft}")
    expect(chart.querySelector(".chart-readout")).toHaveTextContent("Released Android 0.1.18")
    expect(chart.querySelector("[aria-live]")).toHaveTextContent(/Released Android 0\.1\.18$/)
    // A label opens its version on the Versions tab.
    const label = within(chart).getByRole("link", { name: "Open Android 0.1.18 on the Versions tab" })
    expect(label).toHaveTextContent(/^0\.1\.18$/)
    expect(label).toHaveAttribute("href", "#apps?app=captions-bro&tab=versions&platform=android&version=0.1.18")
    await user.click(screen.getByRole("radio", { name: "iOS" }))
    expect(lines()).toEqual([])
  })

  it("dates each version's first release and ignores undated ones", () => {
    const events = releases().events.map((e) => ({ ...e, notes: e.notes ?? "" }))
    expect(releaseMarks(events, 1)).toEqual([{ day: utcDay(4), platform: "mac", version: "1.13", named: true }, { day: utcDay(2), platform: "android", version: "0.1.18", named: true }])
    const again = { ...events[1], id: 99, at: Date.now() }, undated = { ...events[4], id: 98, platform: "ios", store: "app_store", status: "READY_FOR_SALE", version: "1.10", dated: 0 }
    expect(releaseMarks([...events, again, undated], 1).map((m) => m.version)).toEqual(["1.13", "0.1.18"])
    expect(releaseMarks(events, 2)).toEqual([])
    // A version whose first live date is not known gets no mark, even when a later status change has a date.
    const found = { ...events[1], id: 94, version: "0.1.17", baseline: 1, dated: 0, status: "inProgress 20%", at: Date.now() - 9 * 86400000 }, later = { ...found, id: 93, baseline: 0, dated: 1, status: "completed", at: Date.now() - 3 * 86400000 }
    const guessed = { ...events[1], id: 92, version: "0.1.16", dated: 2, at: Date.now() - 20 * 86400000 }
    expect(releaseMarks([found, later, guessed], 1)).toEqual([])
    // A Google Play rollout counts from its start, and a release without a version name goes by its build.
    const rollout = { ...events[1], id: 97, version: "0.2.0", status: "inProgress", at: Date.now() - 6 * 86400000 }, done = { ...rollout, id: 96, status: "completed", at: Date.now() - 86400000 }
    const unnamed = { ...events[1], id: 95, version: "", build: "31", at: Date.now() }
    expect(releaseMarks([done, rollout, unnamed], 1)).toEqual([{ day: utcDay(6), platform: "android", version: "0.2.0", named: true }, { day: utcDay(0), platform: "android", version: "31", named: false }])
  })

  it("reads a day with the arrow keys", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp(url + "&by=source")
    const chart = await screen.findByRole("group", { name: /^Daily active users, last 30 days/ })
    chart.focus()
    await user.keyboard("{ArrowLeft}")
    expect(chart.querySelector("[aria-live]")).toHaveTextContent(/50 active users, Ads 10, Organic 20, Unknown 20/)
  })

  it("keeps a tapped day on screen after the finger lifts", async () => {
    mockApi(routes(admin))
    await renderApp(url)
    const chart = await screen.findByRole("group", { name: /^Daily active users, last 30 days/ })
    const bar = chart.querySelector(`[data-day="${utcDay(10)}"]`)!
    // A touch leaves the chart when the finger lifts, and the focus comes after it.
    fireEvent.pointerEnter(bar, { pointerType: "touch" }); fireEvent.pointerLeave(chart, { pointerType: "touch" }); chart.focus()
    expect(chart.querySelector(".chart-readout")).toHaveTextContent(dayLabel(utcDay(10)))
    fireEvent.pointerLeave(chart, { pointerType: "mouse" })
    expect(chart.querySelector(".chart-readout")).toBeNull()
  })

  it("names days from the given current day, so UTC figures do not follow the local date", () => {
    expect(dayLabel("2026-12-16", "2026-12-16")).toMatch(/^Today · /)
    expect(dayLabel("2026-12-31", "2027-01-01")).toMatch(/^Yesterday · .*2026/)
    expect(dayLabel("2026-12-14", "2026-12-16")).not.toContain("·")
  })

  it("explains missing data and stays closed to app-log members", async () => {
    mockApi((path) => path.startsWith("/api/audience") ? { updated: 0, days: [] } : routes(admin)(path))
    const page = await renderApp(url)
    expect(await screen.findByText("No daily usage yet")).toBeInTheDocument()
    page.unmount()
    mockApi((path) => path.startsWith("/api/audience") ? { ...audience(), days: audience().days.map((d) => ({ ...d, customers: null })) } : routes(admin)(path))
    const second = await renderApp(url)
    expect(await screen.findByText(/need a RevenueCat project/)).toBeInTheDocument()
    second.unmount()
    const memberCalls = mockApi(routes(member))
    await renderApp(url)
    expect(await screen.findByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true")
    expect(screen.queryByRole("tab", { name: "Analytics" })).toBeNull()
    expect(memberCalls.some((c) => c.path.startsWith("/api/audience"))).toBe(false)
  })

  it("averages full days only and compares with the period before when it is known", () => {
    const row = (ago: number, users: number): AudienceDay => ({ day: utcDay(ago), platform: "ios", source: "organic", users, customers: 0 })
    const young = audienceView([row(2, 10), row(1, 20), row(0, 1)], "users", "total", "all", 30)
    expect(young).toMatchObject({ average: 15, previous: null })
    expect(young.days.at(-1)).toMatchObject({ day: utcDay(0), total: 1 })
    const steady = Array.from({ length: 90 }, (_, i) => row(i, i < 30 ? 20 : 10))
    expect(audienceView(steady, "users", "total", "all", 30)).toMatchObject({ average: 20, previous: 10 })
    expect(audienceView(steady, "users", "total", "all", 90).previous).toBeNull()
    // Days without RevenueCat data are unknown, not days without customers.
    const late = [row(3, 10), row(2, 10), row(1, 10)].map((r, i) => ({ ...r, customers: i ? 4 : null }))
    expect(audienceView(late, "customers", "total", "all", 30).average).toBe(4)
    // Days the import covered without the event count as 0, and an event on a platform without active people still counts.
    const usage: UsageRow[] = [...Array.from({ length: 30 }, (_, i): UsageRow => [1, utcDay(i), "ios", "", "$active", 50, 9]), [1, utcDay(1), "mac", "", "transcription_completed", 29, 2], [2, utcDay(1), "ios", "", "transcription_completed", 99, 9]]
    const sparse = audienceView(outcomeDays(usage, 1, "transcription_completed"), "users", "platform", "all", 30)
    expect(sparse).toMatchObject({ average: 1, previous: null }); expect(sparse.series.map((s) => s.key)).toEqual(["mac"])
    // Labels near an edge start or end at their line, and a label that would touch a newer one gets none.
    const wide = (...i: number[]) => i.map((n) => ({ i: n, width: 64 }))
    expect(placeLabels(wide(0, 26, 29), 30, 600)).toEqual([{ i: 29, share: 29.5 / 30, align: "end" }, { i: 0, share: 0.5 / 30, align: "start" }])
    expect(placeLabels(wide(20, 29), 30, 600).map((l) => l.i)).toEqual([29, 20])
    expect(placeLabels(wide(25, 29), 30, 0).map((l) => l.i)).toEqual([29])
    // Short labels take less room, so more of them fit.
    expect(placeLabels([{ i: 26, width: labelWidth("1.13") }, { i: 29, width: labelWidth("1.12") }], 30, 600).map((l) => l.i)).toEqual([29, 26])
    expect(labelWidth("2026.12.1-hotfix")).toBe(64)
    // A chart marks only the platforms that have data in it.
    const marks = [{ day: utcDay(3), platform: "ios", version: "1.11" }, { day: utcDay(3), platform: "mac", version: "1.13" }, { day: utcDay(2), platform: "android", version: "0.1.18" }].map((m) => ({ ...m, named: true }))
    const chartRows = [row(3, 10), { ...row(3, 0), platform: "android", customers: 2 }, { ...row(3, 0), platform: "mac", customers: null }, { ...row(40, 5), platform: "mac" }]
    expect(releasesWithData(marks, chartRows, (r) => r.users > 0, utcDay(29)).map((m) => m.version)).toEqual(["1.11"])
    expect(releasesWithData(marks, chartRows, (r) => (r.customers ?? 0) > 0, utcDay(29)).map((m) => m.platform)).toEqual(["android"])
    // Data from before the chart's first day does not count.
    expect(releasesWithData(marks, chartRows, (r) => r.users > 0, utcDay(89)).map((m) => m.platform)).toEqual(["ios", "mac"])
    expect(labelText([{ day: "", platform: "ios", version: "1.11", named: true }, { day: "", platform: "android", version: "0.1.17", named: true }])).toBe("1.11 +1")
    // A share leaves out the days after its last known day, and has no earlier period before the data starts.
    const rates = [0, 1, 2, 3].map((ago) => ({ day: utcDay(ago), platform: "ios", source: "ads" as const, num: ago, den: 10 }))
    expect(rateView(rates, "total", "all", 30, utcDay(2))).toMatchObject({ rate: 0.25, previous: null })
    expect(rateView(rates, "total", "all", 30, utcDay(2)).days.slice(-3).map((d) => d.known)).toEqual([true, false, false])
    expect(cohortLast("d7", Date.parse("2026-12-21T10:00:00Z"))).toBe("2026-12-13")
    // A platform that never reported the failure event has no success share.
    const tries: UsageRow[] = [[1, utcDay(1), "ios", "", "done", 9, 3], [1, utcDay(1), "ios", "1.0", "failed", 1, 1], [1, utcDay(2), "ios", "", "done", 5, 3], [1, utcDay(1), "android", "", "done", 4, 2]]
    expect(successRows(tries, 1, "done", "failed")).toEqual([{ day: utcDay(1), platform: "ios", source: "unknown", num: 9, den: 10 }, { day: utcDay(2), platform: "ios", source: "unknown", num: 5, den: 5 }])
    // All platforms show the quantile of all their runs together, with each platform's own quantile as a part.
    const times = [{ day: utcDay(1), platform: "ios", p50: 2, p90: 20, runs: 30 }, { day: utcDay(1), platform: "mac", p50: 6, p90: 40, runs: 10 }, { day: utcDay(1), platform: "all", p50: 2.2, p90: 35, runs: 40 }]
    expect(timeView(times, "p50", true, "all", 30).days.at(-2)).toEqual({ day: utcDay(1), value: 2.2, runs: 40, parts: [2, 6] })
    expect(timeView(times, "p90", false, "mac", 30)).toMatchObject({ average: 40, series: [] })
    expect(timeView(times, "p90", true, "android", 30)).toMatchObject({ average: null, series: [] })
    // Days imported before installs were counted have none: they are not known, not 0.
    const installs = [{ ...row(3, 5), installs: 4 }, { ...row(2, 5), installs: 0 }, { ...row(40, 5), installs: null }, row(41, 5)]
    expect(audienceView(installs, "installs", "total", "all", 30)).toMatchObject({ average: 4 / 3, previous: null })
    // Results per active user count only the days that have both results and people.
    expect(perActiveUser([row(2, 6), row(3, 4)], [row(3, 8), row(4, 10)], "all", 30)).toBe(0.5)
    expect(perActiveUser([row(2, 6)], [row(3, 8)], "all", 30)).toBeNull()
    expect([0, 4, 5, 12, 17, 35, 175, 210, 999].map(axisMax)).toEqual([4, 4, 6, 12, 20, 40, 200, 300, 1000])
  })
})
