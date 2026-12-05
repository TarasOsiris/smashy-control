import { describe, expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import type { App } from "@/lib/applog"
import type { CustomerSummary, UpcomingSubscription } from "@/lib/portfolio"
import { UpcomingSubscriptions, upcomingGroups, expectedRevenue } from "@/pages/apps/upcoming"

import { mockApi, renderApp } from "./harness"
import { member, owner, routes } from "./fixtures"

const app = { id: 1, name: "Example", slug: "example" } as App
const now = new Date(2026, 10, 23, 12).getTime()
const at = (day: number, hour = 12) => new Date(2026, 10, day, hour).getTime()
const event = (customer: string, at: number, extra: Partial<UpcomingSubscription> = {}): UpcomingSubscription => ({ customer, at, kind: "charge", trial: false, product: "Monthly", store: "app_store", ...extra })
const summary = (upcoming: UpcomingSubscription[], appId = 1) => ({ appId, upcoming }) as CustomerSummary

describe("upcoming subscriptions", () => {
  it("loads upcoming customers on the dashboard for admins", async () => {
    mockApi((path) => path === "/api/customers/summary" ? { apps: [summary([event("upcoming-customer", Date.now() + 3600000)])] } : routes(owner)(path))
    await renderApp("#apps")
    const link = await screen.findByRole("link", { name: "upcoming-customer" }, { timeout: 4000 })
    expect(link).toHaveAttribute("href", "#apps?app=captions-bro&tab=customers&customer=upcoming-customer")
  })

  it("keeps upcoming customer details out of member dashboards", async () => {
    const calls = mockApi((path) => routes(member)(path))
    await renderApp("#apps")
    await screen.findByRole("heading", { name: "Apps" })
    expect(screen.queryByText("Upcoming charges and expirations")).toBeNull()
    expect(calls.some((c) => c.path === "/api/customers/summary")).toBe(false)
  })

  it("keeps the remainder of today and all seven following calendar days in time order", () => {
    const groups = upcomingGroups([summary([
      event("last-day", at(30, 23)), event("tomorrow", at(24)), event("today", at(23, 18)),
      event("past", at(23, 10)), event("now", now), event("outside", at(31, 0)),
    ]), summary([event("other-app", at(24))], 2)], [app], "all", now)
    expect(groups.map((g) => g.rows.map((e) => e.customer))).toEqual([["today"], ["tomorrow", "last-day"]])
    expect(upcomingGroups([summary([event("android", at(24), { store: "play_store" }), event("ios", at(24))])], [app], "android", now)[1].rows.map((e) => e.customer)).toEqual(["android"])
  })

  it("shows charge and expiration types with customer links", () => {
    render(<UpcomingSubscriptions apps={[app]} summaries={[summary([
      event("subscriber", Date.now() + 3600000),
      event("trial", Date.now() + 3600000, { trial: true }),
      event("grant", Date.now() + 3600000, { kind: "expiration" }),
    ])]} />)
    expect(screen.getByText("Renewal charge", { exact: false })).toBeInTheDocument()
    expect(screen.getByText("Trial → first charge", { exact: false })).toBeInTheDocument()
    expect(screen.getByText("Access expires", { exact: false })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "subscriber" })).toHaveAttribute("href", "#apps?app=example&tab=customers&customer=subscriber")
    expect(within(screen.getByRole("region", { name: "Next 7 days" })).getByRole("heading")).toHaveTextContent("Next 7 days")
  })

  it("totals priced charges in cents, excluding expirations and reporting missing prices", () => {
    expect(expectedRevenue([
      event("a", at(24), { amountUsd: 0.1 }), event("b", at(24), { amountUsd: 0.2 }),
      event("expiry", at(24), { kind: "expiration", amountUsd: 99 }), event("unknown", at(24)),
    ])).toEqual({ usd: 0.3, priced: 2, unknown: 1 })
    expect(expectedRevenue([event("invalid", at(24), { amountUsd: NaN })]).unknown).toBe(1)
  })

  it("shows USD charge estimates, revenue subtotals and accessible country flags", () => {
    render(<UpcomingSubscriptions apps={[app]} summaries={[summary([
      event("priced", Date.now() + 3600000, { amountUsd: 9.99, country: "UA", priceSource: "last_charge" }),
      event("unpriced", Date.now() + 3600000),
      event("expiring", Date.now() + 3600000, { kind: "expiration", country: "DE" }),
    ])]} />)
    const priced = screen.getByRole("link", { name: "priced" })
    expect(within(priced).getByText("≈ $9.99")).toBeInTheDocument()
    expect(within(priced).getByRole("img", { name: "Ukraine" })).toHaveTextContent("🇺🇦")
    expect(screen.getByRole("img", { name: "Germany" })).toHaveTextContent("🇩🇪")
    expect(screen.getByRole("link", { name: "unpriced" })).toHaveTextContent("Price unavailable")
    expect(screen.getByRole("link", { name: "expiring" })).not.toHaveTextContent("Price unavailable")
    expect(screen.getByText("Expected revenue · today + next 7 days · USD")).toBeInTheDocument()
    expect(screen.getAllByText("1 charge has no price yet · excluded from total")).toHaveLength(2)
  })

  it("reports unavailable data instead of an empty forecast", () => {
    render(<UpcomingSubscriptions apps={[app]} error={new Error("Offline")} />)
    expect(screen.getByRole("alert")).toHaveTextContent("Offline")
    expect(screen.queryByText("No charges or expirations expected.")).toBeNull()
  })
})
