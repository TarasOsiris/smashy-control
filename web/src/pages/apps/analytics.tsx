import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { CalendarDays, Captions, CreditCard, Rocket, Users, type LucideIcon } from "lucide-react"
import { onPlatform, PLATFORMS, type App } from "@/lib/applog"
import { audiencePlatforms, audienceView, axisMax, BREAKDOWNS, LABEL_WIDTH, labelText, labelWidth, OUTCOMES, outcomeDays, placeLabels, releaseMarks, releasesWithData, type AudienceView, type Breakdown, type ReleaseMark } from "@/lib/audience"
import { average, dayLabel, number, relative } from "@/lib/format"
import { utcDay } from "@/lib/customers"
import { useAnalytics, useAudience, useLiveReleaseEvents } from "@/lib/queries"
import { href, useParam } from "@/lib/router"
import { cn } from "@/lib/utils"
import { percent } from "@/lib/health"
import { relativeChange } from "@/lib/versions"
import { PlatformIcon } from "@/components/platform-icon"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChangeTag } from "./versions"

/** The figures are per UTC day, so "Today" is the current UTC day, not the local one. */
const utcDayLabel = (day: string) => dayLabel(day, utcDay(Date.now()))
const RANGES = ["30d", "90d"] as const
const CELL = "px-2 py-1.5 sm:px-3"
const OUTCOME_ICON: Record<(typeof OUTCOMES)[number]["event"], LucideIcon> = { transcription_completed: Captions }
const BREAKDOWN_LABEL: Record<Breakdown, string> = { platform: "Platform", source: "Source", total: "Total" }

const releaseName = (m: ReleaseMark) => `${PLATFORMS[m.platform] ?? m.platform} ${m.version}`
const releaseText = (marks: ReleaseMark[]) => marks.map(releaseName).join(", ")

/**
 * A day's people as stacked bars, one segment per platform or source; hover, a tap (which stays after the finger lifts) or the arrow keys read a day.
 * A dashed line marks each day with a release. A version label sits above the line when it has room: the newest releases get theirs first.
 * A label opens its version on the Versions tab.
 */
function DailyBars({ view, title, noun, releases, app }: { view: AudienceView; title: string; noun: string; releases: ReleaseMark[]; app: string }) {
  const [at, setAt] = useState<number | null>(null)
  // The labels need the plot's width in pixels to stay apart.
  const plot = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0)
  useEffect(() => {
    // The observer reports the first size as soon as it starts.
    const el = plot.current!, observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const { days, series } = view, max = axisMax(Math.max(...days.map((d) => d.total)))
  const shown = at === null ? null : days[at]
  // Hover and the arrow keys render the chart often, so the chart calculates the release days only when the releases or the size change.
  const released = useMemo(() => {
    const byDay = new Map<string, ReleaseMark[]>()
    for (const r of releases) { const list = byDay.get(r.day); if (list) list.push(r); else byDay.set(r.day, [r]) }
    return byDay
  }, [releases])
  const { marked, labels } = useMemo(() => {
    const marked = days.flatMap((d, i) => { const day = released.get(d.day); return day ? [{ i, width: labelWidth(labelText(day)) }] : [] })
    return { marked, labels: placeLabels(marked, days.length, width) }
  }, [days, released, width])
  const dayReleases = shown ? released.get(shown.day) ?? [] : []
  const move = (delta: number) => setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + delta)))
  return (
    <div className="audience-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4 focus-visible:ring-offset-card" tabIndex={0} role="group" aria-label={`${title}, last ${days.length} days. Use the arrow keys to read a day.`}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
      onFocus={(e) => { if (e.target === e.currentTarget) setAt((i) => i ?? days.length - 1) }} onBlur={() => setAt(null)} onPointerLeave={(e) => { if (e.pointerType !== "touch") setAt(null) }}>
      <span className="sr-only" aria-live="polite">{shown && `${utcDayLabel(shown.day)}: ${number(shown.total)} ${noun}${series.length > 1 ? `, ${series.map((s, i) => `${s.label} ${number(shown.parts[i])}`).join(", ")}` : ""}${dayReleases.length ? `. Released ${releaseText(dayReleases)}` : ""}`}</span>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {marked.length > 0 && <>
          <div aria-hidden />
          <div className="release-labels relative mb-1 h-4 text-[10px] leading-4 text-muted-foreground">
            {labels.map(({ i, share, align }) => {
              // One release per label; the readout lists the others of the day.
              const day = released.get(days[i].day)!, [m] = day, name = `Open ${releaseName(m)} on the Versions tab`
              return (
                // The ::after area makes the link easier to hit than its 10-pixel text.
                <a key={days[i].day} href={href("apps", { app, tab: "versions", platform: m.platform, version: m.named ? m.version : undefined })} aria-label={name} title={name}
                  className={cn("absolute flex items-center gap-0.5 whitespace-nowrap rounded-sm outline-none after:absolute after:-inset-1 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring", align === "end" ? "-translate-x-full" : align === "center" && "-translate-x-1/2")} style={{ left: `${share * 100}%`, maxWidth: LABEL_WIDTH }}>
                  <PlatformIcon platform={m.platform} className="size-2.5 shrink-0" /><span className="truncate">{labelText(day)}</span>
                </a>
              )
            })}
          </div>
        </>}
        <div className="relative w-8 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
          {[max, max / 2, 0].map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(tick / max) * 100}%` }}>{number(tick)}</span>)}
        </div>
        <div ref={plot} className="relative h-44 border-b border-border">
          <span className="absolute inset-x-0 top-0 border-t border-border/60" aria-hidden /><span className="absolute inset-x-0 top-1/2 border-t border-border/60" aria-hidden />
          <div className={cn("relative flex h-full items-end", days.length > 60 ? "gap-px" : "gap-[2px]")}>
            {days.map((d, i) => (
              <div key={d.day} data-day={d.day} className={cn("relative flex h-full min-w-0 flex-1 items-end justify-center", at === i && "bg-muted/70")} onPointerEnter={() => setAt(i)}>
                {released.has(d.day) && <span className="release-line pointer-events-none absolute inset-y-0 left-1/2 z-[1] border-l border-dashed border-foreground/50" aria-hidden />}
                <div className={cn("flex w-full max-w-6 flex-col-reverse gap-px overflow-hidden rounded-t-[4px] transition-opacity", at !== null && at !== i && "opacity-60")} style={{ height: d.total ? `${Math.max(2, (d.total / max) * 100)}%` : 0 }}>
                  {series.map((s, n) => d.parts[n] > 0 && <span key={s.key} data-series={s.key} className={cn("block min-h-0 basis-0", s.color)} style={{ flexGrow: d.parts[n] }} />)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{utcDayLabel(days[0].day)}</span><span>Today so far</span></div>
      </div>
      {shown && (
        <div className={cn("chart-readout pointer-events-none absolute z-10 w-48 rounded-md border bg-popover px-3 py-2 text-xs shadow-md", marked.length ? "top-7" : "top-2")}
          style={at! >= days.length / 2 ? { right: `calc((100% - 2.5rem) * ${1 - at! / days.length} + 0.5rem)` } : { left: `calc(2.5rem + (100% - 2.5rem) * ${(at! + 1) / days.length} + 0.5rem)` }}>
          <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{utcDayLabel(shown.day)}</div>
          <div className="mt-1"><b className="font-semibold tabular-nums">{number(shown.total)}</b> <span className="text-muted-foreground">{noun}</span></div>
          {series.length > 1 && series.map((s, i) => (
            <div key={s.key} className="mt-0.5 flex items-center gap-1.5"><span className={cn("h-0.5 w-3 rounded-full", s.color)} /><b className="font-semibold tabular-nums">{number(shown.parts[i])}</b><span className="text-muted-foreground">{s.label}</span></div>
          ))}
          {dayReleases.length > 0 && <div className="mt-1.5 flex items-start gap-1.5 border-t pt-1.5"><Rocket className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span>Released {releaseText(dayReleases)}</span></div>}
        </div>
      )}
    </div>
  )
}

function AudienceCard({ title, icon: Icon, description, view, noun, releases, app }: { title: string; icon: LucideIcon; description: ReactNode; view: AudienceView; noun: string; releases: ReleaseMark[]; app: string }) {
  const { days, series, previous } = view
  // One platform or source still needs its name: a bar's color alone does not say "Unknown".
  const named = series.some((s) => s.key !== "total")
  return (
    <section className="audience-card min-w-0 rounded-lg border bg-card" aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3 sm:flex-nowrap">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />{title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="sm:shrink-0 sm:text-right">
          <p><b className="audience-average text-xl font-semibold">{average(view.average)}</b> <span className="text-xs text-muted-foreground">a day on average</span></p>
          {previous !== null && <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground sm:justify-end"><ChangeTag change={relativeChange(view.average, previous, "number")} delta={Math.round((view.average - previous) * 10) / 10} format="average" /><span>vs {average(previous)} in the period before</span></p>}
        </div>
      </header>
      <div className="px-4 py-3">
        {named && (
          <ul className="audience-legend mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs" aria-label={`${title}, average a day`}>
            {series.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-[3px]", s.color)} aria-hidden />{s.label} <b className="font-semibold tabular-nums">{average(s.average)}</b>
                {view.average > 0 && <span className="tabular-nums text-muted-foreground">{percent(s.average / view.average)}</span>}</li>
            ))}
          </ul>
        )}
        <DailyBars view={view} title={title} noun={noun} releases={releases} app={app} />
        <details className="mt-3 text-xs">
          <summary className="w-fit cursor-pointer rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Daily figures</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-md border" role="region" aria-label={`${title} by day`} tabIndex={0}>
            <table className="w-full text-right tabular-nums">
              <thead className="sticky top-0 bg-muted"><tr><th scope="col" className={cn(CELL, "text-left font-medium")}>Day (UTC)</th><th scope="col" className={cn(CELL, "font-medium")}>Total</th>{series.length > 1 && series.map((s) => <th key={s.key} scope="col" className={cn(CELL, "font-medium")}>{s.label}</th>)}</tr></thead>
              <tbody className="divide-y">{[...days].reverse().map((d) => <tr key={d.day}><th scope="row" className={cn(CELL, "text-left font-normal sm:whitespace-nowrap")}>{utcDayLabel(d.day)}</th><td className={cn(CELL, "font-semibold")}>{number(d.total)}</td>{series.length > 1 && d.parts.map((n, i) => <td key={series[i].key} className={CELL}>{number(n)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  )
}

/** An app's usage over time: the people and the paying customers active each day, by platform or by where they came from. */
export function AnalyticsTab({ app }: { app: App }) {
  const query = useAudience(app.id), usage = useAnalytics().data, events = useLiveReleaseEvents(app.id).data
  const [range, setRange] = useParam("range", "30d", RANGES)
  const [by, setBy] = useParam<Breakdown>("by", "platform", BREAKDOWNS)
  const [asked, setPlatform] = useParam<string>("platform", "all")
  const allReleases = useMemo(() => releaseMarks(events ?? [], app.id), [events, app.id])
  // /api/analytics holds every app's usage rows, so the outcomes are picked out only when that data changes.
  const outcomes = useMemo(() => OUTCOMES.map((o) => ({ ...o, days: outcomeDays(usage?.days ?? [], app.id, o.event) })).filter((o) => o.days.some((d) => d.users)), [usage, app.id])
  if (!query.data) return query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : <Skeleton className="h-72 rounded-lg" />
  const rows = query.data.days
  if (!rows.length) return (
    <Empty className="border"><EmptyHeader>
      <EmptyTitle>No daily usage yet</EmptyTitle>
      <EmptyDescription>{app.posthogProject ? "The next hourly PostHog import adds the last 90 days." : `Usage comes from the PostHog project with the same name as the app. No project named “${app.name}” is linked.`}</EmptyDescription>
    </EmptyHeader></Empty>
  )
  // An outcome can happen on a platform where nobody counts as active: a person counts on the platform they used last that day.
  const platforms = audiencePlatforms([...rows, ...outcomes.flatMap((o) => o.days.filter((d) => d.users))])
  const platform = platforms.includes(asked) ? asked : "all", count = range === "90d" ? 90 : 30
  // Each chart marks the releases of the platforms it shows and has data for.
  const platformReleases = allReleases.filter((r) => onPlatform(platform, [r.platform]))
  // "Organic" comes from the app's own Apple Ads lookup. RevenueCat normally names a source for ads only.
  const asksApple = rows.some((r) => r.source === "organic")
  const users = audienceView(rows, "users", by, platform, count), customers = audienceView(rows, "customers", by, platform, count), since = users.days[0].day
  // PostHog events carry no source, so a source breakdown shows their total.
  const bySource = by === "source"
  return (
    <div className="analytics-tab grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => v && setRange(v as typeof range)} aria-label="Range">{RANGES.map((r) => <ToggleGroupItem key={r} value={r}>{r}</ToggleGroupItem>)}</ToggleGroup>
        <div className="flex items-center gap-2">
          <span id="break-down" className="text-xs text-muted-foreground">Break down by</span>
          <ToggleGroup type="single" variant="outline" size="sm" value={by} onValueChange={(v) => v && setBy(v as Breakdown)} aria-labelledby="break-down">{BREAKDOWNS.map((b) => <ToggleGroupItem key={b} value={b}>{BREAKDOWN_LABEL[b]}</ToggleGroupItem>)}</ToggleGroup>
        </div>
        {platforms.length > 1 && (
          <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setPlatform(v)} aria-label="Platform">
            {["all", ...platforms].map((p) => <ToggleGroupItem key={p} value={p} aria-label={p === "all" ? "All platforms" : PLATFORMS[p]}><PlatformIcon platform={p} />{p === "all" ? "All" : <span className="hidden sm:inline">{PLATFORMS[p]}</span>}</ToggleGroupItem>)}
          </ToggleGroup>
        )}
        <span className="text-xs text-muted-foreground sm:ml-auto">Updated {relative(query.data.updated)}</span>
      </div>
      {by === "source" && (
        <p className="audience-note text-xs text-muted-foreground">
          Ads are people Apple Ads brought. Organic are people Apple reports without an ad. Unknown are people without a report: Android has none, Mac has almost none, and on iOS the app must ask Apple.
          {!asksApple && <> {app.name} does not report organic installs, so organic people are in Unknown.</>}
          {asksApple && platform === "all" && platforms.length > 1 && platforms.includes("ios") && <> <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setPlatform("ios")}>Show iOS only</button></>}
        </p>
      )}
      <AudienceCard title="Daily active users" icon={Users} description="People who used the app that day" view={users} noun="active users" releases={releasesWithData(platformReleases, rows, "users", since)} app={app.slug} />
      {rows.some((r) => r.customers !== null)
        ? <AudienceCard title="Daily active customers" icon={CreditCard} description="Active users with a paid plan or purchase that day, without trials and free access" view={customers} noun="active customers" releases={releasesWithData(platformReleases, rows, "customers", since)} app={app.slug} />
        : <p className="text-sm text-muted-foreground">Daily active customers need a RevenueCat project for this app.</p>}
      {outcomes.map((o) => (
        <AudienceCard key={o.event} title={o.title} icon={OUTCOME_ICON[o.event]} description={bySource ? `${o.description} Not split by source.` : o.description}
          view={audienceView(o.days, "users", bySource ? "total" : by, platform, count)} noun={o.noun} releases={releasesWithData(platformReleases, o.days, "users", since)} app={app.slug} />
      ))}
      <p className="text-xs text-muted-foreground">Days are UTC. In the people charts, each person counts once a day, on the platform they used last. Averages leave out today. Dashed lines mark the days a version went live in its store. Select a version above a line to open it on the Versions tab.</p>
    </div>
  )
}
