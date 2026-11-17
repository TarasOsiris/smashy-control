import { useState } from "react"
import { Bug, CircleCheck, CircleDollarSign, ExternalLink, MessageSquareWarning, Rocket, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react"
import { PLATFORMS, liveVersion, type App, type AppsData } from "@/lib/applog"
import { money, number } from "@/lib/format"
import type { Analytics } from "@/lib/health"
import type { ReviewsData } from "@/lib/insights"
import { appSummaries, attention, totals, type Attention, type CustomerSummary } from "@/lib/portfolio"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import type { Kpi } from "@/lib/versions"
import { Button } from "@/components/ui/button"
import { AppIcon } from "@/components/app-icon"
import { TrendLine } from "@/components/trend-line"
import { ChangeTag, TONE_TEXT } from "./versions"

function percent(k: Kpi) { return `${(k.value! * 100).toFixed(k.value! >= 0.9995 ? 0 : 1)}%` }

/** A figure cell: the value, how it moved and its trend, or a dash when the app has no such figure. */
function Figure({ k, money: isMoney, trend, className }: { k?: Kpi; money?: boolean; trend?: boolean; className?: string }) {
  if (!k || k.value === null) return <td className={cn("px-3 py-2 text-right text-muted-foreground", className)}>—</td>
  return (
    <td className={cn("px-3 py-2 text-right tabular-nums", className)}>
      <div className="flex items-center justify-end gap-2">
        {trend && k.spark && <TrendLine values={k.spark} className="hidden md:block" />}
        <span className="font-medium">{isMoney ? money(k.value, "USD") : number(k.value)}</span>
      </div>
      {(k.change != null || k.delta != null) && <div className="text-xs"><ChangeTag change={k.change} delta={k.delta} format={k.format} /></div>}
    </td>
  )
}

/** One row per app with the figures its page leads with, and the studio's totals underneath. */
export function Portfolio({ data, apps, analytics, reviews, risk }: { data: AppsData; apps: App[]; analytics?: Analytics; reviews?: ReviewsData; risk?: CustomerSummary[] }) {
  const rows = appSummaries(data, apps, analytics, reviews, risk), all = totals(rows), showRisk = !!risk
  if (!rows.length) return null
  const head = "px-3 py-2 text-right font-medium whitespace-nowrap"
  return (
    <div className="portfolio mb-6 overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[56rem] text-sm">
        <caption className="sr-only">Every app at a glance</caption>
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium">App</th>
            <th scope="col" className={head}>Monthly recurring</th>
            <th scope="col" className={head}>Revenue, 7 days</th>
            <th scope="col" className={head}>Subscriptions</th>
            <th scope="col" className={head}>Users, 7 days</th>
            <th scope="col" className={head}>Rating</th>
            <th scope="col" className={head}>Crash-free</th>
            <th scope="col" className={head}>New issues</th>
            <th scope="col" className={head}>To test</th>
            {showRisk && <th scope="col" className={head}>At risk</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map(({ app, kpis, crash, toTest, risk: own }) => {
            const rating = kpis.rating ?? kpis["rating-play"]
            return (
              <tr key={app.id} data-app={app.slug} className="portfolio-row hover:bg-muted/30">
                <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-normal">
                  <a href={href("apps", { app: app.slug })} className="flex min-w-0 items-center gap-2.5 hover:underline">
                    <AppIcon app={app} className="size-8 rounded-md text-[9px]" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium leading-tight">{app.name}</span>
                      <span className="live-versions mt-0.5 flex flex-wrap gap-x-2 text-[11px] leading-tight text-muted-foreground">
                        {app.platformKeys.map((p) => { const live = liveVersion(data, app, p); return <span key={p} className="whitespace-nowrap">{PLATFORMS[p] ?? p} <span className={cn("tabular-nums", live && "font-medium text-foreground")}>{live?.version ?? "—"}</span></span> })}
                      </span>
                    </span>
                  </a>
                </th>
                <Figure k={kpis.mrr} money trend />
                <Figure k={kpis.revenue} money trend />
                <td className="px-3 py-2 text-right tabular-nums">{kpis.actives?.value != null ? <span className="font-medium">{number(kpis.actives.value)}</span> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 py-2 text-right tabular-nums">{kpis.users ? <span className="font-medium" title={kpis.users.note}>{number(kpis.users.value)}</span> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 py-2 text-right tabular-nums">{rating?.value != null ? <span className="whitespace-nowrap" title={`${rating.label}: ${rating.note}`}><span className="font-medium">{rating.value.toFixed(1)}</span> <span className="text-amber-500">★</span></span> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {crash ? <a href={crash.href} target="_blank" rel="noopener noreferrer" title={crash.label} className={cn("font-medium hover:underline", crash.tone && TONE_TEXT[crash.tone])}>{percent(crash)}</a> : <span className="text-muted-foreground">—</span>}
                  {crash && <div className="text-xs whitespace-nowrap text-muted-foreground">{crash.label.replace("Crash-free, ", "")}</div>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {kpis.issues ? <a href={kpis.issues.href} target="_blank" rel="noopener noreferrer" className={cn("font-medium hover:underline", kpis.issues.tone && kpis.issues.tone !== "good" && TONE_TEXT[kpis.issues.tone])}>{number(kpis.issues.value)}</a> : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums"><a href={href("apps", { app: app.slug, tab: "testing" })} className={cn("font-medium hover:underline", !toTest && "text-muted-foreground")}>{number(toTest)}</a></td>
                {showRisk && (
                  <td className="px-3 py-2 text-right tabular-nums">
                    {own ? <a href={href("apps", { app: app.slug, tab: "customers", show: "risk" })} className={cn("font-medium hover:underline", own.atRisk ? TONE_TEXT.warn : "text-muted-foreground")}>{number(own.atRisk)}</a> : <span className="text-muted-foreground">—</span>}
                    {!!own?.atRisk && <div className="text-xs text-muted-foreground">{money(own.atRiskMonthly, "USD")}/mo</div>}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
        {rows.length > 1 && (
          <tfoot className="portfolio-totals border-t bg-muted/30 font-medium">
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-muted px-3 py-2 text-left">All apps</th>
              <td className="px-3 py-2 text-right tabular-nums">{money(all.mrr, "USD")}<div className="text-xs font-normal"><ChangeTag change={all.mrrChange} delta={all.mrrDelta} format="money" /></div></td>
              <td className="px-3 py-2 text-right tabular-nums">{money(all.revenue, "USD")}<div className="text-xs font-normal"><ChangeTag change={all.revenueChange} delta={all.revenueDelta} format="money" /></div></td>
              <td className="px-3 py-2 text-right tabular-nums">{number(all.actives)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{number(all.users)}</td>
              <td />
              <td />
              <td className="px-3 py-2 text-right tabular-nums">{number(all.issues)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{number(all.toTest)}</td>
              {showRisk && <td className="px-3 py-2 text-right tabular-nums">{number(all.atRisk)}<div className="text-xs font-normal text-muted-foreground">{money(all.atRiskMonthly, "USD")}/mo</div></td>}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

const KIND_ICON: Record<Attention["kind"], LucideIcon> = { issue: Bug, crash: ShieldAlert, risk: TriangleAlert, release: Rocket, revenue: CircleDollarSign, reviews: MessageSquareWarning }
/** How many items show before "Show more". */
const FIRST = 6

/** What needs the owner now across the apps, worst first. */
export function NeedsAttention({ data, apps, analytics, reviews, risk }: { data: AppsData; apps: App[]; analytics?: Analytics; reviews?: ReviewsData; risk?: CustomerSummary[] }) {
  const [all, setAll] = useState(false)
  const items = attention(data, apps, analytics, reviews?.reviews, risk)
  const byId = new Map(apps.map((a) => [a.id, a]))
  if (!items.length) return (
    <p className="needs-attention mb-6 flex items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground"><CircleCheck className="size-4 text-emerald-600 dark:text-emerald-400" />Nothing needs you right now: no new crashes, stuck releases, lapsing customers or unanswered unhappy reviews.</p>
  )
  const shown = all ? items : items.slice(0, FIRST)
  return (
    <section className="needs-attention mb-6" aria-labelledby="needs-attention">
      <h2 id="needs-attention" className="mb-2 flex items-center gap-2 text-sm font-semibold">Needs attention <span className="font-normal text-muted-foreground">{items.length}</span></h2>
      <ul className="grid gap-2 md:grid-cols-2">
        {shown.map((item) => {
          const app = byId.get(item.appId), Icon = KIND_ICON[item.kind]
          const content = (
            <>
              <Icon className={cn("mt-0.5 size-4 shrink-0", TONE_TEXT[item.tone])} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{app && <AppIcon app={app} className="size-4 rounded text-[7px]" />}{app?.name}</span>
                <span className="mt-0.5 block font-medium leading-snug [overflow-wrap:anywhere]">{item.text}</span>
                {item.detail && <span className="block text-xs text-muted-foreground">{item.detail}</span>}
              </span>
              {item.external && <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
            </>
          )
          const box = cn("attention-item flex items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-sm", item.tone === "bad" ? "border-destructive/40" : "border-amber-500/40")
          return (
            <li key={item.key} data-kind={item.kind} data-tone={item.tone}>
              {item.href ? <a href={item.href} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cn(box, "transition-colors hover:bg-muted/40")}>{content}</a> : <div className={box}>{content}</div>}
            </li>
          )
        })}
      </ul>
      {items.length > FIRST && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${items.length - FIRST} more`}</Button>}
    </section>
  )
}
