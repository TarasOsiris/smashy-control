import { ArrowUpRight, CalendarClock, CalendarDays, CircleAlert, CircleCheck, Clock3, CreditCard, Gift, Hourglass, Repeat2, TimerOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { AppIcon } from "@/components/app-icon"
import { StoreIcon } from "@/components/platform-icon"
import { Skeleton } from "@/components/ui/skeleton"
import { customerName, storePlatform, type App } from "@/lib/applog"
import { customerHref } from "@/lib/customers"
import { clock, localDay, money, time } from "@/lib/format"
import { countryName, flag } from "@/lib/countries"
import type { CustomerSummary, UpcomingSubscription } from "@/lib/portfolio"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** The rest of today, followed by the next seven local calendar days. */
export function upcomingGroups(summaries: CustomerSummary[], apps: App[], platform = "all", now = Date.now()) {
  const today = localDay(now), end = new Date(now)
  end.setHours(0, 0, 0, 0)
  end.setDate(end.getDate() + 8)
  const rows = summaries.flatMap((s) => {
    const app = apps.find((a) => a.id === s.appId)
    return app ? (s.upcoming ?? []).filter((e) => e.at > now && e.at < end.getTime() && (platform === "all" || storePlatform(e.store) === platform)).map((e) => ({ ...e, app })) : []
  }).sort((a, b) => a.at - b.at)
  return [
    { label: "Later today", rows: rows.filter((e) => localDay(e.at) === today) },
    { label: "Next 7 days", rows: rows.filter((e) => localDay(e.at) !== today) },
  ]
}

/** Keep missing prices separate from the estimate and add amounts as whole cents. */
export function expectedRevenue(rows: UpcomingSubscription[]) {
  const charges = rows.filter((e) => e.kind === "charge")
  const priced = charges.filter((e) => typeof e.amountUsd === "number" && Number.isFinite(e.amountUsd) && e.amountUsd > 0)
  return { usd: priced.reduce((sum, e) => sum + Math.round(e.amountUsd! * 100), 0) / 100, unknown: charges.length - priced.length, priced: priced.length }
}

function RevenueTotal({ rows, label }: { rows: UpcomingSubscription[]; label: string }) {
  const total = expectedRevenue(rows)
  return <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
    <span className="text-xs text-muted-foreground">{label} · USD</span>
    <span className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{total.unknown && !total.priced ? "Amount unavailable" : `≈ ${money(total.usd)}`}</span>
    {total.unknown > 0 && <span className="w-full text-xs text-muted-foreground">{total.unknown} {total.unknown === 1 ? "charge has" : "charges have"} no price yet{total.priced > 0 ? " · excluded from total" : ""}</span>}
  </div>
}

export function UpcomingSubscriptions({ summaries, apps, platform = "all", error }: { summaries?: CustomerSummary[]; apps: App[]; platform?: string; error?: Error | null }) {
  const groups = summaries ? upcomingGroups(summaries, apps, platform) : []
  return <Card className="my-5 gap-0">
    <CardHeader className="border-b pb-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300"><CalendarClock className="size-5" aria-hidden /></span>
        <div className="min-w-0 space-y-1">
          <CardTitle>Upcoming charges and expirations</CardTitle>
          <CardDescription>Later today and the week ahead · cancelled plans excluded</CardDescription>
        </div>
      </div>
      {summaries && <div className="mt-3 rounded-lg border border-emerald-500/15 bg-emerald-500/5 px-3 py-2.5"><RevenueTotal rows={groups.flatMap((g) => g.rows)} label="Expected revenue · today + next 7 days" /></div>}
    </CardHeader>
    <CardContent className="pt-4">
      {error && <p role="alert" className="mb-4 flex items-center gap-2 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" aria-hidden />Couldn’t refresh upcoming subscriptions. {error.message}</p>}
      {!summaries ? error ? <p className="text-sm text-muted-foreground">Upcoming subscriptions are unavailable.</p> : <div aria-busy="true" aria-label="Loading upcoming subscriptions" className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div> : <div className="grid gap-4 md:grid-cols-2">
        {groups.map(({ label, rows }, groupIndex) => {
          const GroupIcon = groupIndex === 0 ? Clock3 : CalendarDays
          const charges = rows.filter((e) => e.kind === "charge").length
          return <section key={label} aria-label={label} className="min-w-0 overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b bg-muted/30 px-4 py-3">
              <h3 className="flex items-center gap-2 text-sm font-medium"><GroupIcon className="size-4 text-muted-foreground" aria-hidden />{label}<span className="rounded-md bg-background px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground ring-1 ring-border">{rows.length}</span></h3>
              {rows.length > 0 && <span className="text-xs text-muted-foreground">{charges} {charges === 1 ? "charge" : "charges"} · {rows.length - charges} {rows.length - charges === 1 ? "expiration" : "expirations"}</span>}
            </div>
            <div className="border-b px-4 py-2.5"><RevenueTotal rows={rows} label="Expected revenue" /></div>
            {rows.length ? <ul className="max-h-80 divide-y overflow-y-auto">{rows.map((e, i) => {
              const expires = e.kind === "expiration"
              const EventIcon = expires ? TimerOff : e.trial ? Hourglass : Repeat2
              return <li key={`${e.app.id}-${e.customer}-${e.product}-${e.at}-${i}`}>
                <a href={customerHref(e.app.slug, e.customer)} aria-label={customerName(e.customer)} className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <AppIcon app={e.app} className="mt-0.5 size-9" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      {flag(e.country) && <span role="img" aria-label={countryName(e.country)} title={countryName(e.country)} className="shrink-0 text-base leading-none">{flag(e.country)}</span>}
                      <span className="min-w-0 flex-1 truncate text-sm font-medium group-hover:underline" title={e.customer}>{customerName(e.customer)}</span>
                      {!expires && <span title={!e.amountUsd ? "Price not yet available" : e.priceSource === "last_charge" ? "Estimated from this customer's last charge for this plan (USD)" : "Estimated from the product's indicative price (USD)"} className={cn("shrink-0 text-sm font-semibold tabular-nums", e.amountUsd ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>{typeof e.amountUsd === "number" && e.amountUsd > 0 ? `≈ ${money(e.amountUsd)}` : "Price unavailable"}</span>}
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium", expires ? "bg-amber-500/10 text-amber-800 dark:text-amber-300" : e.trial ? "bg-sky-500/10 text-sky-700 dark:text-sky-300" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300")}>
                        <EventIcon className="size-3" aria-hidden />{expires ? "Access expires" : e.trial ? "Trial → first charge" : "Renewal charge"}
                      </span>
                      <time dateTime={new Date(e.at).toISOString()} title={time(e.at)} className="text-xs tabular-nums text-muted-foreground">{groupIndex === 0 ? clock(e.at) : time(e.at)}</time>
                    </div>
                    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      {e.store === "promotional" ? <Gift className="size-3.5 shrink-0" aria-hidden /> : <StoreIcon store={e.store} />}
                      <span className="truncate" title={`${e.app.name}${e.product ? ` · ${e.product}` : ""}`}>{e.app.name}{e.product && ` · ${e.product}`}</span>
                    </div>
                  </div>
                </a>
              </li>
            })}</ul> : <div className="flex min-h-36 flex-col items-center justify-center gap-2 px-4 py-6 text-center text-muted-foreground">
              <CircleCheck className="size-6 text-muted-foreground/60" aria-hidden />
              <p className="text-sm">No charges or expirations expected.</p>
            </div>}
          </section>
        })}
      </div>}
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><CreditCard className="size-3.5 shrink-0" aria-hidden />USD estimates use the last charge or product price, before store fees. Trial conversions are included; prices and renewals may change.</p>
    </CardContent>
  </Card>
}
