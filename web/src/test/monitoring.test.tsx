import { describe, expect, it } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { mockApi, renderApp } from "./harness"
import { routes } from "./fixtures"

const monitoring = { metrics: [], incidents: [], health: [], errors: [], alerts: true, appAlerts: true, weeklyDigest: false }

describe("monitoring", () => {
  it("switches incident alerts, app alerts and the weekly digest separately", async () => {
    const calls = mockApi((path) => path === "/api/monitoring" ? monitoring : routes()(path))
    await renderApp("#monitoring")
    const user = userEvent.setup()
    const app = await screen.findByRole("switch", { name: "App alerts" })
    expect(app).toBeChecked()
    expect(screen.getByRole("switch", { name: "Incident alerts" })).toBeChecked()
    expect(screen.getByRole("switch", { name: "Weekly digest" })).not.toBeChecked()
    await user.click(app)
    await user.click(screen.getByRole("switch", { name: "Weekly digest" }))
    const saved = () => calls.filter((c) => c.path === "/api/monitoring/settings")
    await waitFor(() => expect(saved().map((c) => c.body)).toEqual([{ appAlerts: "off" }, { weeklyDigest: "on" }]))
    expect(saved().every((c) => c.method === "POST" && c.headers["X-CSRF-Token"] === "csrf")).toBe(true)
    // Each switch saves only itself, so infra incident alerts stay as they were.
    expect(saved().some((c) => "alerts" in (c.body as object))).toBe(false)
  })
})
