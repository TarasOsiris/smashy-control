import { useMemo, useState } from "react"
import { CalendarDays, TrendingUp } from "lucide-react"
import { axisMax } from "@/lib/audience"
import { countryName } from "@/lib/countries"
import { shortDate, utcDay } from "@/lib/customers"
import { dayLabel, number } from "@/lib/format"
import { reviewGrowth, type ReviewsData, type Review } from "@/lib/insights"
import { useParam } from "@/lib/router"
import { cn } from "@/lib/utils"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChartCard, Figure, ReadoutLine } from "./analytics"

const RANGES = ["30", "90", "180"] as const
/** The days are UTC days, as the import stores them. */
const label = (day: string) => dayLabel(day, utcDay(Date.now()))
const noun = (n: number, word: string) => (Math.abs(n) === 1 ? word : `${word}s`)
const signed = (n: number) => (n > 0 ? `+${number(n)}` : n < 0 ? `−${number(-n)}` : "0")

/** The total number of written reviews and, on the App Store, of star ratings at the end of each day. */
export function ReviewGrowth({ data, appId, store }: { data: ReviewsData; appId: number; store: Review["store"] }) {
  const [rangeParam, setRange] = useParam("range", "90", RANGES), range = Number(rangeParam), [at, setAt] = useState<number | null>(null)
  const g = useMemo(() => reviewGrowth(data, appId, store, range), [data, appId, store, range])
  const { days } = g, last = days[days.length - 1], rated = last.ratings !== null
  const max = axisMax(Math.max(...days.map((d) => Math.max(d.reviews, d.ratings ?? 0))))
  const series = [
    { key: "reviews", label: "Written reviews", bg: "bg-viz-1", stroke: "stroke-viz-1", values: days.map((d): number | null => d.reviews) },
    ...(rated ? [{ key: "ratings", label: "Star ratings", bg: "bg-viz-2", stroke: "stroke-viz-2", values: days.map((d) => d.ratings) }] : []),
  ]
  const shown = at === null ? null : days[at]
  const move = (delta: number) => setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + delta)))
  // Each day is a flat step as wide as its column, so a new review is a clear jump.
  const path = (values: (number | null)[]) => values.map((v, i) => (v === null ? "" : `${i && values[i - 1] !== null ? "L" : "M"}${i},${max - v} H${i + 1}`)).join(" ")
  const countries = (data.summary ?? []).filter((s) => s.appId === appId).flatMap((s) => s.countries).filter((c, i, all) => all.indexOf(c) === i).map(countryName)
  const since = g.ratingsSince && g.ratingsSince > days[0].day ? `since ${shortDate(Date.parse(`${g.ratingsSince}T12:00:00Z`))}` : `in ${range} days`
  return (
    <ChartCard title="Review growth" icon={TrendingUp} legendLabel="Totals today"
      description={store === "play" ? "Total written reviews that the panel collected. Google Play lists only the reviews of the last week, so older ones can be missing."
        : `Total written reviews from all countries${rated ? `, and total star ratings from ${countries.join(", ")}` : ""}.`}
      figure={<Figure value={signed(g.newReviews)} note={`written ${noun(g.newReviews, "review")} in ${range} days`}
        extra={<p className="text-xs text-muted-foreground">{rated ? `${signed(g.newRatings)} star ${noun(g.newRatings, "rating")} ${since}` : `${number(last.reviews)} in total`}</p>} />}
      control={<ToggleGroup type="single" variant="outline" size="sm" value={rangeParam} onValueChange={(v) => { if (v) { setRange(v as typeof rangeParam); setAt(null) } }} aria-label="Range" className="mb-3">{RANGES.map((r) => <ToggleGroupItem key={r} value={r}>{r} days</ToggleGroupItem>)}</ToggleGroup>}
      legend={rated ? series.map((s) => ({ key: s.key, label: s.label, color: s.bg, value: number(s.values[s.values.length - 1]) })) : []}
      table={{ head: ["Written reviews", "New", ...(rated ? ["Star ratings"] : [])], rows: days.map((d) => ({ day: d.day, cells: [number(d.reviews), number(d.added), ...(rated ? [d.ratings === null ? "—" : number(d.ratings)] : [])] })) }}>
      <div className="growth-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4 focus-visible:ring-offset-card" tabIndex={0} role="group" aria-label={`Review growth, last ${range} days. Use the arrow keys to read a day.`}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
        onFocus={() => setAt((i) => i ?? days.length - 1)} onBlur={() => setAt(null)} onPointerLeave={(e) => { if (e.pointerType !== "touch") setAt(null) }}>
        <span className="sr-only" aria-live="polite">{shown && `${label(shown.day)}: ${number(shown.reviews)} written reviews, ${number(shown.added)} new${shown.ratings === null ? "" : `, ${number(shown.ratings)} star ratings`}`}</span>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
          <div className="relative w-8 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
            {[max, max / 2, 0].map((v) => <span key={v} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(v / max) * 100}%` }}>{number(v)}</span>)}
          </div>
          <div className="relative h-44 border-b border-border">
            <span className="absolute inset-x-0 top-0 border-t border-border/60" aria-hidden /><span className="absolute inset-x-0 top-1/2 border-t border-border/60" aria-hidden />
            <div className="absolute inset-0 flex">{days.map((d, i) => <div key={d.day} data-day={d.day} className={cn("h-full min-w-0 flex-1", at === i && "bg-muted")} onPointerEnter={() => setAt(i)} />)}</div>
            <svg viewBox={`0 0 ${days.length} ${max}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
              {series.map((s) => <path key={s.key} data-series={s.key} d={path(s.values)} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className={s.stroke} />)}
            </svg>
            {at !== null && series.map((s) => s.values[at] !== null && <span key={s.key} aria-hidden className={cn("pointer-events-none absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-card", s.bg)} style={{ left: `${((at + 0.5) / days.length) * 100}%`, bottom: `${(s.values[at]! / max) * 100}%` }} />)}
          </div>
          <div className="col-start-2 mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{label(days[0].day)}</span><span>Today so far</span></div>
        </div>
        {shown && (
          <div className="chart-readout pointer-events-none absolute top-2 z-10 w-52 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
            style={at! >= days.length / 2 ? { right: `calc((100% - 2.5rem) * ${1 - at! / days.length} + 0.5rem)` } : { left: `calc(2.5rem + (100% - 2.5rem) * ${(at! + 1) / days.length} + 0.5rem)` }}>
            <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{label(shown.day)}</div>
            <ReadoutLine color="bg-viz-1" value={number(shown.reviews)} label={`written ${noun(shown.reviews, "review")}${shown.added ? ` (${number(shown.added)} new)` : ""}`} />
            {shown.ratings !== null && <ReadoutLine color="bg-viz-2" value={number(shown.ratings)} label={`star ${noun(shown.ratings, "rating")}`} />}
          </div>
        )}
      </div>
    </ChartCard>
  )
}
