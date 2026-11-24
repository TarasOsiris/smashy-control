import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { BellOff, Bug, CircleCheck, CircleDollarSign, ExternalLink, MessageSquareWarning, Rocket, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react"
import { PLATFORMS, liveVersion, type App, type AppsData } from "@/lib/applog"
import { money, number } from "@/lib/format"
import { percentFine } from "@/lib/health"
import { api } from "@/lib/api"
import { shortDate as until } from "@/lib/customers"
import { applySnoozes, totals, type AppSummary, type Attention, type Snooze } from "@/lib/portfolio"
import { useSnoozes } from "@/lib/queries"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import type { Kpi } from "@/lib/versions"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useToast } from "@/components/toaster"
import { AppIcon } from "@/components/app-icon"
import { TrendLine } from "@/components/trend-line"
import { ChangeTag, TONE_TEXT } from "./versions"

const DAY = 86400000
const CELL = "px-3 py-2 text-right tabular-nums"
const Dash = () => <span className="text-muted-foreground">—</span>

/** A money cell: the value, how it moved and its trend, or a dash when the app has no such figure. */
function Figure({ k }: { k?: Kpi }) {
  if (!k || k.value === null) return <td className={CELL}><Dash /></td>
  return (
    <td className={CELL}>
      <div className="flex items-center justify-end gap-2">
        {k.spark && <TrendLine values={k.spark} className="hidden md:block" />}
        <span className="font-medium">{money(k.value, "USD")}</span>
      </div>
      {(k.change != null || k.delta != null) && <div className="text-xs"><ChangeTag change={k.change} delta={k.delta} format={k.format} /></div>}
    </td>
  )
}

/** One row per app with the figures its page leads with, and the studio's totals underneath. */
export function Portfolio({ data, rows, showRisk }: { data: AppsData; rows: AppSummary[]; showRisk: boolean }) {
  const all = totals(rows)
  if (!rows.length) return null
  const showWebsite = rows.some((r) => r.kpis.website?.value != null)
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
            {showWebsite && <th scope="col" className={head}>Website, 7 days</th>}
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
                <Figure k={kpis.mrr} />
                <Figure k={kpis.revenue} />
                <td className={CELL}>{kpis.actives?.value != null ? <span className="font-medium">{number(kpis.actives.value)}</span> : <Dash />}</td>
                <td className={CELL}>{kpis.users ? <span className="font-medium" title={kpis.users.note}>{number(kpis.users.value)}</span> : <Dash />}</td>
                {showWebsite && (
                  <td className={CELL}>
                    {kpis.website?.value != null ? (
                      <>
                        <a href={kpis.website.href} title={kpis.website.note} className="font-medium hover:underline">{number(kpis.website.value)}</a>
                        {(kpis.website.change != null || kpis.website.delta != null) && <div className="text-xs"><ChangeTag change={kpis.website.change} delta={kpis.website.delta} format="number" /></div>}
                      </>
                    ) : <Dash />}
                  </td>
                )}
                <td className={CELL}>{rating?.value != null ? <span className="whitespace-nowrap" title={`${rating.label}: ${rating.note}`}><span className="font-medium">{rating.value.toFixed(1)}</span> <span className="text-amber-500">★</span></span> : <Dash />}</td>
                <td className={CELL}>
                  {crash ? <a href={crash.href} target="_blank" rel="noopener noreferrer" title={crash.label} className={cn("font-medium hover:underline", crash.tone && TONE_TEXT[crash.tone])}>{percentFine(crash.value!)}</a> : <Dash />}
                  {crash && <div className="text-xs whitespace-nowrap text-muted-foreground">{crash.where}</div>}
                </td>
                <td className={CELL}>
                  {kpis.issues ? <a href={kpis.issues.href} target="_blank" rel="noopener noreferrer" className={cn("font-medium hover:underline", kpis.issues.tone && kpis.issues.tone !== "good" && TONE_TEXT[kpis.issues.tone])}>{number(kpis.issues.value)}</a> : <Dash />}
                </td>
                <td className={CELL}><a href={href("apps", { app: app.slug, tab: "testing" })} className={cn("font-medium hover:underline", !toTest && "text-muted-foreground")}>{number(toTest)}</a></td>
                {showRisk && (
                  <td className={CELL}>
                    {own ? <a href={href("apps", { app: app.slug, tab: "customers", show: "risk" })} className={cn("font-medium hover:underline", own.atRisk ? TONE_TEXT.warn : "text-muted-foreground")}>{number(own.atRisk)}</a> : <Dash />}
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
              <td className={CELL}>{money(all.mrr, "USD")}<div className="text-xs font-normal"><ChangeTag change={all.mrrChange} delta={all.mrrDelta} format="money" /></div></td>
              <td className={CELL}>{money(all.revenue, "USD")}<div className="text-xs font-normal"><ChangeTag change={all.revenueChange} delta={all.revenueDelta} format="money" /></div></td>
              <td className={CELL}>{number(all.actives)}</td>
              <td className={CELL}>{number(all.users)}</td>
              {showWebsite && <td className={CELL}>{number(all.website)}</td>}
              <td />
              <td />
              <td className={CELL}>{number(all.issues)}</td>
              <td className={CELL}>{number(all.toTest)}</td>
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
const SNOOZE_FOR = [[1, "For a day"], [7, "For a week"], [30, "For a month"]] as const

/** One item: what, how bad, where to act, and (for the owner and admins) a menu to snooze it. */
function AttentionItem({ item, app, onSnooze }: { item: Attention; app?: App; onSnooze?: (days: number) => void }) {
  const Icon = KIND_ICON[item.kind]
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
  const box = cn("attention-item flex h-full items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-sm", onSnooze && "pr-11", item.tone === "bad" ? "border-destructive/40" : "border-amber-500/40")
  return (
    <li data-kind={item.kind} data-tone={item.tone} className="relative">
      {item.href ? <a href={item.href} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cn(box, "transition-colors hover:bg-muted/40")}>{content}</a> : <div className={box}>{content}</div>}
      {onSnooze && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="absolute top-1.5 right-1.5 text-muted-foreground" aria-label={`Snooze: ${item.text}`}><BellOff /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="max-w-56 text-xs font-normal text-muted-foreground">Snooze. It comes back early if it gets worse{item.kind === "crash" || item.kind === "release" ? ", and a new version shows on its own" : ""}.</DropdownMenuLabel>
            {SNOOZE_FOR.map(([days, label]) => <DropdownMenuItem key={days} onSelect={() => onSnooze(days)}>{label}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  )
}

/**
 * What needs the owner across the apps, worst first. The owner and admins (`canSnooze`) can snooze an item for a day,
 * a week or a month; snoozed ones fold into a line below and come back when they get clearly worse.
 */
export function NeedsAttention({ items, apps, canSnooze }: { items: Attention[]; apps: App[]; canSnooze: boolean }) {
  const [all, setAll] = useState(false), [showSnoozed, setShowSnoozed] = useState(false)
  const client = useQueryClient(), toast = useToast(), snoozes = useSnoozes(canSnooze).data?.snoozes
  const byId = new Map(apps.map((a) => [a.id, a]))
  const { shown: open, snoozed } = applySnoozes(items, snoozes)
  const send = async (path: string, body: object, done: string) => {
    try { client.setQueryData(["snoozes"], await api<{ snoozes: Snooze[] }>(path, { method: "POST", body })); toast(done) }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn’t change the snooze.", true) }
  }
  const snooze = (item: Attention) => (days: number) => send("/api/attention/snoozes", { key: item.key, days, measure: item.measure ?? null }, `Snoozed until ${until(Date.now() + days * DAY)}.`)
  const wake = (key: string) => send("/api/attention/snoozes/wake", { key }, "It’s back on the list.")
  const shown = all ? open : open.slice(0, FIRST)
  return (
    <section className="needs-attention mb-6" aria-labelledby="needs-attention">
      {open.length ? (
        <>
          <h2 id="needs-attention" className="mb-2 flex items-center gap-2 text-sm font-semibold">Needs attention <span className="font-normal text-muted-foreground">{open.length}</span></h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {shown.map((item) => <AttentionItem key={item.key} item={item} app={byId.get(item.appId)} onSnooze={canSnooze ? snooze(item) : undefined} />)}
          </ul>
        </>
      ) : (
        <p id="needs-attention" className="flex items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground"><CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {snoozed.length ? "Nothing else needs you right now." : "Nothing needs you right now: no new crashes, stuck releases, lapsing customers or unanswered unhappy reviews."}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {open.length > FIRST && <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${open.length - FIRST} more`}</Button>}
        {snoozed.length > 0 && <Button variant="ghost" size="sm" className="text-muted-foreground" aria-expanded={showSnoozed} onClick={() => setShowSnoozed(!showSnoozed)}><BellOff />{snoozed.length} snoozed</Button>}
      </div>
      {showSnoozed && snoozed.length > 0 && (
        <ul className="snoozed-items mt-1 divide-y rounded-lg border text-sm">
          {snoozed.map(({ item, snooze: s }) => (
            <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="text-muted-foreground">{byId.get(item.appId)?.name} · </span>{item.text}</span>
              <span className="text-xs text-muted-foreground">until {until(s.until)}</span>
              <Button variant="outline" size="sm" onClick={() => wake(item.key)}>Show again</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
