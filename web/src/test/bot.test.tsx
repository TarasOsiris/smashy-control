import { describe, expect, it } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { botMetrics, classifyUsage, parseBotLogs } from "@/lib/bot"
import type { Bot } from "@/lib/queries"
import { mockApi, renderApp } from "./harness"
import { bot, routes, utcDay } from "./fixtures"

describe("bot analytics and log parsing", () => {
  it("categorizes web, button, command and other usage events with channel shares", () => {
    const { rows, channels, total } = classifyUsage([
      { event: "web:home", count: 100 },
      { event: "btn:p", count: 30 },
      { event: "cmd:/start", count: 10 },
      { event: "deeplink", count: 60 },
    ])
    expect(total).toBe(200)
    expect(rows[0]).toMatchObject({ event: "web:home", label: "Home", channel: "web", share: 0.5 })
    expect(Object.fromEntries(channels.map((c) => [c.channel, c.count]))).toEqual({ web: 100, buttons: 30, commands: 10, other: 60 })
  })

  it("derives stickiness, adoption and daily averages from bot overview", () => {
    const b: Bot = {
      ...bot(),
      stats: { chats: 50, privateChats: 50, groupChats: 0, active1d: 20, active7d: 40, active30d: 50, new7d: 10, subscriptions: 60, subscribedChats: 30, playersFollowed: 45, linkedChats: 25, pendingClaims: 0, pending: 0 },
      dailyUsage: [{ day: "2026-11-21", count: 100 }, { day: "2026-11-22", count: 200 }, { day: "2026-11-23", count: 300 }, { day: "2026-11-24", count: 400 }],
    }
    const m = botMetrics(b)
    expect(m.dauWau).toBe(0.5)
    expect(m.wauMau).toBe(0.8)
    expect(m.subRate).toBe(0.6)
    expect(m.verifiedRate).toBe(0.5)
    expect(m.interactions7d).toBe(1000)
    expect(m.avgDaily).toBe(250)
    expect(m.peakDay).toEqual({ day: "2026-11-24", count: 400 })
  })

  it("parses Docker/Logback lines, detects refreshes and folds stack trace frames", () => {
    const raw = [
      "2026-11-24T11:05:36.658Z 2026-11-24 11:05:36,658 INFO  io.ligasbot.Workers - Ranking refreshed: 2882 players, 0 alerts queued",
      "2026-11-24T11:06:32.420Z 2026-11-24 11:06:32,420 WARN  io.ligasbot.WebApp - Ligas HTTP 404",
      "2026-11-24T11:07:00.000Z 2026-11-24 11:07:00,000 ERROR io.ligasbot.Portal - Boom",
      "2026-11-24T11:07:00.001Z     at io.ligasbot.Portal.run(Portal.kt:42)",
    ].join("\n")
    const parsed = parseBotLogs(raw)
    expect(parsed.counts).toEqual({ total: 3, error: 1, warn: 1, info: 1, refresh: 1 })
    expect(parsed.loggers).toEqual(["Portal", "WebApp", "Workers"])
    expect(parsed.entries[0].isRefresh).toBe(true)
    expect(parsed.entries[2].message).toContain("at io.ligasbot.Portal.run")
  })
})

describe("table tennis bot page", () => {
  const richBot = () => ({
    ...bot(),
    stats: { chats: 55, privateChats: 55, groupChats: 0, active1d: 25, active7d: 32, active30d: 54, new7d: 14, subscriptions: 57, subscribedChats: 30, playersFollowed: 47, pendingClaims: 1, pending: 0, linkedChats: 21 },
    players: 2882,
    dailyUsage: [{ day: utcDay(1), count: 640 }, { day: utcDay(0), count: 1274 }],
    usage: [{ event: "web:home", count: 4177 }, { event: "btn:p", count: 37 }, { event: "cmd:/start", count: 19 }],
    popular: [{ id: "2vq5vux", name: "Top Player", followers: 3 }],
  })
  const richSite = () => ({
    site: "tennis-bot", propertyId: "563707359", updated: Date.now() - 60000,
    summary: {
      "7d": { users: 54, newUsers: 50, sessions: 112, engagedSessions: 87, pageviews: 1066, avgDuration: 317 },
      prev7d: { users: 39, newUsers: 39, sessions: 73, engagedSessions: 44, pageviews: 1144, avgDuration: 838 },
      "30d": { users: 89, newUsers: 89, sessions: 185, engagedSessions: 131, pageviews: 2210, avgDuration: 522 },
    },
    days: [{ day: utcDay(0), users: 18, newUsers: 12, sessions: 30, engagedSessions: 24, pageviews: 240, avgDuration: 300 }],
    sources: { "30d": [{ channel: "Direct", sourceMedium: "(direct) / (none)", users: 74, sessions: 161, engagedSessions: 115 }], "90d": [] },
    pages: { "30d": [{ path: "/", users: 48, pageviews: 295, sessions: 98, engagedSessions: 87, avgDuration: 318 }, { path: "/admin/activity", users: 7, pageviews: 195, sessions: 48, engagedSessions: 41, avgDuration: 212 }], "90d": [] },
    countries: { "30d": [{ country: "UA", users: 80, sessions: 170 }], "90d": [] },
    devices: { "30d": [{ device: "mobile", users: 60, sessions: 120 }], "90d": [] },
    clicks: { "30d": [], "90d": [] },
  })

  it("shows KPI strip, feature analytics, GA4 site traffic (filtering /admin by default) and filterable container logs", async () => {
    const base = routes()
    mockApi((path) => {
      if (path === "/api/bot") return richBot()
      if (path === "/api/bot/website") return richSite()
      if (path.startsWith("/api/bot/logs")) return {
        uuid: "bot", status: "running:healthy",
        logs: "2026-11-24T11:05:36Z 2026-11-24 11:05:36,658 INFO  io.ligasbot.Workers - Ranking refreshed: 2882 players, 0 alerts queued\n2026-11-24T11:06:32Z 2026-11-24 11:06:32,420 WARN  io.ligasbot.WebApp - Ligas HTTP 404",
        uptime: { uuid: "bot", url: "https://tt.smashyapps.com", lastCheck: Date.now(), ok: true, status: 200, error: "", certDays: 60, checks: 720, succeeded: 720, successPct: 100, medianMs: 42 },
        health: { uuid: "bot", samples: 100, healthy: 100, updated: Date.now() },
        errors24h: 0, incidents: [],
        operations: [{ id: "op1", uuid: "bot", action: "restart", at: Date.now() - 3600000, updated: Date.now(), status: "healthy", detail: "Resource is healthy" }],
        audits: [{ id: 1, at: Date.now() - 1800000, actor: "taras", target: "claim:5", action: "approve", outcome: "accepted" }],
      }
      return base(path)
    })

    const user = userEvent.setup()
    await renderApp("#tennis")
    await waitFor(() => expect(document.querySelector(".bot-kpi-strip")).toHaveTextContent(/Website · 7 days.*54/))
    expect(document.querySelector(".bot-kpi-strip")).toHaveTextContent(/Interactions · 7d.*1,914/)
    expect(screen.getByRole("link", { name: "Top Player" })).toHaveAttribute("href", "https://tt.smashyapps.com/player/2vq5vux")

    await user.click(screen.getByRole("tab", { name: /Analytics/ }))
    await waitFor(() => expect(document.querySelector(".bot-analytics-tab")).toHaveTextContent(/4,233 total tracked actions/))
    expect(document.querySelector(".bot-ga-analytics")).toHaveTextContent(/Ukraine/)
    // /admin pages are hidden by default until toggled off.
    expect(document.querySelector(".bot-ga-analytics")).not.toHaveTextContent("/admin/activity")

    await user.click(screen.getByRole("tab", { name: /Logs/ }))
    await waitFor(() => expect(document.querySelector(".bot-logs-tab")).toHaveTextContent(/Ranking refreshed: 2882 players/))
    expect(document.querySelector(".bot-logs-tab")).toHaveTextContent(/claim:5/)
    await user.click(screen.getByRole("radio", { name: /Warnings/ }))
    expect(document.querySelector(".bot-logs-tab")).toHaveTextContent("Ligas HTTP 404")
    expect(document.querySelectorAll('[data-log-level="info"]')).toHaveLength(0)
  })
})
