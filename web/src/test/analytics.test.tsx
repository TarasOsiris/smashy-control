import { describe, expect, it } from "vitest"
import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { audienceView, axisMax, outcomeDays, type AudienceDay } from "@/lib/audience"
import type { UsageRow } from "@/lib/health"
import { dayLabel } from "@/lib/format"
import { admin, audience, member, routes, utcDay } from "./fixtures"
import { mockApi, renderApp } from "./harness"

const url = "#apps?app=captions-bro&tab=analytics"
const card = (name: string) => within(screen.getByRole("region", { name }))
const legend = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent)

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
    expect(document.querySelectorAll(".audience-average")[2]).toHaveTextContent("19")
    await user.click(screen.getByRole("radio", { name: "Source" }))
    expect(card("Captions generated").queryByRole("list")).toBeNull()
    expect(card("Captions generated").getByText(/Not split by source/)).toBeInTheDocument()
    await user.click(screen.getByRole("radio", { name: "Android" }))
    expect(document.querySelectorAll(".audience-average")[2]).toHaveTextContent("4.7")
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
    expect([0, 4, 5, 12, 17, 35, 175, 210, 999].map(axisMax)).toEqual([4, 4, 6, 12, 20, 40, 200, 300, 1000])
  })
})
