import { describe, expect, it } from "vitest"
import { act, cleanup, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { RcDetail } from "@/lib/customers"
import { onlineManager } from "@tanstack/react-query"
import { json, mockApi, renderApp } from "./harness"
import { admin, apps, customerDetail, customers, member, owner, purchases, routes, SUBSCRIBER } from "./fixtures"

describe("sign-in", () => {
  it("asks for the second factor on its own step and signs in once a six-digit code is filled", async () => {
    let session = { authenticated: false, setupRequired: false, owner: null as string | null, csrf: null as string | null }
    const calls = mockApi((path, init) => {
      if (path === "/api/session") return session
      if (path === "/api/login") {
        const body = JSON.parse(String(init.body))
        if (body.code === "123456") { session = { authenticated: true, setupRequired: false, owner: "taras", csrf: "c" }; return { ok: true } }
        return json({ error: "Enter a fresh authenticator code or unused recovery code.", twoFactorRequired: true }, 401)
      }
      return routes(owner)(path)
    })
    await renderApp()
    const user = userEvent.setup()
    const username = await screen.findByLabelText("Username")
    expect(username).toHaveAttribute("autocomplete", "username")
    expect(username).toHaveAttribute("autocapitalize", "none")
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password")
    await user.type(username, "taras")
    await user.type(screen.getByLabelText("Password"), "a long password here")
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText("Two-step verification")).toBeInTheDocument()
    // No error for the expected second step, and the username stays in the form for 1Password.
    expect(screen.queryByRole("alert")).toBeNull()
    expect(document.querySelector('#code-form input[autocomplete="username"]')).toHaveValue("taras")
    const code = screen.getByLabelText("Authenticator code")
    expect(code).toHaveAttribute("autocomplete", "one-time-code")
    expect(code).toHaveAttribute("inputmode", "numeric")
    expect(code).toHaveFocus()
    await user.type(code, "123456")
    await waitFor(() => expect(calls.filter((c) => c.path === "/api/login").map((c) => (c.body as { code: string }).code)).toEqual(["", "123456"]))
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeInTheDocument()
    expect(calls.find((c) => c.path === "/api/login")?.headers["X-Admin-Request"]).toBe("1")
  })

  it.each(["Sign out", "a session that ended elsewhere"])("shows the sign-in page after %s", async (how) => {
    let session: unknown = owner
    const signedOut = { authenticated: false, setupRequired: false, owner: null, csrf: null }
    mockApi((path) => {
      if (path === "/api/logout") { session = signedOut; return { ok: true } }
      if (path !== "/api/session" && session === signedOut) return json({ error: "Please sign in." }, 401)
      return routes(session)(path)
    })
    await renderApp()
    const user = userEvent.setup()
    await screen.findByRole("heading", { name: "Apps" })
    if (how === "Sign out") await user.click(screen.getByRole("button", { name: "Sign out" }))
    else { session = signedOut; act(() => { location.hash = "#projects" }) }
    expect(await screen.findByLabelText("Username")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Apps" })).toBeNull()
  })

  it("clears a rejected code, offers recovery codes and goes back with the username kept", async () => {
    const calls = mockApi((path) => {
      if (path === "/api/session") return { authenticated: false, setupRequired: false, owner: null, csrf: null }
      if (path === "/api/login") return json({ error: "Enter a fresh authenticator code or unused recovery code.", twoFactorRequired: true }, 401)
    })
    await renderApp()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText("Username"), "taras")
    await user.type(screen.getByLabelText("Password"), "a long password here")
    await user.keyboard("{Enter}")
    await user.type(await screen.findByLabelText("Authenticator code"), "000000")
    expect(await screen.findByRole("alert")).toHaveTextContent(/fresh authenticator/)
    expect(screen.getByLabelText("Authenticator code")).toHaveValue("")
    await user.click(screen.getByRole("button", { name: "Use a recovery code" }))
    const recovery = screen.getByLabelText("Recovery code")
    expect(recovery).toHaveAttribute("autocomplete", "off")
    await user.type(recovery, "abcd-efgh")
    await user.click(screen.getByRole("button", { name: /verify/i }))
    await waitFor(() => expect(calls.filter((c) => c.path === "/api/login").at(-1)?.body).toEqual({ username: "taras", password: "a long password here", code: "abcd-efgh" }))
    await user.click(screen.getByRole("button", { name: /back/i }))
    expect(await screen.findByLabelText("Username")).toHaveValue("taras")
    expect(screen.getByLabelText("Password")).toHaveFocus()
  })

  it("removes the single-use setup link from the address bar and offers owner setup", async () => {
    mockApi((path) => path === "/api/session" ? { authenticated: false, setupRequired: true, owner: null, csrf: null } : undefined)
    await renderApp("#setup=private-setup-token")
    expect(await screen.findByText("Create your owner account")).toBeInTheDocument()
    expect(location.hash).toBe("")
    expect(screen.getByLabelText("Password")).toHaveAttribute("minLength", "14")
  })

  it("lets an invited member choose a password saved under their email", async () => {
    const calls = mockApi((path) => {
      if (path === "/api/session") return { authenticated: false, setupRequired: false, owner: null, csrf: null }
      if (path === "/api/invite/check") return { email: "partner@example.com" }
    })
    await renderApp("#invite=private-invite-token")
    const user = userEvent.setup()
    expect(location.hash).toBe("")
    const email = await screen.findByLabelText("Email")
    await waitFor(() => expect(email).toHaveValue("partner@example.com"))
    expect(email).toHaveAttribute("autocomplete", "username")
    expect(email).toHaveAttribute("readonly")
    expect(calls.find((c) => c.path === "/api/invite/check")?.body).toEqual({ token: "private-invite-token" })
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password")
    await user.type(screen.getByLabelText("Password"), "partner long password")
    await user.type(screen.getByLabelText("Confirm password"), "partner long password")
    await user.click(screen.getByRole("button", { name: "Create account" }))
    await waitFor(() => expect(calls.find((c) => c.path === "/api/invite")?.body).toEqual({ token: "private-invite-token", password: "partner long password" }))
  })

  it("sends a member with a used invite link on to sign in", async () => {
    mockApi((path) => {
      if (path === "/api/session") return { authenticated: false, setupRequired: false, owner: null, csrf: null }
      if (path === "/api/invite/check") return json({ error: "This invite link is invalid, expired, or already used." }, 403)
    })
    await renderApp("#invite=old-token")
    expect(await screen.findByText("This invite no longer works")).toBeInTheDocument()
    expect(screen.queryByLabelText("Password")).toBeNull()
    await userEvent.setup().click(screen.getByRole("button", { name: /Go to sign in/ }))
    expect(await screen.findByLabelText("Username")).toBeInTheDocument()
    expect(sessionStorage.getItem("member-invite")).toBeNull()
  })

  it("keeps an invite closed until its email is known, with a retry when the lookup fails", async () => {
    let up = false
    mockApi((path) => {
      if (path === "/api/session") return { authenticated: false, setupRequired: false, owner: null, csrf: null }
      if (path === "/api/invite/check") return up ? { email: "partner@example.com" } : json({ error: "Unable to complete the request." }, 502)
    })
    await renderApp("#invite=private-invite-token")
    expect(await screen.findByText("Couldn't open your invite")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create account" })).toBeNull()
    up = true
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByDisplayValue("partner@example.com")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled()
  })
})

describe("apps", () => {
  it("guides a new Compose owner from an empty portfolio to the first import", async () => {
    const first = { ...apps().apps[0], id: 9, name: "First App", slug: "first-app", repos: ["example/first-app"] }
    let created = false
    const fallback = routes({ ...owner, manualImports: true })
    const calls = mockApi((path, init) => {
      if (path === "/api/apps" && init.method === "POST") { created = true; return first }
      if (path === "/api/apps") return { ...apps(), apps: created ? [first] : [] }
      if (path.startsWith("/api/changes")) return { changes: [] }
      if (path.startsWith("/api/releases")) return { releases: [], events: [] }
      return fallback(path)
    })
    await renderApp()
    expect(await screen.findByText("Add your first app")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Coolify" })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Add app" }))
    const form = await screen.findByRole("dialog", { name: "Add app" })
    await user.type(within(form).getByLabelText("Name"), "First App")
    await user.click(within(form).getByRole("checkbox", { name: "iPhone" }))
    await user.type(within(form).getByLabelText("GitHub repositories"), "https://github.com/example/first-app")
    await user.click(within(form).getByRole("button", { name: "Add app" }))
    expect(await screen.findByRole("heading", { name: "First App" })).toBeInTheDocument()
    expect(screen.getByText("python3 scripts/maintenance.py sync-apps")).toBeInTheDocument()
    expect(screen.queryByText(/host import may have stopped/)).not.toBeInTheDocument()
    expect(calls.find((call) => call.path === "/api/apps" && call.method === "POST")?.body).toMatchObject({ name: "First App", repos: ["example/first-app"], platforms: ["iPhone"] })
  })

  it("is the home page with icons, live versions, the escaped log and production releases", async () => {
    mockApi(routes())
    await renderApp()
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeInTheDocument()
    const card = (await screen.findAllByText("Captions Bro"))[0]
    expect(card).toBeInTheDocument()
    expect(document.querySelector('img[src="data:image/png;base64,iVBORw0KGgo="]')).not.toBeNull()
    expect(document.querySelector(".live-versions")?.textContent).toMatch(/iOS 1\.11.*Android 0\.1\.18/)
    expect(screen.getByText(/<img src=x onerror/)).toBeInTheDocument()
    expect(document.querySelector('img[src="x"]')).toBeNull()
    const heroes = [...document.querySelectorAll(".release-hero")].map((h) => h.textContent)
    expect(heroes).toHaveLength(2)
    expect(heroes[0]).toMatch(/0\.1\.18 \(27\) released/)
    expect(heroes[1]).toMatch(/1\.13 \(170\) released.*Direct download.*Faster export.*Show all 4 notes/)
    expect(document.querySelector(".day-summary")?.textContent).toMatch(/2 changes.*\$19\.99 so far.*1 new subscriber.*1 cancellation/)
    const link = document.querySelector(".customer-link") as HTMLAnchorElement
    expect(link.textContent).toMatch(/#e2348a/)
    // The owner opens the customer's portrait in the app's Customers tab.
    expect(link.getAttribute("href")).toBe("#apps?app=captions-bro&tab=customers&customer=%24RCAnonymousID%3A004264b7a623430aab5ad041d7e2348a")
    expect(document.querySelector(".release-row")?.textContent).toMatch(/1\.12.*Ready for review.*Waiting for review/)
    expect(screen.getByRole("alert")).toHaveTextContent(/No new store releases since 3h ago/)
    expect(screen.getAllByTitle("TarasOsiris with Claude Opus 5.5")[0]).toHaveTextContent("TarasOsiris")
    // The circle names the change type once; there is no second type chip on the row.
    expect(screen.getAllByTitle("Feature").length).toBeGreaterThan(0)
    expect(document.querySelector('[data-change="11"]')?.textContent).not.toMatch(/^Feature/)
  })

  it("shows how a released version is doing and flags unusual days from PostHog", async () => {
    const calls = mockApi(routes())
    await renderApp()
    await waitFor(() => expect(document.querySelector(".release-health")).not.toBeNull())
    const health = document.querySelector(".release-health")!
    expect(health.textContent).toMatch(/31 users on 0\.1\.18.*10% of Android users this week/)
    expect([...health.querySelectorAll(".health-line")].map((l) => l.textContent)).toEqual([
      "Entitlement resolve timeouts32% · 10 of 31 users0.1.17: 31%",
      "Paywall offering failures10% · 3 of 31 users0.1.17: 5%",
    ])
    expect((within(health as HTMLElement).getByTitle("Compare versions in PostHog") as HTMLAnchorElement).href).toMatch(/^https:\/\/us\.posthog\.com\/project\/483956\/sql\?open_query=/)
    // The Mac direct download has no PostHog figures, so its card shows none.
    expect(document.querySelectorAll(".release-health")).toHaveLength(1)
    const signal = document.querySelector(".signal-row")!
    expect(signal.textContent).toMatch(/Paywall offering failures spiked15 users · usually 1.*0\.1\.15 · 12.*0\.1\.17 · 3.*13% of active users \(usually 0\.4%\)/)
    expect(signal.textContent).toMatch(/Over 90 days it hit 16% of users on 0\.1\.15 and 10% on the newer 0\.1\.18\./)
    expect(signal.closest(".timeline")?.firstElementChild?.contains(signal)).toBe(true)
    expect(calls.filter((c) => c.path === "/api/analytics")).toHaveLength(1)
    // Sentry: crash-free users under the release, and new crashes and errors where they first appeared.
    expect(health.querySelector(".crash-line")?.textContent).toBe("Crash-free users95.0% · 30 users0.1.17: 92.7%1 new issue")
    const crash = document.querySelector('[data-issue="7812421531"]')!
    expect(crash.textContent).toMatch(/New crashSIGSEGV: Segfault.*Android.*first in 0\.1\.15.*17 users · 65 events so far.*CAPTIONS-BRO-ANDROID-D/)
    expect((within(crash as HTMLElement).getByTitle("Open this issue in Sentry") as HTMLAnchorElement).href).toBe("https://nineva-studios.sentry.io/issues/7812421531/")
    expect(document.querySelector('[data-issue="7812421532"]')?.textContent).toMatch(/New errorPlaybackStallException.*Resolved/)
    expect(document.querySelector('[data-issue="7812421533"]')).toBeNull()
    expect(document.querySelector('[data-issue="7812421534"]')).toBeNull()
  })

  it("filters by platform and view through the URL", async () => {
    mockApi(routes())
    await renderApp()
    const user = userEvent.setup()
    await screen.findByText("Android playhead fix")
    await user.click(within(screen.getByLabelText("Platform")).getByRole("radio", { name: "Android" }))
    expect(location.hash).toBe("#apps?platform=android")
    expect(screen.queryByText(/Karaoke highlighting/)).toBeNull()
    expect(document.querySelector(".day-summary")?.textContent).not.toMatch(/\$/)
    const guide = document.querySelector('[data-guide="14"]') as HTMLElement
    expect(guide.textContent).toMatch(/How to test.*Android › Editor › any project/)
    expect(document.querySelector(".test-guide")).toBeNull()
    await user.click(guide)
    expect(document.querySelector(".test-guide")?.textContent).toMatch(/Where.*Android › Editor › any project.*Steps.*Drag the playhead to the middle\..*Press Play\..*Expected.*The playhead moves/)
    await user.click(document.querySelector('[data-expand="14"]') as HTMLElement)
    expect(document.querySelector("#details-14")?.textContent).toBe("The playhead stuck after seeking.")
    // The commit's screenshots show as thumbnails and open full size, one after another.
    const thumbs = [...document.querySelectorAll<HTMLImageElement>('[data-change="14"] .screens img')]
    expect(thumbs.map((i) => [i.getAttribute("src"), i.alt])).toEqual([["/api/screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-t.jpg", "Playhead after seeking"], ["/api/screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-t.jpg", "Screenshot 2"]])
    await user.click(thumbs[0].parentElement!)
    const viewer = await screen.findByRole("dialog")
    expect(within(viewer).getByRole("heading")).toHaveTextContent("Playhead after seeking")
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", "/api/screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg")
    expect(viewer).toHaveTextContent("1 / 2")
    await user.click(within(viewer).getByRole("button", { name: "Next" }))
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", "/api/screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg")
    expect(within(viewer).getByRole("heading")).toHaveTextContent("Android playhead fix")
    await user.keyboard("{ArrowRight}")
    expect(viewer).toHaveTextContent("1 / 2")
    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.querySelector('[data-change="11"] .screens')).toBeNull()
    expect(document.querySelectorAll("[data-customer-event]")).toHaveLength(1)
    await user.click(within(screen.getByLabelText("Platform")).getByRole("radio", { name: "All platforms" }))
    await user.click(within(screen.getByLabelText("Show")).getByRole("radio", { name: "Purchases" }))
    expect(location.hash).toBe("#apps?show=purchases")
    expect(document.querySelectorAll("[data-change]")).toHaveLength(0)
    expect(document.querySelectorAll("[data-customer-event]")).toHaveLength(3)
    await user.click(within(document.querySelector('[data-customer-event="41"]') as HTMLElement).getByRole("button", { name: "Show customer history" }))
    const history = document.querySelector(".customer-history")!
    expect(history.textContent).toMatch(/Trial started.*New subscriber.*\$19\.99 paid in the last 180 days.*Open in RevenueCat/)
    await user.click(within(screen.getByLabelText("Show")).getByRole("radio", { name: "Changes" }))
    expect(document.querySelectorAll("[data-customer-event], .release-hero")).toHaveLength(0)
  })

  it("shows how much a customer used the app on their billing events", async () => {
    const standard = routes(), billing = purchases()
    mockApi((path) => path.startsWith("/api/purchases") ? billing : standard(path))
    await renderApp()
    const user = userEvent.setup()
    const row = await waitFor(() => { const r = document.querySelector<HTMLElement>('[data-customer-event="41"]'); expect(r).not.toBeNull(); return r! })
    expect(row.querySelector(".customer-usage")).toHaveTextContent("12 sessions · 2 h 58 min · last used 2h ago")
    expect(document.querySelector('[data-customer-event="43"] .customer-usage')).toHaveTextContent("No usage data")
    await user.click(within(row).getByRole("button", { name: "Show customer history" }))
    expect(row.querySelector(".customer-history")).toHaveTextContent("App use in the last 180 days: 12 sessions · 2 h 58 min in total · 17.8 min per session · active on 3 days · last used 2h ago")
    cleanup()
    // App-log members get no usage from the server.
    mockApi((path) => path.startsWith("/api/purchases") ? { ...billing, usage: undefined } : routes(member)(path))
    await renderApp()
    await waitFor(() => expect(document.querySelector('[data-customer-event="41"]')).not.toBeNull())
    expect(document.querySelector(".customer-usage")).toBeNull()
  })

  it("marks the billing events of customers who came from ads", async () => {
    const standard = routes(), billing = purchases()
    mockApi((path) => path.startsWith("/api/purchases") ? billing : standard(path))
    await renderApp()
    const user = userEvent.setup()
    const row = await waitFor(() => { const r = document.querySelector<HTMLElement>('[data-customer-event="41"]'); expect(r).not.toBeNull(); return r! })
    const other = document.querySelector<HTMLElement>('[data-customer-event="43"]')!
    expect(within(row).getByText("From ads")).toBeVisible()
    expect(row.querySelector(".customer-ad")).toHaveTextContent("“subtitles”")
    expect(other.querySelector(".ads-badge, .customer-ad")).toBeNull()
    expect(document.querySelector(".purchase-ads")).toHaveTextContent("1 customer from ads")
    expect(within(row).getByRole("link", { name: "Open this customer in RevenueCat" })).toHaveAttribute("href", expect.stringContaining("app.revenuecat.com"))
    await user.click(within(row).getByRole("button", { name: "Show customer history" }))
    expect(row.querySelector(".customer-source")).toHaveTextContent("Came from: Apple Search Ads · campaign Captions Bro US · ad group Discovery · keyword “subtitles”")
    await user.click(within(other).getByRole("button", { name: "Show customer history" }))
    expect(other.querySelector(".customer-source")).toHaveTextContent("Came from: unknown.")
    cleanup()
    // App-log members get no sources from the server.
    mockApi((path) => path.startsWith("/api/purchases") ? { ...billing, sources: undefined } : routes(member)(path))
    await renderApp()
    const plain = await waitFor(() => { const r = document.querySelector<HTMLElement>('[data-customer-event="41"]'); expect(r).not.toBeNull(); return r! })
    await user.click(within(plain).getByRole("button", { name: "Show customer history" }))
    expect(document.querySelector(".ads-badge, .purchase-ads, .customer-source")).toBeNull()
  })

  it("labels Family Sharing in activity and the customer's plan", async () => {
    const standard = routes(), billing = purchases(), detail = customerDetail()
    const shared = { ...billing.customers[2], ownership: "family_shared", kind: "family_share" }
    mockApi((path) => path.startsWith("/api/purchases") ? { ...billing, customers: [shared] } : standard(path))
    await renderApp()
    const row = await waitFor(() => { const r = document.querySelector('[data-event-kind="family_share"]'); expect(r).not.toBeNull(); return r! })
    expect(row).toHaveTextContent("Family Sharing")
    expect(row).toHaveTextContent("Shared access")
    expect(row).not.toHaveTextContent("Trial started")
    cleanup()
    const subscription = { ...(detail.customer.revenuecat as RcDetail).subscriptions[0], ownership: "family_shared", priceUsd: 49.99 }
    mockApi((path) => path.startsWith("/api/customer?") ? { ...detail, customer: { ...detail.customer, revenuecat: { ...detail.customer.revenuecat, subscriptions: [subscription] } } } : standard(path))
    await renderApp("#apps?app=captions-bro&tab=customers&customer=" + encodeURIComponent(detail.customer.id))
    const plans = (await screen.findByRole("heading", { name: "Plans and payments" })).closest("section")!
    expect(plans).toHaveTextContent("Family Sharing")
    expect(plans).toHaveTextContent("access until")
    // The catalog price and what the subscription brought in are told apart.
    expect(plans).toHaveTextContent(/\$49\.99 per year.*\$39\.98 total/)
  })

  it("groups each day's billing events newest first with explicit refunds and free trials", async () => {
    const standard = routes(), billing = purchases(), [payment, cancellation, trial] = billing.customers
    const at = new Date().setHours(12, 0, 0, 0)
    billing.customers = [
      { ...payment, at: at + 1000 },
      { ...payment, id: 45, at: at + 3000, kind: "refund", amount: 20, usd: 22.5, currency: "EUR" },
      trial,
      { ...payment, id: 44, at: at + 2000, kind: "renewal" },
      { ...cancellation, at },
    ]
    mockApi((path) => path.startsWith("/api/purchases") ? billing : standard(path))
    await renderApp()
    await waitFor(() => expect(document.querySelectorAll(".purchase-panel")).toHaveLength(2))
    const panel = document.querySelector(".purchase-panel") as HTMLElement
    expect(within(panel).getByRole("heading")).toHaveTextContent("Purchases & subscriptions")
    expect(panel.querySelector("header")).toHaveTextContent("2 payments1 refund1 customer from ads4 events · newest first")
    expect([...panel.querySelectorAll("[data-customer-event]")].map((row) => row.getAttribute("data-customer-event"))).toEqual(["45", "44", "41", "43"])
    expect(document.querySelectorAll("[data-customer-event]")).toHaveLength(5)
    expect(panel.querySelector("[data-change], .release-hero")).toBeNull()
    expect(document.querySelector(".timeline [data-customer-event]")).toBeNull()
    const refund = within(panel).getByText("Refunded").closest("article")!
    expect(refund.querySelector(".purchase-amount")).toHaveTextContent("−€20.00EUR · ≈ −$22.50 USD")
    expect(panel.querySelector('[data-event-kind="renewal"] .purchase-amount')).toHaveTextContent("$19.99")
    expect(document.querySelector('[data-event-kind="trial"] .purchase-amount')).toHaveTextContent("Free")
    const user = userEvent.setup()
    await user.click(within(screen.getByLabelText("Show")).getByRole("radio", { name: "Purchases" }))
    expect(screen.queryByText("Only daily totals were recorded.")).toBeNull()
  })

  it("shows a trial that starts and is cancelled on the same day as one row", async () => {
    const standard = routes(), billing = purchases(), [payment, , trial] = billing.customers
    const at = new Date().setHours(12, 0, 0, 0)
    billing.customers = [{ ...trial, at }, { ...trial, id: 46, at: at + 60000, kind: "trial_cancel" }, { ...payment, at: at + 30000 }]
    mockApi((path) => path.startsWith("/api/purchases") ? billing : standard(path))
    await renderApp()
    const panel = await waitFor(() => { const p = document.querySelector(".purchase-panel"); expect(p).not.toBeNull(); return p as HTMLElement })
    expect([...panel.querySelectorAll("[data-customer-event]")].map((row) => row.getAttribute("data-customer-event"))).toEqual(["46", "41"])
    const row = panel.querySelector('[data-customer-event="46"]')!
    expect(row).toHaveAttribute("data-steps", "trial trial_cancel")
    expect(row.textContent).toMatch(/Trial started.*Cancelled/)
    expect(row.textContent).toMatch(/→ ≈/)
    expect(row.querySelector(".purchase-amount")).toHaveTextContent("Free")
  })

  it("marks a change with csrf and a request id, and collapses minor changes", async () => {
    const calls = mockApi(routes())
    await renderApp("#apps?app=captions-bro")
    const user = userEvent.setup()
    expect(await screen.findByText("iOS", { selector: ".release-lines *" })).toBeInTheDocument()
    expect(document.querySelector('[data-platforms="ios"]')?.textContent).toMatch(/Live 1\.11.*Next 1\.12.*waiting for review/)
    expect(screen.getByRole("heading", { name: "Captions Bro" })).toBeInTheDocument()
    expect(document.querySelector("#crumb")).toHaveTextContent("Captions Bro")
    const group = document.querySelector(".change-group")!
    expect(group.textContent).toMatch(/2 minor changes/)
    expect(screen.queryByText("Store keywords for 1.12")).toBeNull()
    await user.click(within(group as HTMLElement).getByRole("button"))
    expect(screen.getByText("Store keywords for 1.12")).toBeInTheDocument()
    expect(document.querySelector('[data-mark="15"]')).toBeNull()
    await user.click(screen.getByRole("button", { name: /^Mark .*Karaoke/ }))
    await waitFor(() => expect(calls.some((c) => c.path === "/api/changes/11")).toBe(true))
    const call = calls.find((c) => c.path === "/api/changes/11")!
    expect(call.method).toBe("POST"); expect(call.body).toEqual({ marked: true })
    expect(call.headers["X-CSRF-Token"]).toBe("csrf"); expect(call.headers["X-Request-ID"]).toMatch(/^[a-f0-9-]{36}$/)
    expect(screen.queryByText("Line 8 of the message")).toBeNull()
    await user.click(document.querySelector('[data-expand="11"]') as HTMLElement)
    expect(screen.getByText(/Line 8 of the message/)).toBeInTheDocument()
  })

  it("gives members only the app log and never loads Coolify or bot data", async () => {
    const calls = mockApi(routes(member))
    await renderApp("#overview")
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeInTheDocument()
    expect(screen.queryByText("Infrastructure")).toBeNull()
    expect(location.hash).toBe("#apps")
    expect(screen.queryByRole("button", { name: /Add app/ })).toBeNull()
    expect(calls.some((c) => c.path.startsWith("/api/projects") || c.path === "/api/bot")).toBe(false)
    // Members can't see customer portraits: customers link to RevenueCat and the app page has no Customers tab.
    expect((await waitFor(() => document.querySelector(".customer-link") as HTMLAnchorElement)).href).toBe("https://app.revenuecat.com/projects/f6cc2c24/customers/%24RCAnonymousID%3A004264b7a623430aab5ad041d7e2348a")
    await renderApp("#apps?app=captions-bro&tab=customers")
    expect(await screen.findByRole("heading", { name: "Captions Bro" })).toBeInTheDocument()
    expect(screen.queryByRole("tab", { name: /Customers/ })).toBeNull()
    expect(calls.some((c) => c.path.startsWith("/api/customer"))).toBe(false)
  })

  it("gives admin members everything but the owner's own password and two-factor", async () => {
    const calls = mockApi(routes(admin))
    await renderApp("#apps?app=captions-bro&tab=customers")
    expect(await screen.findByRole("tab", { name: /Customers/ })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("button", { name: "Edit app" })).toBeInTheDocument()
    expect(screen.getByText("Infrastructure")).toBeInTheDocument()
    await waitFor(() => expect(calls.some((c) => c.path.startsWith("/api/customers"))).toBe(true))
    await renderApp("#settings")
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument()
    expect(location.hash).toBe("#settings")
    expect(screen.getByText("Table Tennis Bot", { selector: "main span" })).toBeInTheDocument()
    expect(screen.queryByLabelText(/Current password/)).toBeNull()
    expect(calls.some((c) => c.path === "/api/security")).toBe(false)
  })

  it("shows a clickable trail from all apps down to the open customer", async () => {
    mockApi(routes())
    await renderApp(`#apps?app=captions-bro&tab=customers&customer=${encodeURIComponent(SUBSCRIBER)}`)
    const user = userEvent.setup()
    const trail = await screen.findByRole("navigation", { name: "Breadcrumb" })
    await waitFor(() => expect([...trail.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["All apps", "Captions Bro", "Customers", "#e2348a"]))
    expect(within(trail).getByRole("link", { name: "#e2348a" })).toHaveAttribute("aria-current", "page")
    expect(document.title).toBe("#e2348a · Customers — Smashy Control")
    await user.click(within(trail).getByRole("link", { name: "Customers" }))
    expect(location.hash).toBe("#apps?app=captions-bro&tab=customers")
    await user.click(within(trail).getByRole("link", { name: "Captions Bro" }))
    expect(location.hash).toBe("#apps?app=captions-bro")
    expect([...trail.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["All apps", "Captions Bro"])
    await renderApp("#projects?open=stopped")
    const infra = await screen.findByRole("navigation", { name: "Breadcrumb" })
    await waitFor(() => expect([...infra.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Overview", "All projects", "Legacy site"]))
  })

  it("keeps the customer list's filter, sort and search in the URL, through a portrait and back", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=customers&show=all&q=e2348a")
    const user = userEvent.setup()
    // A search narrows every group, so each button counts its matches.
    expect(await screen.findByRole("radio", { name: "All 1" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("radio", { name: "Trials 0" })).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Find a customer/ })).toHaveValue("e2348a")
    await waitFor(() => expect(document.querySelectorAll(".customer-item")).toHaveLength(1))
    expect(document.querySelector(".customer-count")).toHaveTextContent(/1 of 4 customers · \$39\.98 total revenue/)
    // A group without the match says where it is.
    await user.click(screen.getByRole("radio", { name: /Trials/ }))
    expect(location.hash).toContain("show=trials")
    expect(document.querySelector(".customers-empty")).toHaveTextContent("No customers in a trial match “e2348a”.")
    await user.click(screen.getByRole("button", { name: "Show the match in All" }))
    expect(location.hash).not.toContain("show=trials")
    expect(screen.getByRole("radio", { name: "All 1" })).toHaveAttribute("aria-checked", "true")
    await user.click(document.querySelector(`[data-customer="${SUBSCRIBER}"]`) as HTMLElement)
    await waitFor(() => expect(document.querySelector(".customer-portrait")).not.toBeNull())
    await user.click(screen.getByRole("radio", { name: "30d" }))
    expect(location.hash).toContain("range=30"); expect(location.hash).toContain("show=all")
    await user.click(screen.getByRole("link", { name: /All customers/ }))
    expect(location.hash).not.toMatch(/customer=|range=/)
    expect(await screen.findByRole("radio", { name: "All 1" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("textbox", { name: /Find a customer/ })).toHaveValue("e2348a")
  })

  it("finds a customer by another ID from the top of the tab, with the summaries out of the way", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=customers")
    const user = userEvent.setup(), field = await screen.findByRole("textbox", { name: /Find a customer/ }), summary = document.querySelector(".customers-summary")
    expect(field.compareDocumentPosition(summary!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary).toBeVisible()
    await user.click(field); await user.paste("9c8817f3-e912-5613-bc9f-424afd9980a9")
    await waitFor(() => expect(document.querySelectorAll(".customer-item")).toHaveLength(1))
    expect(document.querySelector(`[data-customer="${SUBSCRIBER}"] .matched-id`)).toHaveTextContent("PostHog person: 9c8817f3-e912-5613-bc9f-424afd9980a9")
    expect(summary).not.toBeVisible()
    await user.keyboard("{Escape}")
    expect(field).toHaveValue("")
    expect(summary).toBeVisible()
    expect(document.querySelector(".matched-id")).toBeNull()
  })

  it("points to a match on another platform", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=customers&platform=mac&q=9c8817f3-e912-5613-bc9f-424afd9980a9")
    await userEvent.setup().click(await screen.findByRole("button", { name: "Show the match on all platforms" }))
    expect(location.hash).not.toContain("platform=")
    expect(document.querySelectorAll(".customer-item")).toHaveLength(1)
  })

  it("keeps an at-risk reason from hiding a search match", async () => {
    const standard = routes(), list = customers(), sample = list.customers[0]
    const plan = (sample.revenuecat as { subscriptions: Record<string, unknown>[] }).subscriptions[0]
    const cancelled = { ...sample, id: "cancelled-1", revenuecat: { ...sample.revenuecat, subscriptions: [{ ...plan, autoRenew: "will_not_renew" }] } }
    const failing = { ...sample, id: "failing-1", status: "in_billing_retry" }
    mockApi((path) => path.startsWith("/api/customers?") ? { ...list, customers: [cancelled, failing] } : standard(path))
    await renderApp("#apps?app=captions-bro&tab=customers&show=risk&reason=Payment+failing&q=cancelled-1")
    await waitFor(() => expect([...document.querySelectorAll(".customer-item")].map((r) => r.getAttribute("data-customer"))).toEqual(["cancelled-1"]))
    expect(document.querySelectorAll(".risk-reasons button")).toHaveLength(1)
  })

  it("sorts customers from the column headings and the menu, either way round, and clears the view", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=customers&show=all")
    const user = userEvent.setup()
    const ids = () => [...document.querySelectorAll(".customer-item")].map((r) => r.getAttribute("data-customer")!.slice(-6))
    await waitFor(() => expect(ids()).toHaveLength(4))
    expect(ids().slice(0, 2)).toEqual(["e2348a", "111111"])
    // Pressing the sorted heading turns the order round: those who spent nothing first, the biggest spender last.
    await user.click(screen.getByRole("button", { name: "Sort: Least revenue" }))
    expect(location.hash).toContain("sort=-spent")
    expect(ids().slice(2)).toEqual(["111111", "e2348a"])
    expect(screen.getByRole("button", { name: /Reverse order: Most revenue/ })).toHaveAttribute("aria-pressed", "true")
    await user.click(screen.getByRole("button", { name: "Sort: Recently active" }))
    expect(location.hash).toContain("sort=active")
    // Searching by country, then clearing the whole view.
    await user.type(screen.getByRole("textbox", { name: /Find a customer/ }), "germany")
    await waitFor(() => expect(ids()).toEqual(["bbbbbb"]))
    await user.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(location.hash).not.toMatch(/show=|sort=|q=/)
    expect(screen.getByRole("radio", { name: /Paying 2/ })).toHaveAttribute("aria-checked", "true")
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
  })

  it("lists at-risk customers ending soonest first by default and shows long lists 50 at a time", async () => {
    const standard = routes(), list = customers(), sample = list.customers[0]
    const plan = (sample.revenuecat as { subscriptions: Record<string, unknown>[] }).subscriptions[0]
    const many = Array.from({ length: 120 }, (_, i) => ({ ...sample, id: `cancelled-${String(i).padStart(3, "0")}`, spent: 10 + i,
      revenuecat: { ...sample.revenuecat, subscriptions: [{ ...plan, autoRenew: "will_not_renew", periodEndsAt: Date.now() + (i + 1) * 3600000 }] } }))
    mockApi((path) => path.startsWith("/api/customers?") ? { ...list, customers: [...list.customers, ...many] } : standard(path))
    await renderApp("#apps?app=captions-bro&tab=customers&show=risk")
    const user = userEvent.setup()
    const ids = () => [...document.querySelectorAll(".customer-item")].map((r) => r.getAttribute("data-customer"))
    await waitFor(() => expect(ids()).toHaveLength(50))
    expect(ids()[0]).toBe("cancelled-000")
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveTextContent("Renews or ends soonest")
    expect(document.querySelector(".customer-list")!.parentElement).toHaveTextContent("Showing 50 of 120")
    await user.click(screen.getByRole("button", { name: "Show 50 more" }))
    expect(ids()).toHaveLength(100)
    await user.click(screen.getByRole("button", { name: "Show all" }))
    expect(ids()).toHaveLength(120)
    await user.click(screen.getByRole("button", { name: /Reverse order/ }))
    expect(location.hash).toContain("sort=-ends")
    expect(ids()[0]).toBe("cancelled-119")
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveTextContent("Renews or ends latest")
    // The reversal names its sort, so it means the same in the next group, whose default is another sort.
    await user.click(screen.getByRole("radio", { name: /Paying/ }))
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveTextContent("Renews or ends latest")
  })

  it.each([
    { sentry: 2, sentryMatched: 0 },
    { sentry: 2, sentryMatched: 1 },
    { sentry: 0, sentryMatched: 0 },
  ])("describes empty customer errors with $sentry Sentry projects and $sentryMatched matches without diagnosing missing IDs", async ({ sentry, sentryMatched }) => {
    const standard = routes(), list = customers(), detail = customerDetail()
    const links = { ...list.links, sentry, sentryMatched }
    mockApi((path) => {
      if (path.startsWith("/api/customers?")) return { ...list, links, customers: list.customers.map((c) => ({ ...c, sentry: null })) }
      if (path.startsWith("/api/customer?")) return { ...detail, links, customer: { ...detail.customer, sentry: null } }
      return standard(path)
    })
    await renderApp("#apps?app=captions-bro&tab=customers")
    expect(await screen.findByRole("radio", { name: /Paying 2/ })).toBeInTheDocument()
    expect(screen.queryByText(/No Sentry errors carry/)).not.toBeInTheDocument()
    await userEvent.setup().click(document.querySelector(`[data-customer="${SUBSCRIBER}"]`) as HTMLElement)
    const errors = (await screen.findByRole("heading", { name: "Errors and crashes" })).closest("section")!
    expect(errors).toHaveTextContent(sentry ? "No errors or crashes matched to this customer in the last 90 days." : "This app has no Sentry project linked.")
    const stat = [...document.querySelectorAll(".customer-portrait .stat")].find((s) => s.textContent?.startsWith("Errors"))!
    expect(stat).toHaveTextContent(sentry ? "Errors0none matched in 90 days" : "Errors0no Sentry project")
    expect(document.querySelector(".customer-portrait")).not.toHaveTextContent(/events don’t carry|not linked/)
  })

  it("includes free users, unpaid trials and lapsed subscribers in the non-paying filter and opens their portraits", async () => {
    const standard = routes(), list = customers(), sample = list.customers[1]
    const free = { ...sample, id: "free-customer", status: "free", spent: 0, revenuecat: { ...sample.revenuecat, subscriptions: [], purchases: [] } }
    const lapsed = { ...sample, id: "former-subscriber", status: "expired", spent: 10 }
    mockApi((path) => {
      if (path.startsWith("/api/customers?")) return { ...list, customers: [...list.customers, free, lapsed], links: { ...list.links, discovered: 8, pending: 2 } }
      if (path.startsWith("/api/customer?")) return { customer: free, events: [], links: list.links }
      return standard(path)
    })
    await renderApp("#apps?app=captions-bro&tab=customers&show=non_paying")
    const user = userEvent.setup()
    expect(await screen.findByRole("radio", { name: "Non-paying 4" })).toHaveAttribute("aria-checked", "true")
    await waitFor(() => expect(document.querySelectorAll(".customer-item")).toHaveLength(4))
    expect(document.querySelector(".customer-list")).toHaveTextContent(/Free user/)
    expect(document.querySelector(".customer-list")).toHaveTextContent(/Lapsed/)
    expect(document.querySelector(".customers-tab")).toHaveTextContent("6 of 8 customers imported")
    expect(document.querySelector(`[data-customer="${SUBSCRIBER}"]`)).toBeNull()
    await user.click(document.querySelector('[data-customer="free-customer"]') as HTMLElement)
    const portrait = await waitFor(() => { const p = document.querySelector(".customer-portrait"); expect(p).not.toBeNull(); return p as HTMLElement })
    expect(portrait).toHaveTextContent(/Free user.*no trial or purchase/)
    expect(portrait).toHaveTextContent("No trials, subscriptions or purchases recorded.")
    expect(portrait).toHaveTextContent(/Activity/)
    await user.click(screen.getByRole("link", { name: /All customers/ }))
    expect(location.hash).toContain("show=non_paying")
    expect(screen.getByRole("radio", { name: "Non-paying 4" })).toHaveAttribute("aria-checked", "true")
  })

  it("filters customers and summaries by platform, uses the latest OS, and keeps the platform through a portrait", async () => {
    const standard = routes(), list = customers(), sample = list.customers[1]
    const android = { ...sample, id: "android-user", posthog: { ...sample.posthog!, os: "Android", lastSeen: Date.now() + 1000 }, spent: 0 }
    const mac = { ...sample, id: "mac-user", posthog: null, revenuecat: { ...sample.revenuecat, platform: "uikitformac" }, spent: 0 }
    const unknown = { ...mac, id: "unknown-user", revenuecat: { ...mac.revenuecat, platform: "" } }
    mockApi((path) => {
      if (path.startsWith("/api/customers?")) return { ...list, customers: [...list.customers, android, mac, unknown] }
      if (path.startsWith("/api/customer?")) return { customer: android, events: [], links: list.links }
      return standard(path)
    })
    await renderApp("#apps?app=captions-bro&tab=customers&show=all&platform=android")
    const user = userEvent.setup()
    const platforms = await screen.findByRole("radiogroup", { name: "Customer platform" })
    expect(within(platforms).getByRole("radio", { name: "Android 1" })).toHaveAttribute("aria-checked", "true")
    await waitFor(() => expect(document.querySelectorAll(".customer-item")).toHaveLength(1))
    expect(document.querySelector('.customer-list [aria-label="Platform: Android"]')).not.toBeNull()
    expect(document.querySelector(".customers-tab .stat")).toHaveTextContent("Customers who paid0")
    await user.click(document.querySelector('[data-customer="android-user"]') as HTMLElement)
    await waitFor(() => expect(document.querySelector(".customer-portrait")).not.toBeNull())
    expect(document.querySelector('.customer-portrait [aria-label="Platform: Android"]')).not.toBeNull()
    await user.click(screen.getByRole("link", { name: /All customers/ }))
    expect(location.hash).toContain("platform=android")
    await user.click(screen.getByRole("radio", { name: "Mac 1" }))
    expect(location.hash).toContain("platform=mac")
    expect(document.querySelector('[data-customer="mac-user"]')).not.toBeNull()
    expect(document.querySelectorAll(".customer-item")).toHaveLength(1)
    await user.click(screen.getByRole("radio", { name: "Unknown platform 1" }))
    expect(document.querySelector('[data-customer="unknown-user"]')).not.toBeNull()
    await user.click(screen.getByRole("radio", { name: "All platforms 7" }))
    expect(location.hash).not.toContain("platform=")
    expect(document.querySelectorAll(".customer-item")).toHaveLength(7)
  })

  it.each([0, Date.now()])("distinguishes pending customer activity from a checked profile without matched events (%s)", async (checked) => {
    const standard = routes(), detail = customerDetail()
    mockApi((path) => path.startsWith("/api/customer?") ? { ...detail, customer: { ...detail.customer, posthog: null, posthogChecked: checked } } : standard(path))
    await renderApp(`#apps?app=captions-bro&tab=customers&customer=${encodeURIComponent(SUBSCRIBER)}`)
    const section = (await screen.findByRole("heading", { name: "Activity" })).closest("section")!
    expect(section).toHaveTextContent(checked ? "No PostHog events matched to this customer in the last 180 days." : "Activity hasn’t been imported for this customer yet. Background enrichment is still pending.")
    expect(section).not.toHaveTextContent(/PostHog doesn’t know|Identify people/)
  })

  it("shows an app's customers and a portrait of each from RevenueCat, PostHog and Sentry", async () => {
    const calls = mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=customers")
    const user = userEvent.setup()
    expect(await screen.findByRole("tab", { name: /Customers\s*2/ })).toHaveAttribute("aria-selected", "true")
    const stats = await waitFor(() => { const s = [...document.querySelectorAll(".customers-tab .stat")].map((x) => x.textContent); expect(s.length).toBe(6); return s })
    expect(stats[0]).toMatch(/Customers who paid2\$46\.64 in total/)
    expect(stats[2]).toMatch(/At risk0no one is about to lapse/)
    expect(stats[4]).toMatch(/Came from ads1/)
    expect(stats[5]).toMatch(/Hit an error1.*1 had a crash/)
    // Paying customers by default: the subscriber and the lifetime buyer, biggest first; trials have their own filter.
    const rows = () => [...document.querySelectorAll(".customer-item")].map((r) => r.textContent)
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toMatch(/#e2348a.*Subscriber.*From ads.*Yearly.*App Store.*\$39\.98/)
    // The row's flag is where they are; the store's country and the device language are named apart.
    const first = document.querySelector(".customer-item") as HTMLElement
    expect(first.querySelector('[title^="Location: "]')).toHaveAttribute("title", "Location: United States (from their IP address)")
    expect(first.querySelector(".store-country")).toHaveAttribute("title", "App Store country: United Kingdom")
    expect(first.querySelector(".device-language")).toHaveTextContent("Ukrainian")
    // The place breakdown switches between location, store country and device language.
    const places = () => screen.getByRole("radio", { name: "Location" }).closest("section") as HTMLElement
    expect(places()).toHaveTextContent(/Where they are, from their IP address/)
    await user.click(screen.getByRole("radio", { name: "Store country" }))
    expect(places()).toHaveTextContent(/Store country.*3 customers with a known one.*United Kingdom/)
    await user.click(screen.getByRole("radio", { name: "Device language" }))
    expect(places()).toHaveTextContent(/Device language.*Ukrainian/)
    await user.click(screen.getByRole("radio", { name: "Location" }))
    expect(rows()[1]).toMatch(/#111111.*Bought.*Pro Lifetime.*on .*\$6\.66/)
    await user.click(screen.getByRole("radio", { name: /Trials 1/ }))
    expect(rows()).toHaveLength(1); expect(rows()[0]).toMatch(/#bbbbbb.*In trial/)
    await user.click(screen.getByRole("radio", { name: /All 4/ }))
    expect(rows().some((r) => /Trial ended/.test(r ?? ""))).toBe(true)
    // A customer's portrait.
    await user.click(document.querySelector(`[data-customer="${SUBSCRIBER}"]`) as HTMLElement)
    const portrait = await waitFor(() => { const p = document.querySelector(".customer-portrait"); expect(p).not.toBeNull(); return p as HTMLElement })
    expect(location.hash).toContain("customer=%24RCAnonymousID%3A004264b7a623430aab5ad041d7e2348a")
    expect(calls.some((c) => c.path === `/api/customer?app=1&id=${encodeURIComponent(SUBSCRIBER)}`)).toBe(true)
    expect(portrait).toHaveTextContent(/#e2348a.*Subscriber.*renews/)
    expect(portrait).toHaveTextContent(/iPhone15,4.*iOS 26\.5.*version 1\.11/)
    // Their lifetime revenue leads the portrait, next to who they are.
    expect(portrait.querySelector(".total-revenue")).toHaveTextContent(/Total revenue\$39\.98.*1 payment · before store fees/)
    // Location (IP), store country and device language are told apart, each with its own label.
    expect(portrait.querySelector(".customer-places")).toHaveTextContent(/Location🇺🇸 Austin, United States.*App Store country🇬🇧 United Kingdom.*Device languageUkrainian \(Ukraine\)/)
    expect(within(portrait).getByRole("heading", { name: "Device and app" }).closest("section")).toHaveTextContent(/Location🇺🇸 Austin, United States.*App Store country🇬🇧 United Kingdom.*Device languageUkrainian \(Ukraine\)/)
    expect(within(portrait).getByRole("heading", { name: "Where they came from" }).closest("section")).toHaveTextContent(/Apple Search Ads.*Campaign.*Captions Bro US.*Keyword.*subtitles.*Tracking permission.*Not Determined/)
    expect(within(portrait).getByRole("heading", { name: "Plans and payments" }).closest("section")).toHaveTextContent(/\$39\.98 total revenue from 1 payment.*Yearly.*per year.*\$39\.98 total.*Active.*App Store.*Total revenue.*before store fees.*\$39\.98/)
    const journey = document.querySelector(".journey") as HTMLElement
    expect(journey).toHaveTextContent(/Used the app for 2\.5 min.*4 events.*1\.11.*2 failures.*Editor → Export.*Export started.*Export failed ×2/)
    expect(journey).toHaveTextContent(/WatchdogTermination.*Crash.*2 times/)
    expect(journey).toHaveTextContent(/Trial converted.*\$39\.98/)
    expect(journey).toHaveTextContent(/Trial started/)
    await user.click(within(journey).getByRole("button", { name: /Used the app/ }))
    expect(document.querySelector(".session-steps")).toHaveTextContent(/Opened Editor.*Export started.*format: mp4.*Export failed.*×2.*reason: disk_full/)
    const journeyToggle = within(portrait).getByRole("button", { name: "Journey" })
    expect(journeyToggle).toHaveAttribute("aria-expanded", "true")
    await user.click(journeyToggle)
    expect(journeyToggle).toHaveAttribute("aria-expanded", "false")
    expect(journey).not.toBeVisible()
    expect(within(portrait).getByRole("button", { name: "Activity" })).toHaveAttribute("aria-expanded", "true")
    await user.keyboard("{Enter}")
    expect(journeyToggle).toHaveAttribute("aria-expanded", "true")
    expect(document.querySelector(".session-steps")).toBeVisible()
    const crash = within(portrait).getByRole("heading", { name: "Errors and crashes" }).closest("section") as HTMLElement
    expect((within(crash).getByText("CAPTIONS-BRO-3").closest("a") as HTMLAnchorElement).href).toMatch(/^https:\/\/nineva-studios\.sentry\.io\/issues\/7574346377\/\?query=user\.id/)
    expect(within(portrait).getByRole("heading", { name: "What they do most" }).closest("section")).toHaveTextContent(/Export started12.*Export failed3/)
    expect(within(portrait).getByRole("heading", { name: "What they do most" }).closest("section")).not.toHaveTextContent(/Application Opened/)
    expect(decodeURIComponent((screen.getByRole("link", { name: /^PostHog$/ }) as HTMLAnchorElement).href)).toContain("WHERE person_id IN ('9c8817f3-e912-5613-bc9f-424afd9980a9')")
    expect((screen.getAllByRole("link", { name: /^RevenueCat/ })[0] as HTMLAnchorElement).href).toBe("https://app.revenuecat.com/projects/f6cc2c24/customers/%24RCAnonymousID%3A004264b7a623430aab5ad041d7e2348a")
    const activity = within(portrait).getByRole("heading", { name: "Activity" }).closest("section")!
    expect(activity).toHaveTextContent(/Time in app20 min.*Average session5 min.*Longest session8\.5 min.*Last 180 days/)
    // The chart reads a day from the keyboard.
    const chart = document.querySelector(".activity-chart") as HTMLElement
    act(() => chart.focus())
    await waitFor(() => expect(document.querySelector(".chart-readout")).toHaveTextContent(/Today.*30 events in 2 sessions/))
    await user.keyboard("{ArrowLeft}{ArrowLeft}{ArrowLeft}")
    expect(document.querySelector(".chart-readout")).toHaveTextContent(/50 events in 3 sessions.*2 errors, with a crash/)
    await user.click(screen.getByRole("link", { name: /All customers/ }))
    expect(await screen.findByRole("radio", { name: /Paying 2/ })).toBeInTheDocument()
  })
})

describe("refresh", () => {
  it("reloads what the open page shows, like a customer's portrait, and leaves other pages' data alone", async () => {
    const calls = mockApi(routes())
    await renderApp(`#apps?app=captions-bro&tab=customers&customer=${encodeURIComponent(SUBSCRIBER)}`)
    await waitFor(() => expect(document.querySelector(".customer-portrait")).not.toBeNull())
    const count = (prefix: string) => calls.filter((c) => c.path.startsWith(prefix)).length
    const before = { portrait: count("/api/customer?"), projects: count("/api/projects") }
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh this page" }))
    expect(await screen.findByText("Refreshed.")).toBeInTheDocument()
    expect(count("/api/customer?")).toBe(before.portrait + 1)
    expect(count("/api/projects")).toBe(before.projects)
  })

  it("finishes every reload and names the ones that failed, keeping what was shown", async () => {
    const standard = routes()
    let portraits = 0
    mockApi((path) => path.startsWith("/api/customer?") && ++portraits > 1 ? json({ error: "Portrait store unavailable." }, 503) : standard(path))
    await renderApp(`#apps?app=captions-bro&tab=customers&customer=${encodeURIComponent(SUBSCRIBER)}`)
    await waitFor(() => expect(document.querySelector(".customer-portrait")).not.toBeNull())
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh this page" }))
    expect(await screen.findByText("Refreshed, except: Portrait store unavailable.")).toBeInTheDocument()
    expect(document.querySelector(".customer-portrait")).not.toBeNull()
    expect(screen.getByRole("button", { name: "Refresh this page" })).toBeEnabled()
  })

  it("forces Coolify discovery when projects are on screen", async () => {
    const calls = mockApi(routes())
    await renderApp("#projects")
    await screen.findByRole("heading", { name: "All projects" })
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh this page" }))
    expect(await screen.findByText("Refreshed.")).toBeInTheDocument()
    expect(calls.some((c) => c.path === "/api/projects?refresh=1")).toBe(true)
  })

  it("says so instead of claiming a refresh while offline", async () => {
    const calls = mockApi(routes())
    await renderApp("#settings")
    const button = await screen.findByRole("button", { name: "Refresh this page" }), before = calls.length
    onlineManager.setOnline(false)
    try {
      await userEvent.setup().click(button)
      expect(await screen.findByText("You’re offline, so nothing was refreshed.")).toBeInTheDocument()
      expect(calls.length).toBe(before)
    } finally { onlineManager.setOnline(true) }
  })

  it("never asks app-log members' Refresh for Coolify projects", async () => {
    const calls = mockApi(routes(member))
    await renderApp("#apps")
    await userEvent.setup().click(await screen.findByRole("button", { name: "Refresh this page" }))
    expect(await screen.findByText("Refreshed.")).toBeInTheDocument()
    expect(calls.some((c) => c.path.startsWith("/api/projects"))).toBe(false)
  })
})

describe("AI analysis", () => {
  it("asks Codex for a customer analysis, keeps it with its date and refreshes it on request", async () => {
    const first = { headline: "A yearly subscriber whose exports keep failing.", summary: "Found the app through Apple Search Ads and converted after the trial.",
      outlook: { verdict: "at risk", why: "Exports failed **twice** this week." },
      highlights: [{ text: "Paid **$39.98** for a year on 12 Oct.", tone: "good" }, { text: "Export failed **3 times** on 1.11.", tone: "bad" }],
      actions: [{ text: "**Fix the export crash** in 1.11.", priority: "high" }, { text: "Ask how they use captions.", priority: "low" }],
      sections: [{ title: "Problems", kind: "problems", points: [{ text: "A **WatchdogTermination** crash on 14 Nov.", tone: "warning" }] }],
      gaps: ["No Sentry user context before 1.10."] }
    const second = { ...first, headline: "Back to exporting every day." }
    const generated = Date.UTC(2026, 9, 1, 8, 39)
    let status: "none" | "running" | "done" = "none", written: { id: number; generated: number; model: string; result: typeof first } | null = null
    const view = () => ({ status, job: status === "none" ? null : { id: written ? 2 : 1, requested: Date.now(), started: Date.now(), finished: 0, error: "" }, analysis: written, runnerOnline: true })
    const base = routes()
    const calls = mockApi((path, init) => {
      if (path.startsWith("/api/customer/analysis")) { if (init?.method === "POST") status = "running"; return view() }
      return base(path)
    })
    await renderApp(`#apps?app=captions-bro&tab=customers&customer=${encodeURIComponent(SUBSCRIBER)}`)
    const user = userEvent.setup()
    const ask = await screen.findByRole("button", { name: /Analyze with AI/ })
    expect(document.querySelector(".ai-analysis")).toBeNull()
    await user.click(ask)
    expect(calls.some((c) => c.method === "POST" && c.path === `/api/customer/analysis?app=1&id=${encodeURIComponent(SUBSCRIBER)}`)).toBe(true)
    expect(await screen.findByRole("status")).toHaveTextContent(/Codex is reading their portrait/)
    expect(screen.getByRole("button", { name: /Analyzing/ })).toBeDisabled()
    status = "done"; written = { id: 1, generated, model: "gpt-test", result: first }
    const section = await waitFor(() => { const s = document.querySelector(".analysis-result"); expect(s).not.toBeNull(); return s as HTMLElement }, { timeout: 5000 })
    // The outlook first, then what matters most and what to do, then the detail; missing data folds away.
    expect(section).toHaveTextContent(/At risk.*A yearly subscriber whose exports keep failing\..*Exports failed twice this week.*What matters most.*Paid \$39\.98.*Export failed 3 times.*What you could do.*high.*Fix the export crash in 1\.11.*low.*Ask how.*Problems.*WatchdogTermination crash/)
    expect(section.querySelector(".analysis-outlook")).toHaveClass("border-amber-500/80")
    expect([...section.querySelectorAll(".analysis-highlights [data-tone]")].map((x) => x.getAttribute("data-tone"))).toEqual(["good", "bad"])
    expect([...section.querySelectorAll("strong")].map((x) => x.textContent)).toEqual(expect.arrayContaining(["twice", "$39.98", "3 times", "Fix the export crash", "WatchdogTermination"]))
    expect(section).not.toHaveTextContent(/\*\*/)
    expect(section).not.toHaveTextContent(/No Sentry user context/)
    await user.click(within(section).getByRole("button", { name: /Missing data \(1\)/ }))
    expect(section.querySelector(".analysis-gaps")).toHaveTextContent(/No Sentry user context before 1\.10/)
    // The analysis is kept with the date it was generated; the header button gives way to Refresh.
    const date = document.querySelector(".analysis-date") as HTMLTimeElement
    expect(date.dateTime).toBe("2026-10-01T08:39:00.000Z"); expect(date).toHaveTextContent(/2026/)
    expect(document.querySelector(".ai-analysis")).toHaveTextContent(/Generated .*2026.*by Codex gpt-test/)
    expect(screen.queryByRole("button", { name: /Analyze with AI/ })).toBeNull()
    // They used the app after it was generated.
    expect(document.querySelector(".analysis-stale")).toHaveTextContent(/used the app after this analysis/)
    // Refreshing keeps the old analysis on screen until the new one is ready.
    await user.click(screen.getByRole("button", { name: /^Refresh$/ }))
    expect(await screen.findByRole("status")).toHaveTextContent(/stays until the new one is ready/)
    expect(screen.getByRole("button", { name: /Refreshing/ })).toBeDisabled()
    expect(document.querySelector(".analysis-result")).toHaveTextContent(/exports keep failing/)
    status = "done"; written = { id: 2, generated: Date.now(), model: "gpt-test", result: second }
    await waitFor(() => expect(document.querySelector(".analysis-result")).toHaveTextContent(/Back to exporting every day/), { timeout: 5000 })
    expect(document.querySelector(".analysis-stale")).toBeNull()
    // Returning to the portrait starts with the saved analysis collapsed.
    await user.click(screen.getByRole("link", { name: /All customers/ }))
    const customer = await waitFor(() => {
      const link = document.querySelector(`[data-customer="${SUBSCRIBER}"]`) as HTMLElement | null
      expect(link).toBeInTheDocument()
      return link!
    })
    await user.click(customer)
    const toggle = await screen.findByRole("button", { name: "AI analysis" })
    const saved = screen.getByText("Back to exporting every day.")
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    expect(saved).not.toBeVisible()
    expect(screen.getByRole("button", { name: "Refresh" })).toBeVisible()
    await user.click(toggle)
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(saved).toBeVisible()
  }, 20000)
})

describe("infrastructure", () => {
  it("opens a project's logs tab, container and line filter from the URL", async () => {
    mockApi(routes())
    await renderApp("#projects?open=stopped")
    const user = userEvent.setup()
    await user.click(await screen.findByRole("tab", { name: /Logs/ }))
    expect(location.hash).toContain("tab=logs")
    await user.type(await screen.findByPlaceholderText("Filter log lines…"), "error")
    expect(location.hash).toContain("grep=error")
  })

  it("keeps the list or grid view in the URL", async () => {
    mockApi(routes())
    await renderApp("#projects?view=grid")
    expect(await screen.findByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "true")
    expect(document.querySelector(".resource-card")).not.toBeNull()
    await userEvent.setup().click(screen.getByRole("radio", { name: "List" }))
    expect(location.hash).toContain("view=list")
  })

  it("restores project filters from the URL", async () => {
    mockApi(routes())
    await renderApp("#projects?status=attention")
    expect(await screen.findByText("Legacy site")).toBeInTheDocument()
    expect(screen.queryByText("Table Tennis Bot", { selector: ".resource-row *" })).toBeNull()
    expect(screen.getByRole("status")).toHaveTextContent("1 of 2 projects")
  })

  it("confirms project actions and sends csrf and an idempotency key", async () => {
    const calls = mockApi(routes())
    await renderApp("#projects?open=bot")
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: /Restart/ }))
    expect(calls.some((c) => c.path.includes("/actions/"))).toBe(false)
    const dialog = await screen.findByRole("alertdialog")
    expect(dialog).toHaveTextContent("Restart Table Tennis Bot?")
    await user.click(within(dialog).getByRole("button", { name: "Restart" }))
    await waitFor(() => expect(calls.some((c) => c.path === "/api/projects/bot/actions/restart")).toBe(true))
    const call = calls.find((c) => c.path.includes("/actions/"))!
    expect(call.headers["X-CSRF-Token"]).toBe("csrf"); expect(call.headers["X-Request-ID"]).toMatch(/^[a-f0-9-]{36}$/)
  })

  it("asks before discarding unsaved project notes", async () => {
    const calls = mockApi(routes())
    await renderApp("#projects?open=bot")
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText("Notes"), "Check the ranking job")
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument()
    await user.keyboard("{Escape}")
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Discard unsaved changes?")
    await user.click(screen.getByRole("button", { name: "Cancel" }))
    expect(screen.getByLabelText("Notes")).toHaveValue("Check the ranking job")
    expect(calls.some((c) => c.path.endsWith("/metadata"))).toBe(false)
  })

  it("escapes bot feedback and confirms claim decisions", async () => {
    mockApi(routes())
    await renderApp("#tennis?tab=feedback")
    expect(await screen.findByText("<script>alert(1)</script>")).toBeInTheDocument()
    expect(document.querySelector(".feedback-card script, .feedback-card img")).toBeNull()
  })
})

describe("theme", () => {
  it("cycles system, light and dark and remembers the choice", async () => {
    mockApi(routes(owner))
    await renderApp()
    const user = userEvent.setup()
    const toggle = await screen.findByRole("button", { name: /Theme: match system/ })
    await user.click(toggle)
    expect(localStorage.getItem("theme")).toBe("light"); expect(document.documentElement).not.toHaveClass("dark")
    await user.click(screen.getByRole("button", { name: /Theme: light/ }))
    expect(localStorage.getItem("theme")).toBe("dark"); expect(document.documentElement).toHaveClass("dark")
    await user.click(screen.getByRole("button", { name: /Theme: dark/ }))
    expect(localStorage.getItem("theme")).toBeNull()
  })
})

describe("more flows", () => {
  it("starts authenticator setup and shows the key to save", async () => {
    const calls = mockApi((path) => {
      if (path === "/api/security") return { twoFactor: false, retryAfter: 0, enrollmentExpiresAt: 0, recoveryCodes: 10 }
      if (path === "/api/security/enroll") return { secret: "JBSWY3DPEHPK3PXP", expiresAt: Date.now() + 600000, uri: "otpauth://totp/Smashy%20Control:taras?secret=JBSWY3DPEHPK3PXP&issuer=Smashy%20Control" }
      return routes()(path)
    })
    await renderApp("#settings")
    const user = userEvent.setup()
    const panel = await screen.findByText(/Two-factor sign-in & recovery/)
    const card = panel.closest("#security-panel") as HTMLElement
    await user.type(within(card).getByLabelText("Current password"), "owner long password")
    await user.click(within(card).getByRole("button", { name: "Set up authenticator" }))
    expect(await within(card).findByLabelText("Authenticator key")).toHaveTextContent("JBSW Y3DP EHPK 3PXP")
    expect(within(card).getByRole("link", { name: /Add to password manager/ })).toHaveAttribute("href", expect.stringMatching(/^otpauth:\/\/totp\/Smashy%20Control:taras\?secret=JBSWY3DPEHPK3PXP/))
    expect((await within(card).findByRole("img", { name: /QR code/ })).getAttribute("src")).toMatch(/^data:image\/svg\+xml/)
    expect(calls.find((c) => c.path === "/api/security/enroll")?.body).toEqual({ password: "owner long password", code: "" })
    expect(within(card).getByRole("button", { name: "Confirm enrollment" })).toBeInTheDocument()
  })

  it("opens the password form from the change-password link with the username for 1Password", async () => {
    mockApi(routes(owner))
    await renderApp("#settings?section=password")
    const current = await screen.findByLabelText("Current password", { selector: "#current-password" })
    await waitFor(() => expect(current).toHaveFocus())
    expect(document.querySelector('#password-form input[autocomplete="username"]')).toHaveValue(owner.owner)
  })

  it("sends claim decisions only after confirmation", async () => {
    const calls = mockApi(routes())
    await renderApp("#tennis?tab=claims")
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Approve" }))
    expect(calls.some((c) => c.path.includes("/claims/"))).toBe(false)
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve claim" }))
    await waitFor(() => expect(calls.some((c) => c.path === "/api/bot/claims/1/approve" && c.method === "POST")).toBe(true))
  })

  it("jumps to an app from the command menu", async () => {
    mockApi(routes())
    await renderApp()
    const user = userEvent.setup()
    await screen.findByRole("heading", { name: "Apps" })
    await user.keyboard("{Control>}k{/Control}")
    await user.type(await screen.findByPlaceholderText(/Search apps, projects and pages/), "Captions")
    await user.keyboard("{Enter}")
    await waitFor(() => expect(location.hash).toBe("#apps?app=captions-bro"))
  })
})
