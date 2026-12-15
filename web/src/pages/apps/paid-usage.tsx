import { useCallback, type RefObject } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { StoreIcon } from "@/components/platform-icon"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { customerName } from "@/lib/applog"
import { countryCode, countryName, flag } from "@/lib/countries"
import { activitySeries, contact, currentPlan, customerState, isGrant, isPaying, locationCountry, matchesSearch, utcDay, type Customer } from "@/lib/customers"
import { plural } from "@/lib/format"
import { hrefWith, setParams, useParam, useRoute } from "@/lib/router"
import { cn } from "@/lib/utils"
import { RC_STORES } from "./log"

const periods = ["7", "14", "30", "90", "180"] as const
const metrics = ["events", "sessions"] as const
const pageSize = 50
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" })
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
const count = new Intl.NumberFormat().format
const shades = [
  "bg-muted/60 text-muted-foreground",
  "bg-blue-100 text-blue-950 dark:bg-blue-950 dark:text-blue-100",
  "bg-blue-200 text-blue-950 dark:bg-blue-900 dark:text-blue-100",
  "bg-blue-400 text-blue-950 dark:bg-blue-700 dark:text-white",
  "bg-blue-700 text-white dark:bg-blue-400 dark:text-slate-950",
]

const groups = [
  { key: "very", label: "Very active", color: "bg-teal-600 dark:bg-teal-400" },
  { key: "active", label: "Active", color: "bg-blue-500 dark:bg-blue-400" },
  { key: "dormant", label: "Dormant", color: "bg-amber-500 dark:bg-amber-400" },
  { key: "unknown", label: "Unknown", color: "bg-slate-400 dark:bg-slate-500" },
] as const
type ActivityGroup = typeof groups[number]["key"]
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 })

/** The chart covers all search matches. The daily totals cover the selected group on all pages. */
function usageRows(customers: Customer[], days: number, selected: ActivityGroup | undefined) {
  const now = Date.now()
  const dates = activitySeries(undefined, days, now).reverse().map(({ day }) => ({ day, active: 0, checked: 0 }))
  const today = dates[0].day, threshold = Math.ceil(days / 2)
  const totals = { very: 0, active: 0, dormant: 0, unknown: 0 }
  const rows = []
  let missing = 0
  for (const customer of customers) {
    const daily = customer.posthog?.daily
    const checked = daily?.length ? utcDay(customer.posthogChecked || now) : ""
    const byDay = new Map(daily?.map((item) => [item[0], item]))
    let active = 0
    for (const { day } of dates) if (byDay.get(day)?.[1]) active++
    const hasData = active > 0 || checked >= dates[days - 1].day
    if (!hasData) missing++
    const complete = !!customer.posthogChecked && checked >= today
    const group = active ? (active >= threshold ? "very" : "active") : (complete ? "dormant" : "unknown")
    totals[group]++
    if (selected && group !== selected) continue
    for (const column of dates) {
      const events = byDay.get(column.day)?.[1]
      if (column.day <= checked || events) column.checked++
      if (events) column.active++
    }
    rows.push({ customer, byDay, checked, active, hasData })
  }
  rows.sort((a, b) => b.active - a.active || Number(b.hasData) - Number(a.hasData) || b.customer.spent - a.customer.spent)
  return { rows, dates, totals, threshold, missing }
}

function ActivityBreakdown({ totals, total, threshold, selected }: {
  totals: Record<ActivityGroup, number>; total: number; threshold: number; selected?: ActivityGroup
}) {
  const rules = { very: `${threshold}+ active days`, active: `1–${threshold - 1} active days`, dormant: "0 active days", unknown: "Gaps and no events" }
  return (
    <div role="group" aria-label="Customer activity" className="rounded-lg border bg-card p-3">
      <p className="mb-2 text-xs text-muted-foreground">Select a group to filter the table.</p>
      <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
        {groups.map(({ key, color }) => <span key={key} className={color} style={{ flexGrow: totals[key] }} />)}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1 lg:grid-cols-4">
        {groups.map(({ key, label, color }) => (
          <button key={key} type="button" aria-pressed={selected === key} disabled={!totals[key] && selected !== key}
            aria-label={`${label}, ${plural(totals[key], "customer")}, ${percent.format(totals[key] / total)}, ${rules[key]}`}
            onClick={() => setParams({ activity: selected === key ? null : key, page: null })}
            className="rounded-md border border-transparent p-2 text-left enabled:cursor-pointer enabled:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-foreground/40 aria-pressed:bg-muted">
            <span className="flex items-center gap-1.5 font-medium"><span className={cn("size-2.5 rounded-full", color)} />{label}</span>
            <span className="flex items-baseline gap-2 tabular-nums">
              <strong className="text-lg font-semibold">{count(totals[key])}</strong>
              <span className="text-xs text-muted-foreground">{percent.format(totals[key] / total)}</span>
            </span>
            <span className="block text-xs text-muted-foreground">{rules[key]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function CustomerIdentity({ customer, name }: { customer: Customer; name: string }) {
  const plan = currentPlan(customer)
  const purchase = customer.revenuecat?.purchases?.find((p) => p.status !== "refunded")
  const payment = plan?.access && !isGrant(plan) ? plan : purchase ?? plan
  const location = countryCode(locationCountry(customer))
  const country = location || countryCode(payment?.country)
  const countryLabel = location ? countryName(country) : `Store country · ${countryName(country)}`
  const store = payment?.store === "play" ? "play_store" : payment?.store
  const showStore = store === "app_store" || store === "mac_app_store" || store === "play_store"
  return (
    <span className="flex items-center gap-1.5 text-sm font-medium">
      {country && <span role="img" aria-label={countryLabel} title={countryLabel} className="shrink-0 text-base leading-none">{flag(country)}</span>}
      {showStore && <span role="img" aria-label={RC_STORES[store]} title={RC_STORES[store]} className="shrink-0"><StoreIcon store={store} className="size-4" /></span>}
      <span className="min-w-0 wrap-anywhere max-sm:line-clamp-2 sm:truncate">{name}</span>
    </span>
  )
}

function dataGap(c: Customer, connected: boolean) {
  if (c.posthog?.daily?.length) return "No recent import"
  if (!connected) return "No PostHog project"
  if (c.posthog) return "No daily data"
  return c.posthogChecked ? "No matched events" : "Import pending"
}

export function PaidUsage({ customers, search, connected, scroll }: {
  customers: Customer[]; search: string; connected: boolean; scroll: RefObject<{ view: string; left: number; top: number }>
}) {
  const route = useRoute()
  const [period] = useParam("days", "14", periods)
  const [metric, setMetric] = useParam("metric", "events", metrics)
  const paid = customers.filter(isPaying)
  const matches = search ? paid.filter((c) => matchesSearch(c, search)) : paid
  const selected = groups.find((g) => g.key === route.params.get("activity"))
  const { rows, dates, totals, threshold, missing } = usageRows(matches, Number(period), selected?.key)
  const pages = Math.ceil(rows.length / pageSize)
  const page = Math.min(pages, Math.max(1, Math.floor(Number(route.params.get("page"))) || 1))
  const start = (page - 1) * pageSize
  // Keep both axes on return from a portrait. A new page, group, period or search starts at the first cell.
  const view = `${page}:${period}:${selected?.key}:${search}`
  const table = useCallback((box: HTMLDivElement | null) => {
    if (!box) return
    box.scrollLeft = scroll.current.view === view ? scroll.current.left : 0
    box.scrollTop = scroll.current.view === view ? scroll.current.top : 0
    return () => { scroll.current = { view, left: box.scrollLeft, top: box.scrollTop } }
  }, [scroll, view])
  const levels = metric === "events" ? [1, 10, 50, 100] : [1, 2, 3, 5]

  if (!matches.length) return (
    <Empty className="border"><EmptyHeader>
      <EmptyTitle>{paid.length ? "No paid customers match this search" : "No paid customers yet"}</EmptyTitle>
      <EmptyDescription>{paid.length ? "Clear the search to see paid customers." : "This page shows current subscribers and customers who paid for permanent access."}</EmptyDescription>
    </EmptyHeader></Empty>
  )
  return (
    <section aria-label="Daily usage" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Daily usage by paid customer</h2>
          <p role="status" className="text-sm text-muted-foreground">{plural(matches.length, "customer")} · Last {period} days · {count(totals.very + totals.active)} with events · {count(missing)} without daily data</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ToggleGroup type="single" variant="outline" spacing={0} value={metric} onValueChange={(v) => v && setMetric(v as typeof metric)} aria-label="Daily count">
            <ToggleGroupItem value="events">Events</ToggleGroupItem><ToggleGroupItem value="sessions">Sessions</ToggleGroupItem>
          </ToggleGroup>
          <ToggleGroup type="single" variant="outline" spacing={0} value={period} onValueChange={(v) => v && setParams({ days: v === "14" ? null : v, page: null })} aria-label="Usage period">
            {periods.map((p) => <ToggleGroupItem key={p} value={p}>{p}d</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
      </div>
      <ActivityBreakdown totals={totals} total={matches.length} threshold={threshold} selected={selected?.key} />
      {selected && (
        <div className="flex items-center gap-3">
          <span role="status" className="font-medium">{selected.label} · {plural(rows.length, "customer")}</span>
          <Button size="sm" variant="outline" onClick={() => setParams({ activity: null, page: null })}>All groups</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span>Daily {metric} (UTC)</span>
        {levels.map((n, i) => <span key={n} className={cn("rounded px-1.5 py-1", shades[i + 1])}>{n}+</span>)}
        <span>· Zero</span><span>— No data</span>
      </div>
      <div ref={table} role="region" aria-label="Daily counts by customer" tabIndex={0} className="max-h-[65dvh] scroll-pt-24 overflow-auto rounded-lg border focus-visible:ring-2 focus-visible:ring-ring">
        <table className="w-full border-separate border-spacing-0 text-center text-xs tabular-nums" aria-label={`Daily ${metric} in UTC`}>
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">Customer<span className="block text-muted-foreground">Active days</span></th>
              {dates.map(({ day }, i) => (
                <th key={day} scope="col" className="min-w-13 px-1 py-2 font-medium whitespace-nowrap" aria-label={day}>
                  <span className="block text-muted-foreground">{i ? weekday.format(Date.parse(day)) : "Today"}</span>{date.format(Date.parse(day))}
                </th>
              ))}
            </tr>
            <tr className="bg-muted">
              <th scope="row" className="sticky left-0 bg-muted px-3 py-2 text-left font-medium whitespace-nowrap">Active / with data</th>
              {dates.map(({ day, active, checked }) => <td key={day} className="font-semibold whitespace-nowrap" title={`${day} · ${active} active · ${checked} with data`}>{checked ? <>{count(active)}<span className="font-normal text-muted-foreground"> / {count(checked)}</span></> : "—"}</td>)}
            </tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={dates.length + 1} className="py-4 text-left"><span className="sticky left-3 text-muted-foreground">No customers in this group.</span></td></tr>}
            {rows.slice(start, start + pageSize).map(({ customer: c, byDay, active, checked, hasData }) => {
              const name = contact(c).name || customerName(c.id)
              const gap = dataGap(c, connected)
              return (
                <tr key={c.id} className="group hover:bg-muted/50">
                  <th scope="row" className="sticky left-0 border-b bg-card text-left font-normal group-hover:bg-muted">
                    <a href={hrefWith({ customer: c.id }, route)} title={`${name} · ${c.id}`} className="block w-36 px-3 py-2 hover:underline focus-visible:-outline-offset-2 sm:w-48">
                      <CustomerIdentity customer={c} name={name} />
                      <span className="block truncate text-muted-foreground">{hasData ? `${plural(active, "day")} · ${customerState(c).label}` : gap}</span>
                    </a>
                  </th>
                  {dates.map(({ day }) => {
                    const [, events = 0, sessions = 0] = byDay.get(day) ?? []
                    const value = metric === "events" ? events : sessions
                    const known = day <= checked || events > 0
                    const detail = events ? `${plural(events, "event")} · ${plural(sessions, "session")}` : "0 events · 0 sessions"
                    const label = `${day} · ${known ? detail : gap}`
                    return (
                      <td key={day} title={label} aria-label={label} className="border-b p-0.5">
                        <span className={cn("block rounded py-2 font-medium", known ? shades[levels.filter((n) => n <= value).length] : "text-muted-foreground")}>
                          {known ? value ? count(value) : "·" : "—"}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-xs">
          <Button variant="outline" disabled={page === 1} onClick={() => setParams({ page: String(page - 1) })}><ChevronLeft />Previous</Button>
          Page {page} of {pages}
          <Button variant="outline" disabled={page === pages} onClick={() => setParams({ page: String(page + 1) })}>Next<ChevronRight /></Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">A day is active if PostHog records an event. The table can include events before purchase. Today and the last import day can have partial counts.</p>
    </section>
  )
}
