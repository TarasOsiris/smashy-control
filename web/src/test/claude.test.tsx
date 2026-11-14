import { describe, expect, it, vi } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { navigation } from "@/pages/authorize"
import { json, mockApi, renderApp } from "./harness"
import { member, owner, routes } from "./fixtures"

const CALLBACK = "https://claude.ai/api/mcp/auth_callback"
const pending = {
  client: "Claude", redirect: CALLBACK, host: "claude.ai", loopback: false, expires: Date.now() + 600000,
  scopes: [
    { id: "apps", description: "App log: changes, releases, revenue, customer events, usage, release health and crashes" },
    { id: "customers", description: "Customer portraits: RevenueCat, PostHog and Sentry details of each customer" },
    { id: "infra", description: "Coolify projects and logs, operations, monitoring and the table tennis bot" },
    { id: "actions", description: "Act for you: start, stop, restart and redeploy projects, reply to bot feedback and decide profile claims" },
  ],
}

describe("connecting Claude", () => {
  it("asks the signed-in owner first and sends only what they chose", async () => {
    const leave = vi.spyOn(navigation, "leave").mockImplementation(() => {})
    const calls = mockApi((path) => {
      if (path === "/api/session") return owner
      if (path.startsWith("/api/oauth/request")) return pending
      if (path === "/api/oauth/approve") return { redirect: `${CALLBACK}?code=abc&state=s` }
    })
    await renderApp("#authorize=request-id")
    // The request ID leaves the address bar at once, like setup and invite links.
    expect(location.hash).toBe("")
    expect(await screen.findByText(/read Smashy Control as taras/)).toBeInTheDocument()
    expect(screen.getByText("Connect Claude")).toBeInTheDocument()
    expect(screen.getByText("claude.ai")).toBeInTheDocument()
    expect(screen.queryByText(/program on this computer/)).toBeNull()
    const user = userEvent.setup()
    // Actions are offered but never pre-selected.
    expect(screen.getByRole("checkbox", { name: "Actions" })).not.toBeChecked()
    expect(screen.getByRole("checkbox", { name: "App log" })).toBeChecked()
    await user.click(screen.getByRole("checkbox", { name: "Customers" }))
    await user.click(screen.getByRole("button", { name: "Allow" }))
    await waitFor(() => expect(leave).toHaveBeenCalledWith(`${CALLBACK}?code=abc&state=s`))
    const approve = calls.find((c) => c.path === "/api/oauth/approve")!
    expect(approve.body).toEqual({ id: "request-id", scopes: ["apps", "infra"] })
    expect(approve.headers["X-CSRF-Token"]).toBe("csrf")
    expect(calls.find((c) => c.path.startsWith("/api/oauth/request"))!.path).toBe("/api/oauth/request?id=request-id")
  })

  it("keeps the request through signing in, and warns when access goes to this computer", async () => {
    const leave = vi.spyOn(navigation, "leave").mockImplementation(() => {})
    let signedIn = false
    const calls = mockApi((path) => {
      if (path === "/api/session") return signedIn ? member : { authenticated: false, setupRequired: false, owner: null, csrf: null }
      if (path === "/api/login") { signedIn = true; return { ok: true } }
      if (path.startsWith("/api/oauth/request")) return { ...pending, client: "Claude Code", host: "localhost", loopback: true, redirect: "http://localhost:4000/callback", scopes: [pending.scopes[0]] }
      if (path === "/api/oauth/deny") return { redirect: "http://localhost:4000/callback?error=access_denied" }
    })
    await renderApp("#authorize=request-id")
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText("Username"), "partner@example.com")
    await user.type(screen.getByLabelText("Password"), "partner long password")
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText("Connect Claude Code")).toBeInTheDocument()
    expect(screen.getByText(/program on this computer \(localhost\)/)).toBeInTheDocument()
    // Members can only share the app log.
    expect(screen.getAllByRole("checkbox")).toHaveLength(1)
    await user.click(screen.getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(leave).toHaveBeenCalledWith("http://localhost:4000/callback?error=access_denied"))
    expect(calls.find((c) => c.path === "/api/oauth/deny")!.body).toEqual({ id: "request-id" })
  })

  it("explains an expired request and opens the panel instead", async () => {
    mockApi((path) => {
      if (path.startsWith("/api/oauth/request")) return json({ error: "This connection request has expired or was already answered." }, 404)
      return routes()(path)
    })
    await renderApp("#authorize=old-request")
    expect(await screen.findByText("Connection request expired")).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole("button", { name: "Open Smashy Control" }))
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeInTheDocument()
  })

  it("shows the connector URL in Settings and ends a connection after asking", async () => {
    const calls = mockApi((path) => {
      if (path === "/api/oauth/grants") return { mcp: "https://admin.test/mcp", connections: [
        { id: 7, client: "Claude", scopes: ["apps", "customers"], created: Date.now() - 86400000, used: Date.now() - 120000, member: null, expires: Date.now() + 1e9 },
        { id: 8, client: "Claude Code", scopes: ["apps"], created: Date.now() - 3600000, used: Date.now(), member: "partner@example.com", expires: Date.now() + 1e9 },
      ] }
      return routes()(path)
    })
    await renderApp("#settings")
    expect(await screen.findByDisplayValue("https://admin.test/mcp")).toBeInTheDocument()
    expect(screen.getByText("claude mcp add --transport http smashy-control https://admin.test/mcp")).toBeInTheDocument()
    const rows = document.querySelectorAll(".claude-connection")
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toMatch(/Claude.*last used 2m ago.*App log.*Customers/)
    expect(rows[1].textContent).toMatch(/Claude Code · partner@example\.com/)
    const user = userEvent.setup()
    await user.click(within(rows[0] as HTMLElement).getByRole("button", { name: "End" }))
    await user.click(await screen.findByRole("button", { name: "End connection" }))
    await waitFor(() => expect(calls.some((c) => c.path === "/api/oauth/grants/7/revoke" && c.method === "POST")).toBe(true))
  })
})
