import { customerName, storePlatform, type App } from "@/lib/applog"
import { customerHref } from "@/lib/customers"
import { localDay, time } from "@/lib/format"
import type { CustomerSummary } from "@/lib/portfolio"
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

export function UpcomingSubscriptions({ summaries, apps, platform = "all", error }: { summaries?: CustomerSummary[]; apps: App[]; platform?: string; error?: Error | null }) {
  return <Card className="my-5">
    <CardHeader>
      <CardTitle>Upcoming charges and expirations</CardTitle>
      <CardDescription>Expected from the latest subscription dates. Cancelled plans are excluded; charges and renewals may change.</CardDescription>
    </CardHeader>
    <CardContent>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">Couldn’t refresh upcoming subscriptions. {error.message}</p>}
      {!summaries ? <p className="text-sm text-muted-foreground">{error ? "Upcoming subscriptions are unavailable." : "Loading upcoming subscriptions…"}</p> : <div className="grid gap-5 md:grid-cols-2">
        {upcomingGroups(summaries, apps, platform).map(({ label, rows }) => <section key={label} aria-label={label}>
          <h3 className="mb-2 text-sm font-medium">{label} <span className="text-muted-foreground">({rows.length})</span></h3>
          {rows.length ? <ul className="max-h-80 divide-y overflow-y-auto">{rows.map((e, i) => <li key={`${e.app.id}-${e.customer}-${e.product}-${e.at}-${i}`} className="py-2 text-sm">
            <div className="flex flex-wrap justify-between gap-x-3"><a className="font-medium hover:underline" href={customerHref(e.app.slug, e.customer)}>{customerName(e.customer)}</a><time dateTime={new Date(e.at).toISOString()} className="text-muted-foreground">{time(e.at)}</time></div>
            <p>{e.kind === "charge" ? e.trial ? "Trial → first charge" : "Renewal charge" : "Access expires"} <span className="text-muted-foreground">· {e.app.name}{e.product && ` · ${e.product}`}</span></p>
          </li>)}</ul> : <p className="text-sm text-muted-foreground">No charges or expirations expected.</p>}
        </section>)}
      </div>}
    </CardContent>
  </Card>
}
