import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { admin, customers, member, routes, utcDay } from "./fixtures"
import { mockApi, renderApp } from "./harness"

const url = "#apps?app=captions-bro&tab=usage"

describe("Paid usage", () => {
  it("shows daily counts for current paid customers and keeps the view after a portrait", async () => {
    const user = userEvent.setup()
    mockApi(routes(admin))
    await renderApp("#apps?app=captions-bro&tab=customers")
    await user.click(await screen.findByRole("tab", { name: "Paid usage" }))
    const table = await screen.findByRole("table", { name: "Daily events in UTC" })
    expect(table.querySelectorAll("tbody tr")).toHaveLength(2)
    expect(table.querySelectorAll("thead th[scope=col]")).toHaveLength(15)
    const cells = table.querySelectorAll("tbody tr:first-child td")
    expect(cells[0]).toHaveAccessibleName(`${utcDay(0)} · 30 events · 2 sessions`)
    expect(cells[0]).toHaveTextContent("30")
    expect(cells[1]).toHaveTextContent("·")
    expect(cells[3]).toHaveTextContent("50")
    expect(table).toHaveTextContent("2 days · Subscriber")
    expect(table).toHaveTextContent("#111111Import pending")
    await user.click(screen.getByRole("radio", { name: "Sessions" }))
    await user.click(screen.getByRole("radio", { name: "90d" }))
    expect(table.querySelectorAll("tbody tr:first-child td")).toHaveLength(90)
    expect(table.querySelector("tbody td")).toHaveTextContent("2")
    expect(table).toHaveTextContent("3 days · Subscriber")
    await user.type(screen.getByRole("textbox", { name: /Find a customer/ }), "e2348a")
    const view = location.hash
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1)
    await user.click(within(table).getByRole("link", { name: /#e2348a/ }))
    await user.click(await within(screen.getByRole("tabpanel", { name: "Paid usage" })).findByRole("link", { name: "Paid usage" }))
    expect(await screen.findByRole("table", { name: "Daily sessions in UTC" })).toHaveTextContent("3 days · Subscriber")
    expect(location.hash).toBe(view)
  })

  it("separates dates after the last import from zero events and excludes expired subscribers", async () => {
    const data = customers(), [s, , buyer] = data.customers
    const old = { ...s, posthogChecked: Date.now() - 86400000, posthog: { ...s.posthog, daily: [[utcDay(2), 8, 0]] } }
    mockApi((path) => path.startsWith("/api/customers?") ? { ...data, customers: [old, { ...buyer, posthogChecked: Date.now() }, { ...s, id: "past", status: "expired" }] } : routes()(path))
    await renderApp(url + "&days=7")
    const table = await screen.findByRole("table", { name: "Daily events in UTC" })
    const cells = table.querySelectorAll("tbody tr:first-child td")
    expect(cells).toHaveLength(7)
    expect(cells[0]).toHaveTextContent("—")
    expect(cells[1]).toHaveTextContent("·")
    expect(cells[2]).toHaveTextContent("8")
    expect(table).toHaveTextContent("No matched events")
    expect(table).not.toHaveTextContent("past")
    expect(table.querySelectorAll("thead td")[2]).toHaveTextContent("1 / 1")
  })

  it("counts every page and returns to the first page after a search", async () => {
    const user = userEvent.setup(), data = customers()
    const many = Array.from({ length: 51 }, (_, i) => ({ ...data.customers[0], id: `paid-${i}` }))
    mockApi((path) => path.startsWith("/api/customers?") ? { ...data, customers: many } : routes()(path))
    await renderApp(url + "&days=7")
    const table = await screen.findByRole("table", { name: "Daily events in UTC" })
    expect(table.querySelector("thead td")).toHaveTextContent("51 / 51")
    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1)
    expect(table).toHaveTextContent("paid-50")
    await user.type(screen.getByRole("textbox", { name: /Find a customer/ }), "nobody")
    expect(await screen.findByText("No paid customers match this search")).toBeVisible()
    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.getByText("Page 1 of 2")).toBeVisible())
  })

  it("does not request customer data for an app log member", async () => {
    const calls = mockApi(routes(member))
    await renderApp(url)
    expect(await screen.findByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true")
    expect(screen.queryByText("Paid usage")).toBeNull()
    expect(calls.some(({ path }) => path.startsWith("/api/customer"))).toBe(false)
  })
})
