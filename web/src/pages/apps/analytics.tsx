import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { CalendarDays, Captions, CircleCheck, CreditCard, Film, Repeat, Rocket, Sparkles, Timer, UserPlus, Users, type LucideIcon } from "lucide-react"
import { onPlatform, PLATFORMS, type App } from "@/lib/applog"
import {
  ACTIVATION, audiencePlatforms, audienceView, axisMax, BREAKDOWNS, cohortLast, cohortRows, LABEL_WIDTH, labelText, labelWidth, OUTCOMES, outcomeDays, placeLabels, rateView, RETURN_DAYS,
  perActiveUser, releaseMarks, releasesWithData, share, successRows, TIMINGS, timeRows, timeView, type AudienceView, type Breakdown, type Cohort, type RateView, type ReleaseMark, type TimeView,
} from "@/lib/audience"
import { average, dayLabel, number, relative, seconds } from "@/lib/format"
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
const RETURNS = Object.keys(RETURN_DAYS) as (keyof typeof RETURN_DAYS)[]
const RETURN_NAMES = Object.fromEntries(RETURNS.map((r) => [r, `Day ${RETURN_DAYS[r]}`])) as Record<keyof typeof RETURN_DAYS, string>
const QUANTILES = ["p50", "p90"] as const
const QUANTILE_LABEL: Record<(typeof QUANTILES)[number], string> = { p50: "Median", p90: "90th percentile" }
const CELL = "px-2 py-1.5 sm:px-3"
const OUTCOME_ICON: Record<(typeof OUTCOMES)[number]["event"], LucideIcon> = { transcription_completed: Captions, video_exported: Film }
const BREAKDOWN_LABEL: Record<Breakdown, string> = { platform: "Platform", source: "Source", total: "Total" }
/** A bar without parts: a share or a time of all the platforms or sources the chart shows. */
const SINGLE = "bg-viz-1"

const releaseName = (m: ReleaseMark) => `${PLATFORMS[m.platform] ?? m.platform} ${m.version}`
const releaseText = (marks: ReleaseMark[]) => marks.map(releaseName).join(", ")
/** The top of a share axis: a round percentage at or above the largest share, at most 100%. */
const shareMax = (value: number) => Math.min(1, axisMax(Math.ceil(value * 100)) / 100)
const shareText = (value: number | null) => (value === null ? "Not known" : percent(value))

/** One day's bar: stacked parts, or one value. A day without a value has no bar. */
type Bar = { day: string; value: number | null; parts?: { key: string; color: string; value: number }[] }

/**
 * A bar per day; hover, a tap (which stays after the finger lifts) or the arrow keys read a day. `readout` gives the figures of
 * a day and `describe` the same as text for screen readers. A dashed line marks each day with a release. A version label sits
 * above the line when it has room: the newest releases get theirs first. A label opens its version on the Versions tab. With
 * `zeroMark`, a value of 0 gets a thin bar, so that it does not look like a day without a value. A bar without parts has the `color`.
 */
function DailyBars({ bars, max, tick, title, releases, app, readout, describe, zeroMark, color = SINGLE }: {
  bars: Bar[]; max: number; tick: (value: number) => string; title: string; releases: ReleaseMark[]; app: string; readout: (i: number) => ReactNode; describe: (i: number) => string; zeroMark?: boolean; color?: string
}) {
  const [at, setAt] = useState<number | null>(null)
  // The labels need the plot's width in pixels to stay apart.
  const plot = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0)
  useEffect(() => {
    // The observer reports the first size as soon as it starts.
    const el = plot.current!, observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const shown = at === null ? null : bars[at]
  // Hover and the arrow keys render the chart often, so the chart calculates the release days only when the releases or the size change.
  const released = useMemo(() => {
    const byDay = new Map<string, ReleaseMark[]>()
    for (const r of releases) { const list = byDay.get(r.day); if (list) list.push(r); else byDay.set(r.day, [r]) }
    return byDay
  }, [releases])
  const { marked, labels } = useMemo(() => {
    const marked = bars.flatMap((d, i) => { const day = released.get(d.day); return day ? [{ i, width: labelWidth(labelText(day)) }] : [] })
    return { marked, labels: placeLabels(marked, bars.length, width) }
  }, [bars, released, width])
  const dayReleases = shown ? released.get(shown.day) ?? [] : []
  const move = (delta: number) => setAt((i) => Math.min(bars.length - 1, Math.max(0, (i ?? bars.length - 1) + delta)))
  return (
    <div className="audience-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4 focus-visible:ring-offset-card" tabIndex={0} role="group" aria-label={`${title}, last ${bars.length} days. Use the arrow keys to read a day.`}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
      onFocus={(e) => { if (e.target === e.currentTarget) setAt((i) => i ?? bars.length - 1) }} onBlur={() => setAt(null)} onPointerLeave={(e) => { if (e.pointerType !== "touch") setAt(null) }}>
      <span className="sr-only" aria-live="polite">{shown && `${utcDayLabel(shown.day)}: ${describe(at!)}${dayReleases.length ? `. Released ${releaseText(dayReleases)}` : ""}`}</span>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {marked.length > 0 && <>
          <div aria-hidden />
          <div className="release-labels relative mb-1 h-4 text-[10px] leading-4 text-muted-foreground">
            {labels.map(({ i, share, align }) => {
              // One release per label; the readout lists the others of the day.
              const day = released.get(bars[i].day)!, [m] = day, name = `Open ${releaseName(m)} on the Versions tab`
              return (
                // The ::after area makes the link easier to hit than its 10-pixel text.
                <a key={bars[i].day} href={href("apps", { app, tab: "versions", platform: m.platform, version: m.named ? m.version : undefined })} aria-label={name} title={name}
                  className={cn("absolute flex items-center gap-0.5 whitespace-nowrap rounded-sm outline-none after:absolute after:-inset-1 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring", align === "end" ? "-translate-x-full" : align === "center" && "-translate-x-1/2")} style={{ left: `${share * 100}%`, maxWidth: LABEL_WIDTH }}>
                  <PlatformIcon platform={m.platform} className="size-2.5 shrink-0" /><span className="truncate">{labelText(day)}</span>
                </a>
              )
            })}
          </div>
        </>}
        <div className="relative w-8 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
          {[max, max / 2, 0].map((value) => <span key={value} className="absolute right-0 translate-y-1/2 whitespace-nowrap leading-none" style={{ bottom: `${(value / max) * 100}%` }}>{tick(value)}</span>)}
        </div>
        <div ref={plot} className="relative h-44 border-b border-border">
          <span className="absolute inset-x-0 top-0 border-t border-border/60" aria-hidden /><span className="absolute inset-x-0 top-1/2 border-t border-border/60" aria-hidden />
          <div className={cn("relative flex h-full items-end", bars.length > 60 ? "gap-px" : "gap-[2px]")}>
            {bars.map((d, i) => (
              <div key={d.day} data-day={d.day} className={cn("relative flex h-full min-w-0 flex-1 items-end justify-center", at === i && "bg-muted/70")} onPointerEnter={() => setAt(i)}>
                {released.has(d.day) && <span className="release-line pointer-events-none absolute inset-y-0 left-1/2 z-[1] border-l border-dashed border-foreground/50" aria-hidden />}
                <div className={cn("flex w-full max-w-6 flex-col-reverse gap-px overflow-hidden rounded-t-[4px] transition-opacity", !d.parts && d.value !== null && color, at !== null && at !== i && "opacity-60")} style={{ height: d.value ? `${Math.max(2, (d.value / max) * 100)}%` : zeroMark && d.value === 0 ? 2 : 0 }}>
                  {d.parts?.map((p) => p.value > 0 && <span key={p.key} data-series={p.key} className={cn("block min-h-0 basis-0", p.color)} style={{ flexGrow: p.value }} />)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{utcDayLabel(bars[0].day)}</span><span>Today so far</span></div>
      </div>
      {shown && (
        <div className={cn("chart-readout pointer-events-none absolute z-10 w-52 rounded-md border bg-popover px-3 py-2 text-xs shadow-md", marked.length ? "top-7" : "top-2")}
          style={at! >= bars.length / 2 ? { right: `calc((100% - 2.5rem) * ${1 - at! / bars.length} + 0.5rem)` } : { left: `calc(2.5rem + (100% - 2.5rem) * ${(at! + 1) / bars.length} + 0.5rem)` }}>
          <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{utcDayLabel(shown.day)}</div>
          {readout(at!)}
          {dayReleases.length > 0 && <div className="mt-1.5 flex items-start gap-1.5 border-t pt-1.5"><Rocket className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span>Released {releaseText(dayReleases)}</span></div>}
        </div>
      )}
    </div>
  )
}

/** A line of the readout: a series' color, its figure and its name. */
export const ReadoutLine = ({ color, value, label }: { color: string; value: string; label: string }) => (
  <div className="mt-0.5 flex items-center gap-1.5"><span className={cn("h-0.5 w-3 shrink-0 rounded-full", color)} /><b className="font-semibold tabular-nums">{value}</b><span className="text-muted-foreground">{label}</span></div>
)

type LegendItem = { key: string; label: string; color: string; value: string; note?: string }
type DayTable = { head: string[]; rows: { day: string; cells: string[] }[] }

/** A chart card: the title and the main figure, a control, the legend, the chart and the daily figures. */
export function ChartCard({ title, icon: Icon, description, figure, control, legend, legendLabel, table, wide, children }: {
  title: string; icon: LucideIcon; description: ReactNode; figure: ReactNode; control?: ReactNode; legend: LegendItem[]; legendLabel: string; table: DayTable; wide?: boolean; children: ReactNode
}) {
  return (
    <section className={cn("audience-card min-w-0 rounded-lg border bg-card", wide && "lg:col-span-2")} aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3 sm:flex-nowrap">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />{title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="sm:shrink-0 sm:text-right">{figure}</div>
      </header>
      <div className="px-4 py-3">
        {control}
        {legend.length > 0 && (
          <ul className="audience-legend mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs" aria-label={legendLabel}>
            {legend.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-[3px]", s.color)} aria-hidden />{s.label} <b className="font-semibold tabular-nums">{s.value}</b>
                {s.note && <span className="tabular-nums text-muted-foreground">{s.note}</span>}</li>
            ))}
          </ul>
        )}
        {children}
        <details className="mt-3 text-xs">
          <summary className="w-fit cursor-pointer rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Daily figures</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-md border" role="region" aria-label={`${title} by day`} tabIndex={0}>
            <table className="w-full text-right tabular-nums">
              <thead className="sticky top-0 bg-muted"><tr><th scope="col" className={cn(CELL, "text-left font-medium")}>Day (UTC)</th>{table.head.map((h) => <th key={h} scope="col" className={cn(CELL, "font-medium")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y">{[...table.rows].reverse().map((r) => <tr key={r.day}><th scope="row" className={cn(CELL, "text-left font-normal sm:whitespace-nowrap")}>{utcDayLabel(r.day)}</th>{r.cells.map((c, i) => <td key={i} className={cn(CELL, i === 0 && "font-semibold")}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  )
}

/** The main figure of a card and its change from the period before. */
export const Figure = ({ value, note, change, extra }: { value: string; note: string; change?: ReactNode; extra?: ReactNode }) => (
  <>
    <p><b className="audience-average text-xl font-semibold">{value}</b> <span className="text-xs text-muted-foreground">{note}</span></p>
    {change && <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground sm:justify-end">{change}</p>}
    {extra}
  </>
)

type CardProps = { title: string; icon: LucideIcon; description: ReactNode; noun: string; releases: ReleaseMark[]; app: string; wide?: boolean }

/** Counts per day, stacked by platform or source. */
function CountCard({ view, perUser, ...card }: CardProps & { view: AudienceView; perUser?: number | null }) {
  const { days, series, previous } = view
  // One platform or source still needs its name: a bar's color alone does not say "Unknown".
  const named = series.some((s) => s.key !== "total")
  return (
    <ChartCard {...card} legendLabel={`${card.title}, average a day`}
      figure={<Figure value={average(view.average)} note="a day on average"
        change={previous !== null && <><ChangeTag change={relativeChange(view.average, previous, "number")} delta={Math.round((view.average - previous) * 10) / 10} format="average" /><span>vs {average(previous)} in the period before</span></>}
        extra={perUser != null && <p className="per-user text-xs text-muted-foreground"><b className="font-semibold text-foreground tabular-nums">{average(perUser)}</b> per active user</p>} />}
      legend={named ? series.map((s) => ({ ...s, value: average(s.average), note: view.average > 0 ? percent(s.average / view.average) : undefined })) : []}
      table={{ head: ["Total", ...(series.length > 1 ? series.map((s) => s.label) : [])], rows: days.map((d) => ({ day: d.day, cells: [d.total, ...(series.length > 1 ? d.parts : [])].map(number) })) }}>
      <DailyBars title={card.title} releases={card.releases} app={card.app} max={axisMax(Math.max(...days.map((d) => d.total)))} tick={number}
        bars={days.map((d) => ({ day: d.day, value: d.total, parts: series.map((s, n) => ({ key: s.key, color: s.color, value: d.parts[n] })) }))}
        describe={(i) => `${number(days[i].total)} ${card.noun}${series.length > 1 ? `, ${series.map((s, n) => `${s.label} ${number(days[i].parts[n])}`).join(", ")}` : ""}`}
        readout={(i) => <>
          <div className="mt-1"><b className="font-semibold tabular-nums">{number(days[i].total)}</b> <span className="text-muted-foreground">{card.noun}</span></div>
          {series.length > 1 && series.map((s, n) => <ReadoutLine key={s.key} color={s.color} value={number(days[i].parts[n])} label={s.label} />)}
        </>} />
    </ChartCard>
  )
}

/** A share per day: one bar for the platforms or sources the chart shows, with each one's share in the legend and the readout. */
function RateCard({ view, note, empty, control, ...card }: CardProps & { view: RateView; note: string; empty: string; control?: ReactNode }) {
  const { days, series, rate, previous } = view
  const named = series.some((s) => s.key !== "total"), split = series.length > 1
  const known = days.some((d) => d.known && d.den)
  return (
    <ChartCard {...card} control={control} legendLabel={`${card.title}, share in the period`}
      figure={<Figure value={shareText(rate)} note={note}
        change={rate !== null && previous !== null && <><ChangeTag delta={Math.round((rate - previous) * 1000) / 1000} format="points" /><span>vs {percent(previous)} in the period before</span></>} />}
      legend={named ? series.map((s) => ({ key: s.key, label: s.label, color: s.color, value: shareText(share(s)), note: `of ${number(s.den)}` })) : []}
      table={{ head: ["Share", card.noun[0].toUpperCase() + card.noun.slice(1), ...(split ? series.map((s) => s.label) : [])],
        rows: days.filter((d) => d.known).map((d) => ({ day: d.day, cells: [shareText(share(d)), `${number(d.num)} of ${number(d.den)}`, ...(split ? d.parts.map((p) => shareText(share(p))) : [])] })) }}>
      {known ? (
        <DailyBars title={card.title} releases={card.releases} app={card.app} max={shareMax(Math.max(...days.map((d) => share(d) ?? 0)))} tick={percent} zeroMark color={series.length === 1 ? series[0].color : undefined}
          bars={days.map((d) => ({ day: d.day, value: share(d) }))}
          describe={(i) => days[i].den ? `${percent(share(days[i])!)}, ${number(days[i].num)} of ${number(days[i].den)} ${card.noun}${split ? `, ${series.map((s, n) => `${s.label} ${shareText(share(days[i].parts[n]))}`).join(", ")}` : ""}` : days[i].known ? `no ${card.noun}` : "not known yet"}
          readout={(i) => {
            const d = days[i]
            if (!d.den) return <div className="mt-1 text-muted-foreground">{d.known ? `No ${card.noun}` : "Not known yet"}</div>
            return <>
              <div className="mt-1"><b className="font-semibold tabular-nums">{percent(share(d)!)}</b> <span className="text-muted-foreground">{number(d.num)} of {number(d.den)} {card.noun}</span></div>
              {split && series.map((s, n) => d.parts[n].den > 0 && <ReadoutLine key={s.key} color={s.color} value={percent(share(d.parts[n])!)} label={s.label} />)}
            </>
          }} />
      ) : <p className="rate-empty flex h-44 items-center justify-center rounded-md border border-dashed px-4 text-center text-xs text-muted-foreground">{empty}</p>}
    </ChartCard>
  )
}

/** A time per day in seconds, with each platform's time in the legend and the readout. */
function TimeCard({ view, quantile, control, empty, ...card }: CardProps & { view: TimeView; quantile: (typeof QUANTILES)[number]; control: ReactNode; empty: string }) {
  const { days, series, average: mean, previous } = view
  const label = QUANTILE_LABEL[quantile].toLowerCase()
  const text = (v: number | null) => (v === null ? "None" : seconds(v))
  return (
    <ChartCard {...card} control={control} legendLabel={`${card.title}, ${label} on average`}
      figure={<Figure value={text(mean)} note={`${label} on average`}
        change={mean !== null && previous !== null && <><ChangeTag delta={Math.round((mean - previous) * 10) / 10} format="seconds" better="down" /><span>vs {seconds(previous)} in the period before</span></>} />}
      legend={series.length > 1 ? series.map((s) => ({ key: s.key, label: s.label, color: s.color, value: text(s.value) })) : []}
      table={{ head: [QUANTILE_LABEL[quantile], card.noun[0].toUpperCase() + card.noun.slice(1), ...(series.length > 1 ? series.map((s) => s.label) : [])],
        rows: days.filter((d) => d.runs).map((d) => ({ day: d.day, cells: [text(d.value), number(d.runs), ...(series.length > 1 ? d.parts.map(text) : [])] })) }}>
      {days.some((d) => d.value !== null) ? <DailyBars title={card.title} releases={card.releases} app={card.app} max={axisMax(Math.max(...days.map((d) => d.value ?? 0)))} tick={(v) => `${number(v)} s`} color={series.length === 1 ? series[0].color : undefined}
        bars={days.map((d) => ({ day: d.day, value: d.value }))}
        describe={(i) => days[i].value === null ? `no ${card.noun}` : `${label} ${seconds(days[i].value!)}, ${number(days[i].runs)} ${card.noun}${series.length > 1 ? `, ${series.flatMap((s, n) => days[i].parts[n] === null ? [] : [`${s.label} ${seconds(days[i].parts[n]!)}`]).join(", ")}` : ""}`}
        readout={(i) => {
          const d = days[i]
          if (d.value === null) return <div className="mt-1 text-muted-foreground">No {card.noun}</div>
          return <>
            <div className="mt-1"><b className="font-semibold tabular-nums">{seconds(d.value)}</b> <span className="text-muted-foreground">{label}, {number(d.runs)} {card.noun}</span></div>
            {series.length > 1 && series.map((s, n) => d.parts[n] !== null && <ReadoutLine key={s.key} color={s.color} value={seconds(d.parts[n]!)} label={s.label} />)}
          </>
        }} /> : <p className="rate-empty flex h-44 items-center justify-center rounded-md border border-dashed px-4 text-center text-xs text-muted-foreground">{empty}</p>}
    </ChartCard>
  )
}

/** A small switch inside a card, such as the day of the return or the quantile of a time. */
function CardSwitch<T extends string>({ label, value, values, names, onChange }: { label: string; value: T; values: readonly T[]; names: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label} className="mb-3">
      {values.map((v) => <ToggleGroupItem key={v} value={v}>{names[v]}</ToggleGroupItem>)}
    </ToggleGroup>
  )
}

/** An app's usage over time: the people and the paying customers active each day, new people and how many stay, and what they do with the app. */
export function AnalyticsTab({ app }: { app: App }) {
  const query = useAudience(app.id), usage = useAnalytics().data, events = useLiveReleaseEvents(app.id).data
  const [range, setRange] = useParam("range", "30d", RANGES)
  const [by, setBy] = useParam<Breakdown>("by", "platform", BREAKDOWNS)
  const [asked, setPlatform] = useParam<string>("platform", "all")
  const [back, setBack] = useParam("return", "d1", RETURNS)
  const [quantile, setQuantile] = useParam("time", "p50", QUANTILES)
  const allReleases = useMemo(() => releaseMarks(events ?? [], app.id), [events, app.id])
  // /api/analytics holds every app's usage rows, so the outcomes and timings are picked out only when that data changes.
  const outcomes = useMemo(() => OUTCOMES.map((o) => ({ ...o, days: outcomeDays(usage?.days ?? [], app.id, o.event), attempts: successRows(usage?.days ?? [], app.id, o.event, o.failure) }))
    .filter((o) => o.days.some((d) => d.users) || o.attempts.length), [usage, app.id])
  const timings = useMemo(() => TIMINGS.map((t) => ({ ...t, rows: timeRows(usage?.days ?? [], app.id, t.name) })).filter((t) => t.rows.length), [usage, app.id])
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
  const marks = <T extends { day: string; platform: string }>(list: T[], has: (row: T) => boolean) => releasesWithData(platformReleases, list, has, since)
  // PostHog events carry no source, so a source breakdown shows their total.
  const bySource = by === "source", eventsBy = bySource ? "total" : by, notBySource = (text: string) => (bySource ? `${text} Not split by source.` : text)
  const installed = rows.some((r) => r.installs), activation = ACTIVATION[app.slug]
  const cohort = (part: Cohort) => rateView(cohortRows(rows, part), by, platform, count, cohortLast(part))
  // A cohort chart has bars only up to the last install day that is known.
  const cohortMarks = (part: Cohort) => marks(rows, (r) => !!r.installs && r.day <= cohortLast(part))
  const card = { app: app.slug }
  return (
    <div className="analytics-tab grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:col-span-2">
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
        <p className="audience-note text-xs text-muted-foreground lg:col-span-2">
          Ads are people Apple Ads brought. Organic are people Apple reports without an ad. Unknown are people without a report: Android has none, Mac has almost none, and on iOS the app must ask Apple.
          {!asksApple && <> {app.name} does not report organic installs, so organic people are in Unknown.</>}
          {asksApple && platform === "all" && platforms.length > 1 && platforms.includes("ios") && <> <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setPlatform("ios")}>Show iOS only</button></>}
        </p>
      )}
      <CountCard {...card} wide title="Daily active users" icon={Users} description="People who used the app that day" view={users} noun="active users" releases={marks(rows, (r) => r.users > 0)} />
      {rows.some((r) => r.customers !== null)
        ? <CountCard {...card} wide title="Daily active customers" icon={CreditCard} description="Active users with a paid plan or purchase that day, without trials and free access" view={customers} noun="active customers" releases={marks(rows, (r) => (r.customers ?? 0) > 0)} />
        : <p className="text-sm text-muted-foreground lg:col-span-2">Daily active customers need a RevenueCat project for this app.</p>}
      {installed && <>
        <CountCard {...card} wide title="New users" icon={UserPlus} description="People who installed the app that day, on the platform of their first install" view={audienceView(rows, "installs", by, platform, count)} noun="new users" releases={marks(rows, (r) => !!r.installs)} />
        {activation && (
          <RateCard {...card} title="Activation" icon={Sparkles} description={`New users who ${activation} in the 24 hours after the install`} view={cohort("activated")} note="of new users" noun="new users"
            empty="No new users in this period yet." releases={cohortMarks("activated")} />
        )}
        <RateCard {...card} wide={!activation} title="Retention" icon={Repeat} view={cohort(back)} note={`came back on day ${RETURN_DAYS[back]}`} noun="new users" releases={cohortMarks(back)}
          description={`New users who used the app again ${RETURN_DAYS[back] === 1 ? "the day after the install day" : `${RETURN_DAYS[back]} days after the install day`}. Each bar is the day of the install.`}
          empty={`Day ${RETURN_DAYS[back]} is known ${RETURN_DAYS[back] + 1} days after the install day.${back === "d30" && range === "30d" ? " Select 90d to see it." : ""}`}
          control={<CardSwitch label="Day of the return" value={back} values={RETURNS} names={RETURN_NAMES} onChange={setBack} />} />
      </>}
      {outcomes.map((o) => {
        // A platform that sends no failure event has no success share.
        const failing = o.attempts.some((r) => onPlatform(platform, [r.platform]))
        return [
          <CountCard key={o.event} {...card} wide={!failing} title={o.title} icon={OUTCOME_ICON[o.event]} description={notBySource(o.description)} noun={o.noun}
            view={audienceView(o.days, "users", eventsBy, platform, count)} perUser={perActiveUser(o.days, rows, platform, count)}
            releases={marks(o.days, (d) => d.users > 0)} />,
          failing && (
            <RateCard key={`${o.event}-success`} {...card} title={o.success} icon={CircleCheck} view={rateView(o.attempts, eventsBy, platform, count)} note="without an error" noun={o.tries} empty={`No ${o.tries} in this period.`}
              description={notBySource(`${o.title} out of all ${o.tries}, without the ones the person stopped. The share does not count platforms that never reported an error.`)}
              releases={marks(o.attempts, (r) => r.den > 0)} />
          ),
        ]
      })}
      {/* A platform that never sends the timing gets no card. */}
      {timings.filter((t) => t.rows.some((r) => r.platform === platform)).map((t) => (
        <TimeCard key={t.name} {...card} wide title={t.title} icon={Timer} description={notBySource(t.description)} noun={t.noun}
          view={timeView(t.rows, quantile, by === "platform", platform, count)} quantile={quantile} empty={`No ${t.noun} with a time on this platform in this period.`} releases={marks(t.rows, (r) => r.runs > 0)}
          control={<CardSwitch label="Quantile" value={quantile} values={QUANTILES} names={QUANTILE_LABEL} onChange={setQuantile} />} />
      ))}
      <p className="text-xs text-muted-foreground lg:col-span-2">Days are UTC. In the people charts, each person counts once a day, on the platform they used last. New users count on the day and platform of their install. Averages leave out today. Dashed lines mark the days a version went live in its store. Select a version above a line to open it on the Versions tab.</p>
    </div>
  )
}
