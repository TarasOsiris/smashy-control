import type { Bot } from "./queries"
import type { Uptime, WebsiteData } from "./insights"

export type BotHealth = { uuid: string; samples: number; healthy: number; updated: number }
export type BotIncident = { id: number; uuid: string; at: number; resolved: number; detail: string }
export type BotOperation = { id: string; uuid: string; action: string; at: number; updated: number; status: string; detail: string }
export type BotAudit = { id: number; at: number; actor: string; target: string; action: string; outcome: string }
export type BotLogsData = {
  uuid: string; status: string; logs: string
  uptime: Uptime | null; health: BotHealth | null; errors24h: number
  incidents: BotIncident[]; operations: BotOperation[]; audits: BotAudit[]
}
export type BotWebsiteData = Omit<WebsiteData, "appId"> & { site: string }

export type UsageChannel = "web" | "buttons" | "commands" | "other"
export type UsageRow = { event: string; label: string; channel: UsageChannel; count: number; share: number }
export type ChannelTotals = { channel: UsageChannel; label: string; count: number; share: number; events: number }

const EVENT_LABELS: Record<string, string> = {
  "web:home": "Home", "web:player": "Player profile", "web:tournament": "Tournament page",
  "web:compare": "Compare players", "web:tournaments": "Tournaments list", "web:top": "Top rankings",
  "web:matches": "Matches", "web:miniapp": "Telegram Mini App", "web:calc": "Rating calculator",
  "web:leagues": "Leagues", "web:search": "Search", "web:login": "Sign in",
  "web:history": "Rating history", "web:videos": "Videos", "web:sub": "Subscribe (web)",
  "web:clubs": "Clubs list", "web:movers": "Rating movers", "web:story": "Player story",
  "web:find": "Find player", "web:equipment": "Equipment", "web:teams": "Teams",
  "web:club": "Club page", "web:me": "My profile (web)", "web:unsub": "Unsubscribe (web)",
  "web:settings": "Settings",
  "btn:p": "Player card", "btn:m": "Matches", "btn:cw": "Compare / Watch", "btn:h": "History",
  "btn:me": "My profile", "btn:g": "Groups / Graph", "btn:menu": "Main menu", "btn:v": "Videos",
  "btn:sub": "Subscribe", "btn:unsub": "Unsubscribe", "btn:s": "Search", "btn:t": "Tournaments",
  "btn:c": "Compare",
  "cmd:/start": "/start", "cmd:/search": "/search", "cmd:/me": "/me", "cmd:/compare": "/compare",
  "cmd:/cancel": "/cancel", "cmd:/subscriptions": "/subscriptions",
  deeplink: "Deep link", text: "Text message / search", inline: "Inline query", "write-access": "Write access grant",
}

const CHANNEL_LABELS: Record<UsageChannel, string> = {
  web: "Web & Mini App", buttons: "Telegram buttons", commands: "Bot commands", other: "Deep links & text",
}

export function eventChannel(event: string): UsageChannel {
  if (event.startsWith("web:")) return "web"
  if (event.startsWith("btn:")) return "buttons"
  if (event.startsWith("cmd:")) return "commands"
  return "other"
}

export function eventLabel(event: string): string {
  if (EVENT_LABELS[event]) return EVENT_LABELS[event]
  if (event.startsWith("web:")) return event.slice(4).replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase())
  if (event.startsWith("cmd:")) return event.slice(4)
  if (event.startsWith("btn:")) return `Button: ${event.slice(4)}`
  return event
}

/** Categorize and rank every bot usage event with channel totals and percentages. */
export function classifyUsage(usage: { event: string; count: number }[] = []) {
  const sorted = [...usage].sort((a, b) => b.count - a.count)
  const total = sorted.reduce((n, u) => n + u.count, 0)
  const rows: UsageRow[] = sorted.map((u) => ({
    event: u.event, label: eventLabel(u.event), channel: eventChannel(u.event),
    count: u.count, share: total > 0 ? u.count / total : 0,
  }))
  const order: UsageChannel[] = ["web", "buttons", "commands", "other"]
  const channels: ChannelTotals[] = order.map((channel) => {
    const items = rows.filter((r) => r.channel === channel)
    const count = items.reduce((n, r) => n + r.count, 0)
    return { channel, label: CHANNEL_LABELS[channel], count, share: total > 0 ? count / total : 0, events: items.length }
  })
  return { rows, channels, total }
}

/** Derived audience, stickiness, subscription adoption and 7-day activity metrics for the bot. */
export function botMetrics(b: Bot) {
  const s = b.stats
  const chats = s.chats || 0, active1d = s.active1d || 0, active7d = s.active7d || 0, active30d = s.active30d ?? 0
  const subscribed = s.subscribedChats || 0, subs = s.subscriptions || 0, linked = s.linkedChats || 0
  const days = b.dailyUsage ?? []
  const interactions7d = days.reduce((n, d) => n + d.count, 0)
  const avgDaily = days.length ? Math.round(interactions7d / days.length) : 0
  const peakDay = days.reduce<{ day: string; count: number } | null>((best, d) => (!best || d.count > best.count ? d : best), null)
  const half = Math.floor(days.length / 2)
  const earlyAvg = half > 0 ? days.slice(0, half).reduce((n, d) => n + d.count, 0) / half : 0
  const lateAvg = half > 0 ? days.slice(-half).reduce((n, d) => n + d.count, 0) / half : 0
  const trendPct = earlyAvg >= 10 ? (lateAvg - earlyAvg) / earlyAvg : null
  return {
    dauWau: active7d > 0 ? active1d / active7d : null,
    wauMau: active30d > 0 ? active7d / active30d : null,
    subRate: chats > 0 ? subscribed / chats : null,
    subsPerChat: subscribed > 0 ? subs / subscribed : null,
    verifiedRate: chats > 0 ? linked / chats : null,
    interactions7d, avgDaily, peakDay, trendPct,
  }
}

export type LogLevel = "error" | "warn" | "info" | "debug" | "other"
export type ParsedLogLine = {
  id: number; at: number | null; level: LogLevel; logger: string; message: string; isRefresh: boolean; raw: string
}

const DOCKER_TS = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) (.*)$/
const LOGBACK = /^(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}[,.]\d{3})\s+(ERROR|FATAL|WARN|WARNING|INFO|DEBUG|TRACE)\s+([^\s-]+)\s+-\s+(.*)$/i

function normalizeLevel(raw: string): LogLevel {
  const up = raw.toUpperCase()
  if (up === "ERROR" || up === "FATAL") return "error"
  if (up === "WARN" || up === "WARNING") return "warn"
  if (up === "INFO") return "info"
  if (up === "DEBUG" || up === "TRACE") return "debug"
  return "other"
}

/** Parse Docker + SLF4J/Logback container logs into structured entries, folding stack trace continuation lines. */
export function parseBotLogs(raw: string) {
  const lines = String(raw || "").split("\n").filter((l) => l.trim().length > 0)
  const entries: ParsedLogLine[] = []
  for (const line of lines) {
    let at: number | null = null, body = line
    const d = DOCKER_TS.exec(line)
    if (d) { const parsed = Date.parse(d[1]); if (!Number.isNaN(parsed)) at = parsed; body = d[2] }
    const m = LOGBACK.exec(body)
    if (m) {
      const level = normalizeLevel(m[2])
      const logger = m[3].includes(".") ? m[3].split(".").at(-1)! : m[3]
      const message = m[4]
      if (at === null) { const p = Date.parse(m[1].replace(" ", "T").replace(",", ".") + "Z"); if (!Number.isNaN(p)) at = p }
      entries.push({ id: entries.length, at, level, logger, message, isRefresh: /Ranking refreshed:/i.test(message), raw: line })
    } else if (entries.length > 0 && (/^\s+at\s+/.test(body) || /^Caused by:/i.test(body) || /^\s+\.\.\.\s+\d+\s+more/.test(body))) {
      const prev = entries[entries.length - 1]
      prev.message += `\n${body}`
      prev.raw += `\n${line}`
    } else {
      const level: LogLevel = /\b(error|exception|fatal)\b/i.test(body) ? "error" : /\bwarn(ing)?\b/i.test(body) ? "warn" : "other"
      entries.push({ id: entries.length, at, level, logger: "", message: body, isRefresh: /Ranking refreshed:/i.test(body), raw: line })
    }
  }
  const counts = { total: entries.length, error: 0, warn: 0, info: 0, refresh: 0 }
  const loggerSet = new Set<string>()
  for (const e of entries) {
    if (e.level === "error") counts.error++
    else if (e.level === "warn") counts.warn++
    else if (e.level === "info") counts.info++
    if (e.isRefresh) counts.refresh++
    if (e.logger) loggerSet.add(e.logger)
  }
  return { entries, counts, loggers: [...loggerSet].sort() }
}
