import { useMemo, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Activity, AlertTriangle, BadgeCheck, BarChart3, Bell, Bug, CalendarDays, Check, CircleAlert, Clock, Compass, Copy, DatabaseBackup, Download, ExternalLink, Eye, FileText, Globe, HeartPulse, History, Laptop, LayoutDashboard, MessageSquare, MessageSquareReply, MessagesSquare, MousePointerClick, RefreshCw, ScrollText, Search, Send, ShieldCheck, Smartphone, Star, Tablet, Tag, Terminal, TrendingUp, Trophy, UserCheck, Users, type LucideIcon,
} from "lucide-react"
import { api, download } from "@/lib/api"
import { botMetrics, classifyUsage, parseBotLogs, type BotWebsiteData, type LogLevel, type UsageChannel } from "@/lib/bot"
import { clock, dateTime, dayLabel, number, plural, relative, time } from "@/lib/format"
import { utcDay } from "@/lib/customers"
import { formatDuration, websiteDays, withoutAutomated, type WebsiteRange, type WebsiteSource } from "@/lib/insights"
import { useBot, useBotLogs, useBotWebsite, type Bot } from "@/lib/queries"
import { href, navigate, useParam, useRoute } from "@/lib/router"
import { cn } from "@/lib/utils"
import { relativeChange } from "@/lib/versions"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useConfirm } from "@/components/confirm"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { TrendLine } from "@/components/trend-line"
import { ChangeTag } from "@/pages/apps/versions"
import { CountryLabel, useRealVisits } from "@/pages/apps/website"

const SENTRY_BOT_URL = "https://nineva-studios.sentry.io/issues/?project=4512413038936064"
const BOT_SITE = "https://tt.smashyapps.com"
const TABS = ["overview", "analytics", "logs", "claims", "profiles", "feedback"] as const
const RANGES = ["30d", "90d"] as const
const CHANNEL_COLORS: Record<UsageChannel, string> = {
  web: "bg-sky-500", buttons: "bg-emerald-500", commands: "bg-violet-500", other: "bg-amber-500",
}
const CHANNEL_BADGE: Record<UsageChannel, string> = {
  web: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  buttons: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  commands: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  other: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
}
const DEVICE_ICON: Record<string, LucideIcon> = { desktop: Laptop, mobile: Smartphone, tablet: Tablet }

function Section({ title, icon: Icon, description, action, children, className }: { title: string; icon: LucideIcon; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  )
}

function RankedBars({ rows, empty = "No data to show." }: { rows: { key: string; label: ReactNode; value: number; figure: ReactNode; tone?: string }[]; empty?: string }) {
  if (!rows.length) return <p className="py-4 text-center text-xs text-muted-foreground">{empty}</p>
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 truncate">{r.label}</span>
          <span className="text-right text-xs tabular-nums text-muted-foreground">{r.figure}</span>
          <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", r.tone ?? "bg-viz-1")} style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

function KpiCard({ label, value, note, icon: Icon, spark, change, delta, href: link, tone }: {
  label: string; value: ReactNode; note?: ReactNode; icon: LucideIcon; spark?: number[]; change?: number | null; delta?: number | null; href?: string; tone?: "good" | "warn" | "bad"
}) {
  const toneClass = tone === "good" ? "text-emerald-700 dark:text-emerald-300" : tone === "warn" ? "text-amber-700 dark:text-amber-300" : tone === "bad" ? "text-destructive" : ""
  const inner = (
    <>
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className={cn("size-3.5 shrink-0", toneClass)} aria-hidden /><span className="truncate">{label}</span></dt>
      <dd className="mt-0.5 flex items-end justify-between gap-2">
        <span className={cn("text-lg font-semibold tabular-nums", toneClass)}>{value}</span>
        {spark && spark.length > 1 && <TrendLine values={spark} className="mb-1" />}
      </dd>
      {(change != null || delta != null || note) && (
        <dd className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          {(change != null || delta != null) && <ChangeTag change={change} delta={delta} format="number" />}
          {note && <span className="truncate">{note}</span>}
        </dd>
      )}
    </>
  )
  const cls = "rounded-lg border bg-card px-3 py-2"
  return link ? <a href={link} className={cn(cls, "block transition-colors hover:border-foreground/20 hover:bg-muted/40")}>{inner}</a> : <div className={cls}>{inner}</div>
}

/** Interactive 7-day bot interactions bar chart with hover and arrow-key readout. */
function DailyInteractionsChart({ days, avgDaily, peakDay }: { days: { day: string; count: number }[]; avgDaily: number; peakDay: { day: string; count: number } | null }) {
  const [at, setAt] = useState<number | null>(null)
  if (!days.length || !days.some((d) => d.count)) return <p className="py-6 text-center text-sm text-muted-foreground">No activity recorded this week.</p>
  const max = Math.max(1, ...days.map((d) => d.count))
  const shown = at === null ? null : days[at]
  const move = (delta: number) => setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + delta)))
  return (
    <div className="bot-daily-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50" tabIndex={0} role="group" aria-label={`Daily interactions: ${days.map((d) => `${d.day}: ${d.count}`).join(", ")}`}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
      onFocus={() => setAt((i) => i ?? days.length - 1)} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
      <div className="flex h-44 items-end gap-2 border-b border-border pb-1">
        {days.map((d, i) => {
          const isPeak = peakDay && d.day === peakDay.day && d.count > 0
          return (
            <div key={d.day} className={cn("flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-t px-1 pt-2 transition-colors", at === i && "bg-muted/60")} onPointerEnter={() => setAt(i)}>
              <span className={cn("text-xs tabular-nums", isPeak ? "font-semibold text-foreground" : "text-muted-foreground")}>{number(d.count)}</span>
              <div className="flex h-28 w-full items-end">
                <div className={cn("w-full rounded-t bg-viz-1 transition-opacity", isPeak && "bg-primary", at !== null && at !== i && "opacity-60")} style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : 0 }} />
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-2 text-center text-xs text-muted-foreground">
        {days.map((d) => <span key={d.day} className="flex-1 tabular-nums">{d.day.slice(5)}</span>)}
      </div>
      {shown && (
        <div className="chart-readout pointer-events-none absolute top-2 z-10 w-52 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
          style={at! > days.length / 2 ? { right: "4%" } : { left: "4%" }}>
          <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{dayLabel(shown.day)}</div>
          <div className="mt-1"><b className="font-semibold tabular-nums">{number(shown.count)}</b> <span className="text-muted-foreground">interactions</span></div>
          {avgDaily > 0 && <div className="mt-0.5 text-muted-foreground">{shown.count >= avgDaily ? "+" : ""}{Math.round(((shown.count - avgDaily) / avgDaily) * 100)}% vs 7d avg ({number(avgDaily)}/day)</div>}
        </div>
      )}
    </div>
  )
}

/** Interactive GA4 daily visitors bar chart for tt.smashyapps.com. */
function SiteTrafficChart({ days, range, onRange }: { days: BotWebsiteData["days"]; range: WebsiteRange; onRange: (r: WebsiteRange) => void }) {
  const [at, setAt] = useState<number | null>(null)
  const count = range === "90d" ? 90 : 30
  const series = useMemo(() => websiteDays(days, count), [days, count])
  const max = Math.max(1, ...series.map((d) => d.users))
  const shown = at === null ? null : series[at]
  const totalSessions = series.reduce((n, d) => n + d.sessions, 0)
  const totalViews = series.reduce((n, d) => n + d.pageviews, 0)
  const move = (delta: number) => setAt((i) => Math.min(series.length - 1, Math.max(0, (i ?? series.length - 1) + delta)))
  return (
    <Section title="Website daily visitors (GA4)" icon={Globe} description={`${number(totalSessions)} sessions · ${number(totalViews)} page views on tt.smashyapps.com (${range})`}
      action={<ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => { if (v) { onRange(v as WebsiteRange); setAt(null) } }} aria-label="Website range">{RANGES.map((r) => <ToggleGroupItem key={r} value={r}>{r}</ToggleGroupItem>)}</ToggleGroup>}>
      <div className="site-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50" tabIndex={0} role="group" aria-label={`Website visitors per day, last ${count} days`}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
        onFocus={() => setAt((i) => i ?? series.length - 1)} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground"><span>{number(max)}</span></div>
        <div className={cn("flex h-36 items-end border-b border-border", count > 60 ? "gap-px" : "gap-[2px]")}>
          {series.map((d, i) => (
            <div key={d.day} className={cn("flex h-full flex-1 items-end justify-center", at === i && "bg-muted/70")} onPointerEnter={() => setAt(i)}>
              <div className={cn("w-full max-w-6 rounded-t-[4px] bg-viz-1 transition-opacity", at !== null && at !== i && "opacity-60")} style={{ height: d.users ? `${Math.max(3, (d.users / max) * 100)}%` : 0 }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{dayLabel(series[0].day)}</span><span>{dayLabel(series.at(-1)!.day, utcDay(Date.now()))}</span></div>
        {shown && (
          <div className="chart-readout pointer-events-none absolute top-5 z-10 w-56 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
            style={at! > series.length / 2 ? { right: `${100 - ((at! + 0.5) / series.length) * 100}%` } : { left: `${((at! + 0.5) / series.length) * 100}%` }}>
            <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{dayLabel(shown.day)}</div>
            <div className="mt-1"><b className="font-semibold tabular-nums">{number(shown.users)}</b> <span className="text-muted-foreground">visitors ({number(shown.newUsers)} new)</span></div>
            <div className="mt-0.5 text-muted-foreground">{number(shown.sessions)} sessions · {number(shown.pageviews)} views</div>
            {shown.sessions > 0 && <div className="mt-0.5 text-muted-foreground">{Math.round((shown.engagedSessions / shown.sessions) * 100)}% engaged · {formatDuration(shown.avgDuration)} avg</div>}
          </div>
        )}
      </div>
    </Section>
  )
}

function groupChannels(sources: WebsiteSource[]) {
  const by = new Map<string, { channel: string; users: number; sessions: number; engagedSessions: number }>()
  for (const s of sources) {
    const key = s.channel || "Unassigned"
    const row = by.get(key) ?? { channel: key, users: 0, sessions: 0, engagedSessions: 0 }
    row.users += s.users; row.sessions += s.sessions; row.engagedSessions += s.engagedSessions
    by.set(key, row)
  }
  return [...by.values()].sort((a, b) => b.sessions - a.sessions)
}

function AnalyticsTab({ b, siteQuery }: { b: Bot; siteQuery: ReturnType<typeof useBotWebsite> }) {
  const [channel, setChannel] = useState<"all" | UsageChannel>("all")
  const [query, setQuery] = useState("")
  const [range, setRange] = useParam<WebsiteRange>("range", "30d", RANGES)
  const { site, note: automatedNote } = useRealVisits(siteQuery.data, range)
  const [sourceMode, setSourceMode] = useState<"channel" | "source">("channel")
  const [hideAdminPages, setHideAdminPages] = useState(true)
  const classified = useMemo(() => classifyUsage(b.usage), [b.usage])
  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase()
    return classified.rows.filter((r) => (channel === "all" || r.channel === channel) && (!q || r.event.toLowerCase().includes(q) || r.label.toLowerCase().includes(q)))
  }, [classified.rows, channel, query])
  const period = site?.updated ? (site.summary?.[range] ?? site.summary?.["30d"]) : undefined
  const week = site?.summary?.["7d"], prev = site?.summary?.prev7d
  const sources = site?.sources?.[range] ?? []
  const rawPages = site?.pages?.[range] ?? []
  const pages = hideAdminPages ? rawPages.filter((p) => !p.path.startsWith("/admin")) : rawPages
  const countries = site?.countries?.[range] ?? []
  const devices = site?.devices?.[range] ?? []
  const clicks = site?.clicks?.[range] ?? []
  const deviceTotal = devices.reduce((n, d) => n + d.users, 0)
  const gaLink = site?.propertyId ? `https://analytics.google.com/analytics/web/#/p${encodeURIComponent(site.propertyId)}/reports/intelligenthome` : null
  return (
    <div className="bot-analytics-tab grid grid-cols-[minmax(0,1fr)] gap-5">
      <Section title="Bot & Web Feature Usage" icon={BarChart3} description={`${number(classified.total)} total tracked actions across ${classified.rows.length} event types`}>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {classified.channels.map((c) => (
            <button key={c.channel} type="button" onClick={() => setChannel((cur) => (cur === c.channel ? "all" : c.channel))}
              className={cn("rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/40", channel === c.channel && "border-primary bg-muted/40")}>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-2 rounded-full", CHANNEL_COLORS[c.channel])} />{c.label}</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-lg font-semibold tabular-nums">{number(c.count)}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{Math.round(c.share * 100)}%</span>
              </div>
              <div className="text-[11px] text-muted-foreground">{plural(c.events, "event")}</div>
            </button>
          ))}
        </div>
        {classified.total > 0 && (
          <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-label="Channel share bar">
            {classified.channels.filter((c) => c.count > 0).map((c) => (
              <div key={c.channel} title={`${c.label}: ${number(c.count)} (${Math.round(c.share * 100)}%)`} className={cn("h-full", CHANNEL_COLORS[c.channel])} style={{ width: `${c.share * 100}%` }} />
            ))}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={channel} onValueChange={(v) => v && setChannel(v as typeof channel)} aria-label="Filter channel" className="max-w-full flex-wrap">
            <ToggleGroupItem value="all">All ({classified.rows.length})</ToggleGroupItem>
            <ToggleGroupItem value="web">Web</ToggleGroupItem>
            <ToggleGroupItem value="buttons">Buttons</ToggleGroupItem>
            <ToggleGroupItem value="commands">Commands</ToggleGroupItem>
            <ToggleGroupItem value="other">Other</ToggleGroupItem>
          </ToggleGroup>
          <div className="relative ml-auto min-w-44 flex-1 sm:max-w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter events…" aria-label="Filter usage events" className="h-8 pl-8 text-xs" />
          </div>
        </div>
        <RankedBars empty="No matching usage events." rows={filteredEvents.map((r) => ({
          key: r.event,
          label: (
            <span className="inline-flex items-center gap-2">
              <span className="font-medium">{r.label}</span>
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">{r.event}</code>
              <span className={cn("hidden rounded px-1.5 py-0.5 text-[10px] font-medium sm:inline", CHANNEL_BADGE[r.channel])}>{r.channel}</span>
            </span>
          ),
          value: r.count,
          figure: `${number(r.count)} · ${r.share >= 0.01 ? `${Math.round(r.share * 100)}%` : `${(r.share * 100).toFixed(1)}%`}`,
          tone: CHANNEL_COLORS[r.channel],
        }))} />
      </Section>

      {site?.updated && period ? (
        <div className="bot-ga-analytics grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <a href={BOT_SITE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"><Globe className="size-3.5 text-muted-foreground" />tt.smashyapps.com</a>
              <span>GA4 property <span className="tabular-nums">{site.propertyId}</span></span>
              <span>Updated {relative(site.updated)}</span>
            </span>
            {gaLink && <Button asChild variant="outline" size="sm"><a href={gaLink} target="_blank" rel="noopener noreferrer">Open in Google Analytics<ExternalLink /></a></Button>}
          </div>
          {automatedNote}
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <KpiCard icon={Users} label={`Site visitors (${range})`} value={number(period.users)}
              change={week && prev ? relativeChange(week.users, prev.users, "number") : null}
              delta={week && prev ? week.users - prev.users : null}
              note={week && prev ? "7d vs prior" : `${number(period.newUsers)} new`} />
            <KpiCard icon={MousePointerClick} label={`Sessions (${range})`} value={number(period.sessions)}
              note={period.sessions > 0 ? `${Math.round((period.engagedSessions / period.sessions) * 100)}% engaged (${number(period.engagedSessions)})` : "—"} />
            <KpiCard icon={Eye} label={`Page views (${range})`} value={number(period.pageviews)}
              note={period.sessions > 0 ? `${(period.pageviews / period.sessions).toFixed(1)} views / session` : "—"} />
            <KpiCard icon={Clock} label="Avg. session" value={formatDuration(period.avgDuration)} note={`${number(period.newUsers)} new visitors`} />
          </dl>
          <SiteTrafficChart days={site.days ?? []} range={range} onRange={setRange} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Section title="Traffic sources" icon={Compass} description={`How people find tt.smashyapps.com (${range})`}
              action={<ToggleGroup type="single" variant="outline" size="sm" value={sourceMode} onValueChange={(v) => v && setSourceMode(v as typeof sourceMode)} aria-label="Source view">
                <ToggleGroupItem value="channel">Channel</ToggleGroupItem>
                <ToggleGroupItem value="source">Source / medium</ToggleGroupItem>
              </ToggleGroup>}>
              <RankedBars rows={sourceMode === "channel"
                ? groupChannels(sources).slice(0, 12).map((c) => ({ key: c.channel, label: c.channel, value: c.sessions, figure: `${number(c.sessions)} · ${c.sessions > 0 ? Math.round((c.engagedSessions / c.sessions) * 100) : 0}% eng` }))
                : sources.slice(0, 12).map((s) => ({ key: `${s.channel}:${s.sourceMedium}`, label: <span title={s.sourceMedium}>{s.sourceMedium || s.channel}</span>, value: s.sessions, figure: `${number(s.sessions)} · ${number(s.users)} users` }))} />
            </Section>
            <Section title="Top pages" icon={FileText} description={`Most visited pages on tt.smashyapps.com (${range})`}
              action={<Label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><Switch checked={hideAdminPages} onCheckedChange={setHideAdminPages} />Hide /admin</Label>}>
              <RankedBars rows={pages.slice(0, 14).map((p) => ({
                key: p.path,
                // Anyone can send a path to Google Analytics, and it can be "(not set)": without the slash the link would open another host.
                label: p.path.startsWith("/") ? <a href={`${BOT_SITE}${p.path}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs hover:underline" title={p.path}>{p.path}</a> : <span className="font-mono text-xs" title={p.path}>{p.path}</span>,
                value: p.pageviews,
                figure: `${number(p.pageviews)} views · ${number(p.users)} users`,
              }))} />
            </Section>
            <Section title="Countries" icon={Globe} description={`Top visitor countries (${range})`}>
              <RankedBars rows={countries.slice(0, 10).map((c) => ({
                key: c.country,
                label: <CountryLabel row={c} />,
                value: c.users, figure: `${number(c.users)} visitors · ${number(c.sessions)} sessions`,
              }))} />
            </Section>
            <Section title="Devices & outbound links" icon={Laptop} description={`Devices and clicked external links (${range})`}>
              {devices.length > 0 && (
                <div className="mb-4 grid grid-cols-3 gap-2">
                  {devices.slice(0, 3).map((d) => {
                    const Icon = DEVICE_ICON[d.device] ?? Laptop
                    const pct = deviceTotal > 0 ? Math.round((d.users / deviceTotal) * 100) : 0
                    return (
                      <div key={d.device} className="rounded-md border bg-muted/20 px-2.5 py-2">
                        <div className="flex items-center gap-1.5 text-xs capitalize text-muted-foreground"><Icon className="size-3.5" />{d.device}</div>
                        <div className="mt-0.5 text-base font-semibold tabular-nums">{pct}%</div>
                        <div className="text-[11px] tabular-nums text-muted-foreground">{number(d.users)} users</div>
                      </div>
                    )
                  })}
                </div>
              )}
              <RankedBars rows={clicks.slice(0, 10).map((c) => ({
                key: c.url,
                label: <a href={c.url} target="_blank" rel="noopener noreferrer" className="truncate text-xs hover:underline" title={c.url}>{c.url.replace(/^https?:\/\//, "")}</a>,
                value: c.clicks, figure: `${number(c.clicks)} clicks · ${number(c.users)} users`,
              }))} />
            </Section>
          </div>
        </div>
      ) : !siteQuery.data ? (
        siteQuery.error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{siteQuery.error.message}</AlertDescription></Alert> : <Skeleton className="h-64 rounded-xl" />
      ) : (
        <Empty className="border"><EmptyHeader><EmptyTitle>Website analytics waiting for first GA4 sync</EmptyTitle>
          <EmptyDescription>GA4 traffic for tt.smashyapps.com arrives automatically with the hourly website import.</EmptyDescription></EmptyHeader></Empty>
      )}
    </div>
  )
}

const LEVEL_STYLES: Record<LogLevel, string> = {
  error: "bg-destructive/15 text-destructive border-destructive/30",
  warn: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  info: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20",
  debug: "bg-muted text-muted-foreground border-border",
  other: "bg-muted text-muted-foreground border-border",
}

function LogsTab({ logsQuery, live, setLive }: { logsQuery: ReturnType<typeof useBotLogs>; live: boolean; setLive: (v: boolean) => void }) {
  const toast = useToast()
  const [level, setLevel] = useState<"all" | "error" | "warn" | "refresh" | "info">("all")
  const [logger, setLogger] = useState("all")
  const [search, setSearch] = useState("")
  const [rawView, setRawView] = useState(false)
  const [newestFirst, setNewestFirst] = useState(true)
  const data = logsQuery.data
  const parsed = useMemo(() => parseBotLogs(data?.logs ?? ""), [data?.logs])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = parsed.entries.filter((e) => {
      if (level === "error" && e.level !== "error") return false
      if (level === "warn" && e.level !== "warn") return false
      if (level === "refresh" && !e.isRefresh) return false
      if (level === "info" && e.level !== "info") return false
      if (logger !== "all" && e.logger !== logger) return false
      if (q && !e.message.toLowerCase().includes(q) && !e.logger.toLowerCase().includes(q)) return false
      return true
    })
    return newestFirst ? [...list].reverse() : list
  }, [parsed.entries, level, logger, search, newestFirst])
  const copyLogs = async () => {
    try { await navigator.clipboard.writeText(filtered.map((e) => e.raw).join("\n")); toast(`Copied ${plural(filtered.length, "log line")}.`) }
    catch { toast("Couldn’t copy logs.", true) }
  }
  if (!data && logsQuery.isPending) return <Skeleton className="h-72 rounded-xl" />
  if (!data && logsQuery.error) return <Alert variant="destructive"><CircleAlert /><AlertDescription>{logsQuery.error.message}</AlertDescription></Alert>
  return (
    <div className="bot-logs-tab grid grid-cols-[minmax(0,1fr)] gap-5">
      {logsQuery.error && <Alert variant="destructive"><CircleAlert /><AlertDescription>Couldn’t refresh the logs; showing the last data. {logsQuery.error.message}</AlertDescription></Alert>}
      <Section title="Live Container Logs" icon={Terminal}
        description={`Latest ${number(parsed.counts.total)} entries from ranking-bot (${parsed.counts.error} errors · ${parsed.counts.warn} warnings · ${parsed.counts.refresh} ranking refreshes)`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground"><Switch checked={live} onCheckedChange={setLive} />Auto (10s)</Label>
            <Button variant="outline" size="sm" disabled={logsQuery.isFetching} onClick={() => void logsQuery.refetch()}><RefreshCw className={cn(logsQuery.isFetching && "animate-spin")} />Refresh</Button>
            <Button variant="outline" size="sm" onClick={() => void copyLogs()}><Copy />Copy</Button>
            {data?.uuid && <Button asChild variant="outline" size="sm"><a href={href("projects", { open: data.uuid })}>Coolify drawer</a></Button>}
          </div>
        }>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={level} onValueChange={(v) => v && setLevel(v as typeof level)} aria-label="Log level" className="max-w-full flex-wrap">
            <ToggleGroupItem value="all">All {parsed.counts.total}</ToggleGroupItem>
            <ToggleGroupItem value="error" className={cn(parsed.counts.error > 0 && "text-destructive")}>Errors {parsed.counts.error}</ToggleGroupItem>
            <ToggleGroupItem value="warn" className={cn(parsed.counts.warn > 0 && "text-amber-700 dark:text-amber-300")}>Warnings {parsed.counts.warn}</ToggleGroupItem>
            <ToggleGroupItem value="refresh">Refreshes {parsed.counts.refresh}</ToggleGroupItem>
            <ToggleGroupItem value="info">Info {parsed.counts.info}</ToggleGroupItem>
          </ToggleGroup>
          {parsed.loggers.length > 0 && (
            <Select value={logger} onValueChange={setLogger}>
              <SelectTrigger size="sm" className="w-40 text-xs" aria-label="Filter logger"><SelectValue placeholder="All loggers" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All components</SelectItem>
                {parsed.loggers.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="relative min-w-44 flex-1 sm:max-w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search logs…" aria-label="Search container logs" className="h-8 pl-8 text-xs" />
          </div>
          <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
            <Label className="flex items-center gap-1.5 font-normal"><Switch checked={newestFirst} onCheckedChange={setNewestFirst} />Newest first</Label>
            <Label className="flex items-center gap-1.5 font-normal"><Switch checked={rawView} onCheckedChange={setRawView} />Raw</Label>
          </div>
        </div>
        {filtered.length ? (
          rawView ? (
            <pre className="max-h-[32rem] overflow-auto rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{filtered.map((e) => e.raw).join("\n")}</pre>
          ) : (
            <div className="max-h-[32rem] divide-y overflow-auto rounded-md border font-mono text-xs">
              {filtered.map((e) => (
                <div key={e.id} data-log-level={e.level} className={cn("flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-baseline sm:gap-2.5",
                  e.level === "error" && "bg-destructive/[0.06]", e.level === "warn" && "bg-amber-500/[0.06]", e.isRefresh && "bg-emerald-500/[0.04]")}>
                  <span className="shrink-0 tabular-nums text-muted-foreground" title={e.at ? dateTime(e.at) : undefined}>{e.at ? clock(e.at) : "—"}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className={cn("inline-flex rounded border px-1.5 py-px text-[10px] font-semibold uppercase", LEVEL_STYLES[e.level])}>{e.level}</span>
                    {e.logger && <span className="rounded bg-muted px-1.5 py-px text-[11px] text-foreground/80">{e.logger}</span>}
                    {e.isRefresh && <span className="rounded bg-emerald-500/15 px-1.5 py-px text-[10px] font-medium text-emerald-700 dark:text-emerald-300">refresh</span>}
                  </span>
                  <span className="min-w-0 flex-1 break-words whitespace-pre-wrap leading-relaxed text-foreground">{e.message}</span>
                </div>
              ))}
            </div>
          )
        ) : (
          <p className="rounded-md border py-8 text-center text-sm text-muted-foreground">No log lines match the current filter.</p>
        )}
      </Section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Section title="Operations & Incidents" icon={History} description="Coolify deployments, restarts and uptime incidents for this service">
          {(data?.incidents?.length ?? 0) > 0 && (
            <div className="mb-3 space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">Incidents</h3>
              {data!.incidents.slice(0, 8).map((inc) => (
                <div key={inc.id} className={cn("flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs", !inc.resolved && "border-destructive/40 bg-destructive/5")}>
                  <span className="min-w-0">{inc.detail}</span>
                  <span className="shrink-0 text-muted-foreground">{inc.resolved ? `Resolved ${relative(inc.resolved)}` : "Open"}</span>
                </div>
              ))}
            </div>
          )}
          {(data?.operations?.length ?? 0) > 0 ? (
            <ul className="divide-y text-xs">
              {data!.operations.slice(0, 12).map((op) => (
                <li key={op.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0"><b className="font-medium capitalize">{op.action}</b> <span className="text-muted-foreground">· {op.detail}</span></span>
                  <span className="flex shrink-0 items-center gap-2"><Badge variant={op.status === "failed" ? "destructive" : "secondary"}>{op.status}</Badge><span className="text-muted-foreground">{relative(op.at)}</span></span>
                </li>
              ))}
            </ul>
          ) : <p className="py-4 text-center text-xs text-muted-foreground">No recent Coolify operations recorded.</p>}
        </Section>

        <Section title="Admin Activity Log" icon={ScrollText} description="Claim decisions, feedback replies, profile unlinks and backups">
          {(data?.audits?.length ?? 0) > 0 ? (
            <ul className="divide-y text-xs">
              {data!.audits.slice(0, 15).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate"><b className="font-medium">{a.action}</b> <span className="text-muted-foreground">on</span> <code className="font-mono text-[11px]">{a.target}</code> <span className="text-muted-foreground">by {a.actor}</span></span>
                  <span className="flex shrink-0 items-center gap-2"><Badge variant="outline">{a.outcome}</Badge><span className="text-muted-foreground">{relative(a.at)}</span></span>
                </li>
              ))}
            </ul>
          ) : <p className="py-4 text-center text-xs text-muted-foreground">No admin actions logged yet.</p>}
        </Section>
      </div>
    </div>
  )
}

export function BotPage() {
  const bot = useBot(), site = useBotWebsite(), confirm = useConfirm(), toast = useToast(), client = useQueryClient(), { params } = useRoute()
  const asked = params.get("tab") ?? "overview"
  const tab = (TABS as readonly string[]).includes(asked) ? asked : "overview"
  const [liveLogs, setLiveLogs] = useState(false)
  const logsQuery = useBotLogs(tab === "logs" && liveLogs ? 10000 : false)
  const [reply, setReply] = useState<{ id: number; to: string } | null>(null), [text, setText] = useState(""), [replyError, setReplyError] = useState("")
  const [profileSearch, setProfileSearch] = useState("")
  const refreshBot = () => client.invalidateQueries({ queryKey: ["bot"] })
  const backup = () => confirm({
    title: "Download a bot database backup?", description: "A consistent snapshot of bot data, subscriptions and settings. Keep the file private.", action: "Download backup",
    run: async () => { download(`table-tennis-${new Date().toISOString().slice(0, 10)}.db`, await api<Blob>("/api/bot/backup", { method: "POST", binary: true })); toast("Database backup downloaded.") },
  })
  const actions = (
    <>
      <Button variant="outline" size="sm" onClick={backup}><Download />Database backup</Button>
      <Button asChild variant="outline" size="sm"><a href={SENTRY_BOT_URL} target="_blank" rel="noopener noreferrer"><Bug />Sentry</a></Button>
      <Button asChild size="sm"><a href={BOT_SITE} target="_blank" rel="noopener noreferrer">Open site<ExternalLink /></a></Button>
    </>
  )
  const b = bot.data
  const metrics = useMemo(() => (b ? botMetrics(b) : null), [b])
  const classified = useMemo(() => classifyUsage(b?.usage), [b?.usage])
  const parsedLogs = useMemo(() => parseBotLogs(logsQuery.data?.logs ?? ""), [logsQuery.data?.logs])
  const web = useMemo(() => site.data?.updated ? withoutAutomated(site.data) : undefined, [site.data])
  const webSpark = useMemo(() => web?.days.length ? websiteDays(web.days, 30, undefined, true).map((d) => d.users) : undefined, [web])

  if (!b || !metrics) return <><PageHeader title="Table Tennis Bot" actions={actions} />{bot.error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{bot.error.message}</AlertDescription></Alert> : <Skeleton className="h-64 rounded-xl" />}</>
  const s = b.stats, stale = !!bot.error
  const web7 = web?.summary["7d"], webPrev = web?.summary.prev7d
  const uptime = logsQuery.data?.uptime
  const health = logsQuery.data?.health
  const runtimePct = health && health.samples > 0 ? (health.healthy / health.samples) * 100 : null
  const recentLogHighlights = [...parsedLogs.entries].reverse().filter((e) => e.level === "error" || e.level === "warn" || e.isRefresh).slice(0, 6)
  const filteredProfiles = (b.profiles ?? []).filter((p) => {
    const q = profileSearch.trim().toLowerCase()
    return !q || (p.playerName ?? "").toLowerCase().includes(q) || (p.userLabel ?? "").toLowerCase().includes(q) || String(p.chatId).includes(q) || (p.playerId ?? "").toLowerCase().includes(q)
  })
  const funnelSteps = [
    { label: "Total chats", value: s.chats || 0, share: 1 },
    ...(s.active30d != null ? [{ label: "Active (30 days)", value: s.active30d, share: s.chats ? s.active30d / s.chats : 0 }] : []),
    { label: "Active (7 days)", value: s.active7d || 0, share: s.chats ? (s.active7d || 0) / s.chats : 0 },
    { label: "Active (24 hours)", value: s.active1d || 0, share: s.chats ? (s.active1d || 0) / s.chats : 0 },
    { label: "Subscribed chats", value: s.subscribedChats || 0, share: s.chats ? (s.subscribedChats || 0) / s.chats : 0 },
    { label: "Verified profiles", value: s.linkedChats || 0, share: s.chats ? (s.linkedChats || 0) / s.chats : 0 },
  ]

  return (
    <>
      <PageHeader title="Table Tennis Bot" actions={actions} />
      {stale && <Alert variant="destructive" className="mb-4"><CircleAlert /><AlertDescription>Couldn’t refresh the bot; showing its last data. {bot.error?.message}</AlertDescription></Alert>}

      <dl className="bot-kpi-strip mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard icon={Activity} label="Active · 7 days" value={number(s.active7d)}
          note={[`${number(s.active1d)} in 24h`, s.active30d != null && `${number(s.active30d)} in 30d`, metrics.dauWau != null && `${Math.round(metrics.dauWau * 100)}% DAU/WAU`].filter(Boolean).join(" · ")} />
        <KpiCard icon={MessagesSquare} label="Chats" value={number(s.chats)}
          delta={s.new7d ?? null}
          note={s.new7d != null ? `new this week · ${number(s.privateChats)} private` : `${number(s.privateChats)} private · ${number(s.groupChats)} group`} />
        {web7 ? (
          <KpiCard icon={Globe} label="Website · 7 days" value={number(web7.users)}
            change={webPrev ? relativeChange(web7.users, webPrev.users, "number") : null}
            delta={webPrev ? web7.users - webPrev.users : null}
            note={`to yesterday · ${web7.sessions ? Math.round((web7.engagedSessions / web7.sessions) * 100) : 0}% eng`}
            spark={webSpark} href={href("tennis", { tab: "analytics" })} />
        ) : (
          <KpiCard icon={Trophy} label="Ranked players" value={number(b.players)} note={`${number(s.playersFollowed)} followed`} />
        )}
        <KpiCard icon={TrendingUp} label="Interactions · 7d" value={number(metrics.interactions7d)}
          spark={(b.dailyUsage ?? []).map((d) => d.count)}
          note={`${number(metrics.avgDaily)}/day avg${metrics.trendPct != null ? ` · ${metrics.trendPct >= 0 ? "+" : ""}${Math.round(metrics.trendPct * 100)}%` : ""}`}
          href={href("tennis", { tab: "analytics" })} />
        <KpiCard icon={Bell} label="Subscriptions" value={number(s.subscriptions)}
          note={`${number(s.subscribedChats)} chats${metrics.subRate != null ? ` (${Math.round(metrics.subRate * 100)}%)` : ""} · ${number(s.playersFollowed)} players`} />
        <KpiCard icon={BadgeCheck} label="Verified profiles" value={number(s.linkedChats)}
          tone={s.pendingClaims ? "warn" : undefined}
          note={s.pendingClaims ? `${number(s.pendingClaims)} claims waiting` : metrics.verifiedRate != null ? `${Math.round(metrics.verifiedRate * 100)}% of chats` : "Linked accounts"}
          href={href("tennis", { tab: s.pendingClaims ? "claims" : "profiles" })} />
      </dl>

      <Tabs value={tab} onValueChange={(t) => navigate(href("tennis", { tab: t === "overview" ? null : t }))} className="gap-4">
        <TabsList variant="line" aria-label="Table Tennis Bot sections">
          <TabsTrigger value="overview"><LayoutDashboard />Overview</TabsTrigger>
          <TabsTrigger value="analytics"><BarChart3 />Analytics</TabsTrigger>
          <TabsTrigger value="logs"><Terminal />Logs{parsedLogs.counts.error > 0 && <span className="text-xs tabular-nums text-destructive">{parsedLogs.counts.error}</span>}{!parsedLogs.counts.error && parsedLogs.counts.warn > 0 && <span className="text-xs tabular-nums text-amber-700 dark:text-amber-300">{parsedLogs.counts.warn}</span>}</TabsTrigger>
          <TabsTrigger value="claims"><UserCheck />Claims{s.pendingClaims ? <Badge variant="secondary" className="ml-1">{number(s.pendingClaims)}</Badge> : null}</TabsTrigger>
          <TabsTrigger value="profiles"><Users />Profiles{(b.profiles?.length ?? 0) > 0 && <span className="text-xs tabular-nums text-muted-foreground">{b.profiles!.length}</span>}</TabsTrigger>
          <TabsTrigger value="feedback"><MessageSquare />Feedback{b.feedback.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{b.feedback.length}</span>}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
              <Section title="Activity · 7 days" icon={Activity}
                description={`${number(metrics.interactions7d)} commands, web views & button taps (Kyiv time, admin excluded)${metrics.peakDay ? ` · Peak ${dayLabel(metrics.peakDay.day)} (${number(metrics.peakDay.count)})` : ""}`}>
                <DailyInteractionsChart days={b.dailyUsage ?? []} avgDaily={metrics.avgDaily} peakDay={metrics.peakDay} />
              </Section>

              <Section title="Top features & channel split" icon={MousePointerClick}
                description={`Across ${classified.rows.length} tracked features`}
                action={<Button asChild variant="ghost" size="sm"><a href={href("tennis", { tab: "analytics" })}>All {classified.rows.length} events</a></Button>}>
                {classified.total > 0 && (
                  <>
                    <div className="mb-2 flex h-2.5 overflow-hidden rounded-full bg-muted">
                      {classified.channels.filter((c) => c.count > 0).map((c) => (
                        <div key={c.channel} title={`${c.label}: ${number(c.count)} (${Math.round(c.share * 100)}%)`} className={cn("h-full", CHANNEL_COLORS[c.channel])} style={{ width: `${c.share * 100}%` }} />
                      ))}
                    </div>
                    <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {classified.channels.filter((c) => c.count > 0).map((c) => (
                        <span key={c.channel} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", CHANNEL_COLORS[c.channel])} />{c.label}: <b className="font-medium text-foreground tabular-nums">{Math.round(c.share * 100)}%</b> ({number(c.count)})</span>
                      ))}
                    </div>
                  </>
                )}
                <RankedBars rows={classified.rows.slice(0, 8).map((r) => ({
                  key: r.event,
                  label: <span className="inline-flex items-center gap-2"><span className="font-medium">{r.label}</span><code className="text-[11px] text-muted-foreground">{r.event}</code></span>,
                  value: r.count, figure: `${number(r.count)} (${Math.round(r.share * 100)}%)`, tone: CHANNEL_COLORS[r.channel],
                }))} />
              </Section>

              <Section title="Recent log highlights" icon={Terminal}
                description={logsQuery.data ? `${parsedLogs.counts.error} errors · ${parsedLogs.counts.warn} warnings · ${parsedLogs.counts.refresh} refreshes in recent logs` : undefined}
                action={<Button asChild variant="ghost" size="sm"><a href={href("tennis", { tab: "logs" })}>Open full logs</a></Button>}>
                {recentLogHighlights.length ? (
                  <ul className="divide-y font-mono text-xs">
                    {recentLogHighlights.map((e) => (
                      <li key={e.id} className="flex items-baseline gap-2 py-1.5">
                        <span className="shrink-0 tabular-nums text-muted-foreground">{e.at ? clock(e.at) : "—"}</span>
                        <span className={cn("shrink-0 rounded border px-1 py-px text-[10px] font-semibold uppercase", LEVEL_STYLES[e.level])}>{e.level}</span>
                        {e.logger && <span className="shrink-0 text-muted-foreground">{e.logger}</span>}
                        <span className="min-w-0 flex-1 truncate">{e.message}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="py-3 text-center text-xs text-muted-foreground">{logsQuery.data ? "No errors, warnings or refreshes in recent logs." : logsQuery.error ? `Couldn’t load the logs. ${logsQuery.error.message}` : "Loading logs…"}</p>}
              </Section>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
              <Section title="Health & Runtime" icon={HeartPulse}
                action={b.ready ? <Badge variant="secondary" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">Ready</Badge> : <Badge variant="destructive">Degraded</Badge>}>
                <div className="grid gap-2 text-sm">
                  {([
                    ["Ranking refreshed", b.lastRefresh || "Waiting", RefreshCw],
                    ["Ranked players", number(b.players), Trophy],
                    ["Alert queue", number(s.pending), Send],
                    ["Version", b.version, Tag],
                    ["Last daily backup", b.lastBackup || "Not available", DatabaseBackup],
                    ...(runtimePct !== null ? [["Runtime (24h)", `${runtimePct.toFixed(1)}%`, ShieldCheck]] : []),
                    ...(uptime ? [["Site uptime (24h)", `${uptime.successPct.toFixed(1)}%${uptime.medianMs ? ` · ${uptime.medianMs} ms` : ""}`, Globe]] : []),
                    ...(uptime?.certDays != null ? [["TLS certificate", `${uptime.certDays} days left`, ShieldCheck]] : []),
                    ...(logsQuery.data ? [["Error lines (24h)", number(logsQuery.data.errors24h), logsQuery.data.errors24h > 0 ? AlertTriangle : Check]] : []),
                  ] as [string, string, LucideIcon][]).map(([k, v, Icon]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-1.5 text-muted-foreground"><Icon className="size-3.5 shrink-0" aria-hidden />{k}</span>
                      <span className="min-w-0 text-right font-medium tabular-nums wrap-anywhere">{v}</span>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Audience & Engagement" icon={Users} description={metrics.dauWau != null && metrics.wauMau != null ? `DAU/WAU ${Math.round(metrics.dauWau * 100)}% · WAU/MAU ${Math.round(metrics.wauMau * 100)}%` : "Chat retention & adoption"}>
                <RankedBars rows={funnelSteps.map((st) => ({
                  key: st.label, label: st.label, value: st.value,
                  figure: `${number(st.value)} (${Math.round(st.share * 100)}%)`,
                }))} />
              </Section>

              <Section title="Most followed players" icon={Star} description={`${number(s.subscriptions)} subscriptions across ${number(s.playersFollowed)} players`}>
                <RankedBars empty="No subscriptions yet." rows={b.popular.slice(0, 10).map((p) => ({
                  key: p.id ?? p.name,
                  label: p.id ? <a href={`${BOT_SITE}/player/${encodeURIComponent(p.id)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.name}</a> : p.name,
                  value: p.followers, figure: plural(p.followers, "follower"),
                }))} />
              </Section>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="analytics"><AnalyticsTab b={b} siteQuery={site} /></TabsContent>

        <TabsContent value="logs"><LogsTab logsQuery={logsQuery} live={liveLogs} setLive={setLiveLogs} /></TabsContent>

        <TabsContent value="claims">
          {b.claims.length ? (
            <Card className="py-0"><div className="divide-y">{b.claims.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">{c.playerId ? <a href={`${BOT_SITE}/player/${encodeURIComponent(c.playerId)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{c.playerName || c.playerId}</a> : (c.playerName || c.playerId)}</div>
                  <div className="text-xs text-muted-foreground">Requested by {c.userLabel} · {time(c.created)}</div>
                </div>
                <div className="flex gap-2">
                  {(["reject", "approve"] as const).map((decision) => (
                    <Button key={decision} size="sm" data-claim={c.id} data-decision={decision} variant={decision === "approve" ? "default" : "outline"} disabled={stale} title={stale ? "Refresh the bot before reviewing claims" : undefined}
                      onClick={() => confirm({ title: `${decision === "approve" ? "Approve" : "Reject"} this profile claim?`, description: `${c.userLabel} asks for the profile of ${c.playerName || c.playerId || "an unknown player"}. This updates the player link and notifies the requester through Telegram.`, action: decision === "approve" ? "Approve claim" : "Reject claim", destructive: decision === "reject",
                        run: async () => { await api(`/api/bot/claims/${c.id}/${decision}`, { method: "POST" }); toast("Claim decision saved."); void refreshBot() } })}>
                      {decision === "approve" ? "Approve" : "Reject"}
                    </Button>
                  ))}
                </div>
              </div>
            ))}</div></Card>
          ) : <Empty className="border"><EmptyHeader><EmptyTitle>No claims waiting</EmptyTitle></EmptyHeader></Empty>}
        </TabsContent>

        <TabsContent value="profiles" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {(b.profiles ?? []).length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-52 flex-1 sm:max-w-72">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={profileSearch} onChange={(e) => setProfileSearch(e.target.value)} placeholder="Search verified profiles…" aria-label="Search verified profiles" className="h-8 pl-8 text-xs" />
              </div>
              <span className="text-xs text-muted-foreground">{plural(filteredProfiles.length, "verified profile")}</span>
            </div>
          )}
          <Card className="py-0">
            {filteredProfiles.length ? <div className="divide-y">{filteredProfiles.map((p) => (
              <div key={p.chatId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">
                    {p.playerId ? <a href={`${BOT_SITE}/player/${encodeURIComponent(p.playerId)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.playerName || p.playerId}</a> : (p.playerName || p.playerId)}
                  </div>
                  <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    <span>{p.userLabel || p.chatId}</span>
                    {p.approvedAt ? <span>· Verified {time(p.approvedAt)}</span> : null}
                  </div>
                </div>
                <Button size="sm" variant="destructive" disabled={stale} onClick={() => confirm({ title: "Unlink this verified profile?", description: "The account owner is notified through Telegram.", action: "Unlink profile", destructive: true,
                  run: async () => { await api(`/api/bot/profiles/${p.chatId}/unlink`, { method: "POST" }); toast("Profile unlinked."); void refreshBot() } })}>Unlink</Button>
              </div>
            ))}</div> : <p className="p-6 text-center text-sm text-muted-foreground">{(b.profiles ?? []).length ? "No profiles match your search." : "No verified profiles."}</p>}
          </Card>
        </TabsContent>

        <TabsContent value="feedback" className="grid gap-3">
          {b.feedback.length ? b.feedback.map((f) => (
            <Card key={f.id} className="feedback-card gap-2 p-4">
              <div className="flex items-center justify-between gap-3 text-sm"><strong className="min-w-0 wrap-anywhere">{f.userLabel}</strong><time className="shrink-0 text-muted-foreground">{time(f.created)}</time></div>
              <p className="whitespace-pre-line text-sm wrap-anywhere">{f.text}</p>
              <Button size="sm" variant="outline" className="self-start" disabled={stale} onClick={() => { setReply({ id: f.id, to: f.userLabel }); setText(""); setReplyError("") }}><MessageSquareReply /> Reply</Button>
            </Card>
          )) : <Empty className="border"><EmptyHeader><EmptyTitle>No feedback yet</EmptyTitle></EmptyHeader></Empty>}
        </TabsContent>
      </Tabs>

      <Dialog open={!!reply} onOpenChange={(o) => !o && setReply(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reply to {reply?.to}</DialogTitle><DialogDescription>Sent to the feedback author through Telegram after you review it.</DialogDescription></DialogHeader>
          <Textarea id="feedback-reply-text" rows={6} maxLength={3500} value={text} onChange={(e) => setText(e.target.value)} />
          {replyError && <p role="alert" className="text-sm text-destructive">{replyError}</p>}
          <DialogFooter><Button onClick={() => {
            if (!text.trim()) { setReplyError("Write a reply first."); return }
            const id = reply!.id
            confirm({ title: "Send this reply?", description: text.trim(), action: "Send reply", run: async () => { await api(`/api/bot/feedback/${id}/reply`, { method: "POST", body: { text: text.trim() } }); setReply(null); toast("Reply sent."); void refreshBot() } })
          }}>Review reply</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
