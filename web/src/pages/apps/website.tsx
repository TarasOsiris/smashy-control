import { useMemo, useState, type ReactNode } from "react"
import { Activity, Bot, CalendarDays, Clock, Compass, Download, ExternalLink, Eye, FileText, Globe, Laptop, MousePointerClick, Smartphone, Tablet, Users, type LucideIcon } from "lucide-react"
import type { App } from "@/lib/applog"
import { countryName, flag } from "@/lib/countries"
import { utcDay } from "@/lib/customers"
import { dayLabel, number, plural, relative } from "@/lib/format"
import { formatDuration, storeClickTotals, storeLinkKind, websiteDays, withoutAutomated, type WebsiteCountry, type WebsiteData, type WebsiteDay, type WebsiteRange, type WebsiteSource } from "@/lib/insights"
import { useWebsite } from "@/lib/queries"
import { useParam } from "@/lib/router"
import { cn } from "@/lib/utils"
import { relativeChange } from "@/lib/versions"
import { StoreIcon } from "@/components/platform-icon"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChangeTag } from "./versions"

const RANGES = ["30d", "90d"] as const
const AUTOMATED = ["hide", "show"] as const
const SOURCE_MODES = ["channel", "source"] as const
const DEVICE_ICON: Record<string, LucideIcon> = { desktop: Laptop, mobile: Smartphone, tablet: Tablet }
const STORE_LABEL: Record<"app_store" | "play" | "direct", string> = { app_store: "App Store", play: "Google Play", direct: "Direct download" }

function Section({ title, icon: Icon, description, action, children }: { title: string; icon: LucideIcon; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  )
}

function RankedBars({ rows }: { rows: { key: string; label: ReactNode; value: number; figure: ReactNode }[] }) {
  if (!rows.length) return <p className="py-4 text-center text-xs text-muted-foreground">No data in this window.</p>
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 truncate">{r.label}</span>
          <span className="text-right text-xs tabular-nums text-muted-foreground">{r.figure}</span>
          <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-viz-1" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

/** A site's analytics without its probably automated visits (or with them, when the switch is on), and the note that says so. */
export function useRealVisits<T extends Omit<WebsiteData, "appId">>(site: T | undefined, range: WebsiteRange): { site: T | undefined; note: ReactNode } {
  const [mode, setMode] = useParam<(typeof AUTOMATED)[number]>("automated", "hide", AUTOMATED)
  const real = useMemo(() => site && withoutAutomated(site), [site])
  const period = site?.summary?.[range], automated = period?.automated
  const from = (site?.countries?.[range] ?? []).filter((c) => c.automated).sort((a, b) => b.automated!.users - a.automated!.users)
  const places = from.slice(0, 3).map((c) => countryName(c.country)), more = from.length - places.length
  if (more) places.push(`${more} more ${more === 1 ? "country" : "countries"}`)
  const note = period && automated && automated.sessions > 0 && (
    <div className="automated-visits flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-muted/30 px-4 py-2.5 text-xs">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
        <Bot className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span><b className="font-medium">About {number(automated.users)} of {number(period.users)} visitors are probably automated ({range}).</b> <span className="text-muted-foreground">They open the address directly{places.length > 0 && ` from ${new Intl.ListFormat("en").format(places)}`}, and almost none of their visits engage. {mode === "hide" ? "The figures leave them out, except pages, devices and links." : "The figures include them."}</span></span>
      </p>
      <Label className="flex items-center gap-1.5 text-xs font-normal"><Switch size="sm" checked={mode === "show"} onCheckedChange={(on) => setMode(on ? "show" : "hide")} />Include them</Label>
    </div>
  )
  return { site: mode === "show" ? site : real, note: note || null }
}

/** A country's label, marked when most of its visits are probably automated. */
export function CountryLabel({ row }: { row: WebsiteCountry }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span>{flag(row.country) || row.country}</span><span>{countryName(row.country)}</span>
      {row.automated && row.automated.sessions * 2 > row.sessions && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Probably automated"><Bot className="size-3.5" aria-hidden /><span className="max-sm:sr-only">probably automated</span></span>}
    </span>
  )
}

/** Daily visitors bar chart over 30 or 90 days; hover or arrow keys inspect a day. */
function TrafficChart({ days, range, onRange }: { days: WebsiteDay[]; range: WebsiteRange; onRange: (r: WebsiteRange) => void }) {
  const [at, setAt] = useState<number | null>(null)
  const count = range === "90d" ? 90 : 30
  const series = useMemo(() => websiteDays(days, count), [days, count])
  const max = Math.max(1, ...series.map((d) => d.users))
  const shown = at === null ? null : series[at]
  const totalSessions = series.reduce((n, d) => n + d.sessions, 0)
  const totalViews = series.reduce((n, d) => n + d.pageviews, 0)
  const move = (delta: number) => setAt((i) => Math.min(series.length - 1, Math.max(0, (i ?? series.length - 1) + delta)))
  return (
    <Section title="Daily visitors" icon={Activity} description={`${number(totalSessions)} sessions · ${number(totalViews)} page views over the last ${count} days`}
      action={<ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => { if (v) { onRange(v as WebsiteRange); setAt(null) } }} aria-label="Range">{RANGES.map((r) => <ToggleGroupItem key={r} value={r}>{r}</ToggleGroupItem>)}</ToggleGroup>}>
      <div className="website-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50" tabIndex={0} role="group" aria-label={`Visitors per day, last ${count} days. Use the arrow keys to read a day.`}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
        onFocus={() => setAt((i) => i ?? series.length - 1)} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground"><span>{number(max)}</span>{shown && <span className="sr-only" aria-live="polite">{dayLabel(shown.day)}: {plural(shown.users, "visitor")}</span>}</div>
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
            <div className="mt-1 flex items-center gap-1.5"><Users className="size-3.5 text-muted-foreground" /><b className="font-semibold tabular-nums">{number(shown.users)}</b><span className="text-muted-foreground">visitors ({number(shown.newUsers)} new)</span></div>
            <div className="mt-0.5 flex items-center gap-1.5"><MousePointerClick className="size-3.5 text-muted-foreground" /><b className="font-semibold tabular-nums">{number(shown.sessions)}</b><span className="text-muted-foreground">sessions · {number(shown.pageviews)} views</span></div>
            {shown.sessions > 0 && <div className="mt-0.5 text-muted-foreground">{Math.round((shown.engagedSessions / shown.sessions) * 100)}% engaged · {formatDuration(shown.avgDuration)} avg</div>}
          </div>
        )}
      </div>
    </Section>
  )
}

function groupChannels(sources: WebsiteSource[]) {
  const byChannel = new Map<string, { channel: string; users: number; sessions: number; engagedSessions: number }>()
  for (const s of sources) {
    const key = s.channel || "Unassigned"
    const row = byChannel.get(key) ?? { channel: key, users: 0, sessions: 0, engagedSessions: 0 }
    row.users += s.users; row.sessions += s.sessions; row.engagedSessions += s.engagedSessions
    byChannel.set(key, row)
  }
  return [...byChannel.values()].sort((a, b) => b.sessions - a.sessions)
}

/** GA4 landing page analytics for one app: daily traffic, sources, pages, countries, devices and outbound store clicks. */
export function WebsiteTab({ app }: { app: App }) {
  const query = useWebsite(app.id)
  const [range, setRange] = useParam<WebsiteRange>("range", "30d", RANGES)
  const [sourceMode, setSourceMode] = useState<(typeof SOURCE_MODES)[number]>("channel")
  const { site: data, note: automatedNote } = useRealVisits(query.data, range)
  if (!data) return query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : <Skeleton className="h-48 rounded-lg" />
  if (!data.updated) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No website analytics yet</EmptyTitle>
          <EmptyDescription>
            {app.website ? `Landing page: ${app.website}. ` : "Add the app’s website URL in Edit app. "}
            {app.gaPropertyId ? `GA4 property ${app.gaPropertyId} is linked and waiting for the next hourly import. ` : "Enable Google Analytics Data API for the host service account, grant it Viewer access in GA4, and set the GA4 property ID in Edit app (or enable GA4 Admin API to match by website URL)."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  const period = data.summary?.[range] ?? data.summary?.["30d"]
  const week = data.summary?.["7d"], prev = data.summary?.prev7d
  const sources = data.sources?.[range] ?? []
  const pages = data.pages?.[range] ?? []
  const countries = data.countries?.[range] ?? []
  const devices = data.devices?.[range] ?? []
  const clicks = data.clicks?.[range] ?? []
  const storeClicks = storeClickTotals(clicks, app, period)
  const engRate = period && period.sessions > 0 ? Math.round((period.engagedSessions / period.sessions) * 100) : null
  const viewsPerSession = period && period.sessions > 0 ? (period.pageviews / period.sessions).toFixed(1) : null
  const channels = groupChannels(sources)
  const gaLink = data.propertyId ? `https://analytics.google.com/analytics/web/#/p${encodeURIComponent(data.propertyId)}/reports/intelligenthome` : null
  const deviceTotal = devices.reduce((n, d) => n + d.users, 0)
  return (
    <div className="website-tab grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {app.website && <a href={app.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"><Globe className="size-3.5 text-muted-foreground" />{app.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>}
          {data.propertyId && <span>GA4 property <span className="tabular-nums">{data.propertyId}</span></span>}
          <span>Updated {relative(data.updated)}</span>
        </span>
        {gaLink && <Button asChild variant="outline" size="sm"><a href={gaLink} target="_blank" rel="noopener noreferrer">Open in Google Analytics<ExternalLink /></a></Button>}
      </div>

      {automatedNote}

      {period && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="size-3.5" />Visitors ({range})</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{number(period.users)}</dd>
            <dd className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
              {week && prev && <><ChangeTag change={relativeChange(week.users, prev.users, "number")} delta={week.users - prev.users} format="number" /><span title="The seven full days to yesterday, against the seven before">7d vs prior</span></>}
              {(!week || !prev) && <span>{number(period.newUsers)} new</span>}
            </dd>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><MousePointerClick className="size-3.5" />Sessions ({range})</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{number(period.sessions)}</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">{engRate !== null ? `${engRate}% engaged (${number(period.engagedSessions)})` : "—"}</dd>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Eye className="size-3.5" />Page views ({range})</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{number(period.pageviews)}</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">{viewsPerSession ? `${viewsPerSession} views / session` : "—"}</dd>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" />Avg. session</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{formatDuration(period.avgDuration)}</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">{number(period.newUsers)} new visitors</dd>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Download className="size-3.5" />Store link clicks</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{storeClicks.clicks > 0 ? number(storeClicks.clicks) : "—"}</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">{storeClicks.clicks > 0 && storeClicks.users !== null ? `${plural(storeClicks.users, "visitor")} clicked a store link` : "App Store, Play & download links"}</dd>
          </div>
        </dl>
      )}

      <TrafficChart days={data.days ?? []} range={range} onRange={setRange} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Traffic sources" icon={Compass} description={`How visitors reached the landing page (${range})`}
          action={<ToggleGroup type="single" variant="outline" size="sm" value={sourceMode} onValueChange={(v) => v && setSourceMode(v as typeof sourceMode)} aria-label="Source view">
            <ToggleGroupItem value="channel">Channel</ToggleGroupItem>
            <ToggleGroupItem value="source">Source / medium</ToggleGroupItem>
          </ToggleGroup>}>
          <RankedBars rows={sourceMode === "channel"
            ? channels.slice(0, 12).map((c) => ({ key: c.channel, label: c.channel, value: c.sessions, figure: `${number(c.sessions)} · ${c.sessions > 0 ? Math.round((c.engagedSessions / c.sessions) * 100) : 0}% eng` }))
            : sources.slice(0, 12).map((s) => ({ key: `${s.channel}:${s.sourceMedium}`, label: <span title={s.sourceMedium}>{s.sourceMedium || s.channel}</span>, value: s.sessions, figure: `${number(s.sessions)} · ${number(s.users)} users` }))} />
        </Section>

        <Section title="Top pages" icon={FileText} description={`Most viewed pages (${range})`}>
          <RankedBars rows={pages.slice(0, 12).map((p) => ({
            key: p.path,
            label: <span className="font-mono text-xs" title={p.path}>{p.path}</span>,
            value: p.pageviews,
            figure: `${number(p.pageviews)} views · ${number(p.users)} users`,
          }))} />
        </Section>

        <Section title="Countries" icon={Globe} description={`Top visitor countries (${range})`}>
          <RankedBars rows={countries.slice(0, 12).map((c) => ({
            key: c.country,
            label: <CountryLabel row={c} />,
            value: c.users,
            figure: `${number(c.users)} visitors · ${number(c.sessions)} sessions`,
          }))} />
        </Section>

        <Section title="Devices & outbound links" icon={Laptop} description={`Device breakdown and clicked links (${range})`}>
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
          <RankedBars rows={clicks.slice(0, 10).map((c) => {
            const kind = storeLinkKind(c.url, app)
            const short = c.url.replace(/^https?:\/\//, "")
            return {
              key: c.url,
              label: (
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 hover:underline" title={c.url}>
                  {kind && <StoreIcon store={kind} className="size-3.5 shrink-0" />}
                  <span className="truncate">{kind ? STORE_LABEL[kind] : short}</span>
                  {kind && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{short.slice(0, 40)}</span>}
                </a>
              ),
              value: c.clicks,
              figure: `${number(c.clicks)} clicks · ${number(c.users)} users`,
            }
          })} />
        </Section>
      </div>
    </div>
  )
}
