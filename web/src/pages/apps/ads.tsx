import { useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, CircleDollarSign, Download, ExternalLink, Eye, EyeOff, FlaskConical, KeyRound, Layers, Megaphone, MousePointerClick, UserCheck, Wallet, X, type LucideIcon } from "lucide-react"
import { statusLabel, type App, type Tone } from "@/lib/applog"
import { countryName, flag } from "@/lib/countries"
import { utcDay } from "@/lib/customers"
import { dayLabel, money, number, plural, relative } from "@/lib/format"
import { percent } from "@/lib/health"
import { adTotals, type AdDay, type AdState, type AdTotals, type AdsData } from "@/lib/insights"
import { useAds } from "@/lib/queries"
import { setParams, useParam, useRoute } from "@/lib/router"
import { relativeChange } from "@/lib/versions"
import { cn } from "@/lib/utils"
import { StatusPill } from "@/components/chips"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChangeTag, TONE_TEXT } from "./versions"

const DAY = 86400000
const PERIODS = ["7d", "30d", "90d", "all"] as const
type Period = (typeof PERIODS)[number]
const PERIOD_DAYS: Record<Period, number | undefined> = { "7d": 7, "30d": 30, "90d": 90, all: undefined }
const LEVELS = ["campaigns", "adgroups", "keywords"] as const
type Level = (typeof LEVELS)[number]
/** Campaigns, ad groups and keywords in the order of their status: what spends now comes first. */
const STATUS_ORDER = ["RUNNING", "ON_HOLD", "CAMPAIGN_ON_HOLD", "AD_GROUP_ON_HOLD", "PAUSED", "DELETED"]
/** The columns the table sorts by. Names and costs sort from the lowest value first (A to Z, cheapest first); the other figures sort from the highest first. */
const SORTS = ["name", "spend", "amount", "impressions", "taps", "installs", "cpi", "trials", "paying", "revenue", "perPayer"] as const
type SortKey = (typeof SORTS)[number]
const UP_FIRST = new Set<SortKey>(["name", "cpi", "perPayer"])
const SORT_VALUES = ["", ...SORTS.flatMap((k) => [k, `-${k}`])]

/** A part as a percentage of the whole, or a dash when the whole is zero. */
const percentOf = (part: number, whole: number) => (whole > 0 ? percent(part / whole) : "—")
const per = (spend: number, count: number, currency: string) => (count > 0 ? money(spend / count, currency) : "—")

/** A campaign name without the app's name in front: "Captions Bro United States" is "United States" on the Captions Bro page. */
function withoutApp(name: string, app: string) {
  const prefix = app.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const short = prefix ? name.replace(new RegExp(`^${prefix}[\\s\\-–—:|·]+`, "i"), "") : name
  return short || name
}

/** Short campaign names by campaign ID; a campaign keeps its full name when another one would show the same short name. */
function campaignNames(campaigns: { campaignId: number; campaign: string }[], app: string) {
  // Every campaign the data names, also those in the daily rows only (a deleted one), counted without case. The last name of an ID wins, so pass the oldest first.
  const short = new Map(campaigns.map((c) => [c.campaignId, withoutApp(c.campaign, app)]))
  const count = new Map<string, number>()
  for (const name of short.values()) { const k = name.toLowerCase(); count.set(k, (count.get(k) ?? 0) + 1) }
  return (id: number, full: string) => { const name = short.get(id); return name && count.get(name.toLowerCase()) === 1 ? name : full }
}

const adTone = (status: string): Tone => (status === "RUNNING" ? "live" : status === "PAUSED" || status === "DELETED" ? "neutral" : "pending")

function AdStatus({ status }: { status?: string | null }) {
  return status ? <span className="ad-status"><StatusPill tone={adTone(status)}>{statusLabel(status.replace(/^(CAMPAIGN|AD_GROUP)_/, ""))}</StatusPill></span> : null
}

function Countries({ codes }: { codes?: string[] }) {
  if (!codes?.length) return null
  const names = codes.map(countryName).join(", ")
  return <span className="text-xs whitespace-nowrap" title={names} aria-label={names}>{codes.slice(0, 6).map((c) => flag(c) || c).join(" ")}{codes.length > 6 && <span className="text-muted-foreground"> +{codes.length - 6}</span>}</span>
}

function Tile({ icon: Icon, label, value, note, kpi }: { icon: LucideIcon; label: string; value: ReactNode; note?: ReactNode; kpi: string }) {
  return (
    <div data-ad-kpi={kpi} className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{label}</span></dt>
      <dd className="mt-0.5 truncate text-xl font-semibold tracking-tight tabular-nums">{value}</dd>
      {note && <dd className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  )
}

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

type Daily = { day: string; spend: number; impressions: number; taps: number; installs: number; campaigns: { name: string; spend: number }[] }

/** Days from `first` to today (UTC), counting both. */
const daysSince = (first: string, now = Date.now()) => Math.max(1, Math.round((Date.parse(`${utcDay(now)}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY) + 1)

/** Every day from `first` to today (UTC), at most 180, with the campaign days added up; days without delivery are zero. */
function dailySeries(days: AdDay[], first: string, now = Date.now()): Daily[] {
  const byDay = new Map<string, Daily>()
  for (const d of days) {
    const row = byDay.get(d.day) ?? { day: d.day, spend: 0, impressions: 0, taps: 0, installs: 0, campaigns: [] }
    row.spend += d.spend; row.impressions += d.impressions; row.taps += d.taps; row.installs += d.installs
    if (d.spend > 0) row.campaigns.push({ name: d.campaign, spend: d.spend })
    byDay.set(d.day, row)
  }
  const count = Math.min(180, daysSince(first, now))
  return Array.from({ length: count }, (_, i) => {
    const day = utcDay(now - (count - 1 - i) * DAY)
    return byDay.get(day) ?? { day, spend: 0, impressions: 0, taps: 0, installs: 0, campaigns: [] }
  })
}

/** Spend per day as bars; hover or the arrow keys read a day's delivery and which campaigns spent it. */
function SpendChart({ series, currency, title }: { series: Daily[]; currency: string; title: string }) {
  const [at, setAt] = useState<number | null>(null)
  const max = Math.max(0.01, ...series.map((d) => d.spend))
  const shown = at === null ? null : series[at]
  const move = (delta: number) => setAt((i) => Math.min(series.length - 1, Math.max(0, (i ?? series.length - 1) + delta)))
  return (
    <Section title="Spend per day" icon={CalendarDays} description={title}>
      <div className="ads-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50" tabIndex={0} role="group" aria-label={`Apple Ads spend per day, ${series.length} days. Use the arrow keys to read a day.`}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
        onFocus={() => setAt((i) => i ?? series.length - 1)} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground"><span>{money(max, currency)}</span>{shown && <span className="sr-only" aria-live="polite">{dayLabel(shown.day)}: {money(shown.spend, currency)}, {plural(shown.installs, "install")}</span>}</div>
        <div className={cn("flex h-36 items-end border-b border-border", series.length > 60 ? "gap-px" : "gap-[2px]")}>
          {series.map((d, i) => (
            <div key={d.day} className={cn("flex h-full flex-1 items-end justify-center", at === i && "bg-muted/70")} onPointerEnter={() => setAt(i)}>
              <div className={cn("w-full max-w-6 rounded-t-[4px] bg-viz-1 transition-opacity", at !== null && at !== i && "opacity-60")} style={{ height: d.spend ? `${Math.max(3, (d.spend / max) * 100)}%` : 0 }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{dayLabel(series[0].day)}</span><span>Today (UTC)</span></div>
        {shown && (
          <div className="chart-readout pointer-events-none absolute top-5 z-10 w-60 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
            style={at! > series.length / 2 ? { right: `${100 - ((at! + 0.5) / series.length) * 100}%` } : { left: `${((at! + 0.5) / series.length) * 100}%` }}>
            <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{dayLabel(shown.day)}</div>
            <div className="mt-1"><b className="font-semibold tabular-nums">{money(shown.spend, currency)}</b> <span className="text-muted-foreground">spent · {plural(shown.installs, "install")}{shown.installs > 0 && ` at ${per(shown.spend, shown.installs, currency)}`}</span></div>
            <div className="mt-0.5 text-muted-foreground">{plural(shown.taps, "tap")} of {plural(shown.impressions, "impression")}</div>
            {shown.campaigns.length > 0 && (
              <ul className="mt-1 space-y-0.5 border-t pt-1">
                {[...shown.campaigns].sort((a, b) => b.spend - a.spend).slice(0, 5).map((c) => <li key={c.name} className="flex justify-between gap-2"><span className="truncate">{c.name}</span><span className="tabular-nums">{money(c.spend, currency)}</span></li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </Section>
  )
}

type Row = AdTotals & AdState & { key: string; name: string; fullName: string; sub?: ReactNode; amount?: number; campaignId: number }

function rowsOf(level: Level, ads: AdsData, campaign: number | null, nameOf: (id: number, full: string) => string): Row[] {
  const inCampaign = (r: { campaignId: number }) => campaign === null || r.campaignId === campaign
  if (level === "campaigns") return ads.campaigns.filter(inCampaign).map((c) => ({ ...c, key: String(c.campaignId), name: nameOf(c.campaignId, c.campaign), fullName: c.campaign, amount: c.dailyBudget,
    sub: c.firstDay ? (c.firstDay === c.lastDay ? c.firstDay : `${c.firstDay} – ${c.lastDay}`) : "No delivery in this period" }))
  if (level === "adgroups") return ads.adGroups.filter(inCampaign).map((g) => ({ ...g, key: `${g.campaignId}-${g.adGroupId}`, name: g.adGroup, fullName: g.adGroup, amount: g.bid, sub: campaign === null ? nameOf(g.campaignId, g.campaign) : undefined }))
  return ads.keywords.filter(inCampaign).map((k) => ({ ...k, key: `${k.campaignId}-${k.adGroupId}-${k.keywordId}`, name: k.keyword, fullName: k.keyword, amount: k.bid,
    sub: <>{campaign === null && `${nameOf(k.campaignId, k.campaign)} › `}{k.adGroup}{k.matchType && <span className="ml-1 rounded border px-1 text-[10px] uppercase">{k.matchType.toLowerCase()}</span>}</> }))
}

const cpiOf = (r: { spend: number; installs: number }) => (r.installs > 0 ? r.spend / r.installs : null)
const sortValue: Record<SortKey, (r: Row) => number | string | null> = {
  name: (r) => r.name.toLowerCase(), spend: (r) => r.spend, amount: (r) => r.amount || null, impressions: (r) => r.impressions, taps: (r) => r.taps, installs: (r) => r.installs,
  cpi: cpiOf, trials: (r) => r.trials, paying: (r) => r.paying, revenue: (r) => r.revenue || null, perPayer: (r) => r.costPerPaying,
}

/** Rows in the order asked for; without one, running first and then by spend. Rows without the figure (a dash) stay last. */
function sortRows(rows: Row[], sort: SortKey | null, reversed: boolean) {
  const rank = (s?: string | null) => { const i = STATUS_ORDER.indexOf(s ?? ""); return i < 0 ? STATUS_ORDER.length : i }
  const fallback = (a: Row, b: Row) => b.spend - a.spend || a.name.localeCompare(b.name)
  if (!sort) return [...rows].sort((a, b) => rank(a.status) - rank(b.status) || fallback(a, b))
  const up = UP_FIRST.has(sort) !== reversed, value = sortValue[sort]
  return [...rows].sort((a, b) => {
    const x = value(a), y = value(b)
    if (x === null || y === null) return x === y ? fallback(a, b) : x === null ? 1 : -1
    const order = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number)
    return (up ? order : -order) || fallback(a, b)
  })
}

/** A column heading that sorts the table by its figure. Select it again to reverse the order, and a third time to show the first order again. */
function SortTh({ value, sort, reversed, onSort, className, title, children }: { value: SortKey; sort: SortKey | null; reversed: boolean; onSort: (value: SortKey) => void; className?: string; title?: string; children: ReactNode }) {
  const on = value === sort, up = UP_FIRST.has(value) !== (on && reversed), Arrow = !on ? ArrowUpDown : up ? ArrowUp : ArrowDown
  return (
    <th className={cn("px-2 py-1.5 text-right font-medium whitespace-nowrap", className)} aria-sort={on ? (up ? "ascending" : "descending") : undefined} title={title}>
      <button type="button" onClick={() => onSort(value)}
        className={cn("group inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none", on && "text-foreground")}>
        {children}<Arrow className={cn("size-3 shrink-0", !on && "opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60")} aria-hidden />
      </button>
    </th>
  )
}

/** Up or down between two equal runs of full days: a percentage from $100 up (any amount in another currency), otherwise the plain difference. */
function RowChange({ now, then, better, currency }: { now: number; then: number; better: "none" | "down"; currency: string }) {
  const change = relativeChange(now, then, "money", currency)
  return <div className="text-[11px] font-normal"><ChangeTag better={better} format="money" change={change} delta={change === null && currency === "USD" ? now - then : null} /></div>
}

function AdTable({ level, rows, currency, sort, reversed, onSort, onCampaign }: { level: Level; rows: Row[]; currency: string; sort: SortKey | null; reversed: boolean; onSort: (value: SortKey) => void; onCampaign?: (id: number) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 50)
  const header = { sort, reversed, onSort }
  // The name column stays in place while the figures scroll sideways, so a phone shows the name and the spend together.
  const sticky = "sticky left-0 z-10 bg-card w-44 min-w-44 max-w-44 sm:w-auto sm:min-w-0 sm:max-w-80"
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <SortTh value="name" {...header} className={cn(sticky, "pl-0 pr-3 text-left")}>{level === "campaigns" ? "Campaign" : level === "adgroups" ? "Ad group" : "Keyword"}</SortTh>
              <SortTh value="spend" {...header}>Spend</SortTh>
              <SortTh value="amount" {...header}>{level === "campaigns" ? "Budget / day" : "Bid"}</SortTh>
              <SortTh value="impressions" {...header}>Impressions</SortTh>
              <SortTh value="taps" {...header} title="Taps, and the share of impressions that were tapped">Taps (TTR)</SortTh>
              <SortTh value="installs" {...header} title="Installs after a tap on the ad">Installs</SortTh>
              <SortTh value="cpi" {...header}>Per install</SortTh>
              <SortTh value="trials" {...header}>Trials</SortTh>
              <SortTh value="paying" {...header}>Paying</SortTh>
              <SortTh value="revenue" {...header} title="What the customers it brought paid so far, before store fees">Revenue</SortTh>
              <SortTh value="perPayer" {...header} className="pr-0">Per payer</SortTh>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((r) => {
              const quiet = r.status === "PAUSED" || r.status === "DELETED", cpi = cpiOf(r), before = r.previous, beforeCpi = before ? cpiOf(before) : null, nowCpi = before ? cpiOf(before.compared) : null
              return (
                <tr key={r.key} className={cn("ad-row tabular-nums", quiet && r.spend === 0 && "text-muted-foreground")}>
                  <td className={cn(sticky, "py-1.5 pr-3")}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {onCampaign ? <button type="button" className="text-left font-medium hover:underline" onClick={() => onCampaign(r.campaignId)} title={`${r.fullName}: show its keywords`}>{r.name}</button> : <span className="font-medium" title={r.fullName !== r.name ? r.fullName : undefined}>{r.name}</span>}
                      <AdStatus status={r.status} /><Countries codes={r.countries} />
                    </div>
                    {r.sub && <div className="truncate text-xs text-muted-foreground">{r.sub}</div>}
                  </td>
                  <td className="px-2 text-right font-medium">
                    {money(r.spend, currency)}
                    {before && (before.spend > 0 ? <RowChange now={before.compared.spend} then={before.spend} better="none" currency={currency} /> : before.compared.spend > 0 && <div className="text-[11px] font-normal text-muted-foreground">new</div>)}
                  </td>
                  <td className="px-2 text-right">{r.amount ? money(r.amount, r.amountCurrency ?? currency) : "—"}</td>
                  <td className="px-2 text-right">{number(r.impressions)}</td>
                  <td className="px-2 text-right">{number(r.taps)} <span className="text-xs text-muted-foreground">{percentOf(r.taps, r.impressions)}</span></td>
                  <td className="px-2 text-right">{number(r.installs)}</td>
                  <td className="px-2 text-right">
                    {cpi !== null ? money(cpi, currency) : "—"}
                    {nowCpi !== null && beforeCpi && <RowChange now={nowCpi} then={beforeCpi} better="down" currency={currency} />}
                  </td>
                  <td className="px-2 text-right">{number(r.trials)}</td>
                  <td className="px-2 text-right">{number(r.paying)}</td>
                  <td className="px-2 text-right">{r.revenue > 0 ? money(r.revenue, "USD") : "—"}</td>
                  <td className="pl-2 text-right">{r.costPerPaying !== null ? money(r.costPerPaying, currency) : "—"}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 50 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${number(rows.length)}`}</Button>}
    </>
  )
}

/**
 * Apple Ads at a glance (owner and admins): spend, installs and what the customers the ads brought paid, over a period
 * against the period before, spend per day, and every campaign, ad group and keyword with its status, budget or bid.
 */
export function AdsTab({ app }: { app: App }) {
  const [period, setPeriod] = useParam<Period>("period", "30d", PERIODS)
  const [level] = useParam<Level>("ads", "campaigns", LEVELS)
  const [sortParam, setSort] = useParam<string>("adsort", "", SORT_VALUES)
  const [onlySpent, setOnlySpent] = useParam<"" | "spent">("adrows", "", ["", "spent"])
  const sort = (sortParam.replace(/^-/, "") || null) as SortKey | null, reversed = sortParam.startsWith("-")
  const campaignParam = useRoute().params.get("campaign"), campaign = campaignParam && /^\d+$/.test(campaignParam) ? Number(campaignParam) : null
  const query = useAds(app.id, true, PERIOD_DAYS[period])
  const ads = query.data
  // While another period loads, the figures and their labels stay those of the period the data is for.
  const shown = PERIODS.find((p) => PERIOD_DAYS[p] === (ads?.rangeDays ?? undefined)) ?? period
  const currency = ads?.currency || "USD"
  const chosen = campaign !== null ? ads?.campaigns.find((c) => c.campaignId === campaign) : undefined
  const nameOf = useMemo(() => campaignNames([...[...(ads?.days ?? [])].reverse(), ...(ads?.campaigns ?? [])], app.name), [ads, app.name])
  const series = useMemo(() => {
    if (!ads?.since) return []
    const days = (ads.days ?? []).filter((d) => !chosen || d.campaignId === chosen.campaignId).map((d) => ({ ...d, campaign: nameOf(d.campaignId, d.campaign) }))
    return dailySeries(days, ads.since)
  }, [ads, chosen, nameOf])
  if (!ads) return query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : <Skeleton className="h-48 rounded-lg" />
  if (!ads.since && !ads.campaigns.length) return (
    <Empty className="border"><EmptyHeader><EmptyTitle>No Apple Ads yet</EmptyTitle>
      <EmptyDescription>Campaigns of this app show here once the host imports them from Apple Ads, every 6 hours. The host needs Apple Ads API credentials in ~/.config/smashy-control/apple-ads.json, and the app needs its App Store ID.</EmptyDescription></EmptyHeader></Empty>
  )
  // A selected campaign narrows the figures, the chart and the table to that campaign.
  const { spend, installs, taps, impressions, trials, paying, revenue, roas } = adTotals(chosen ? { ...ads, campaigns: [chosen] } : ads)
  const running = ads.campaigns.filter((c) => c.status === "RUNNING")
  const budgetCurrencies = new Set(running.map((c) => c.amountCurrency ?? currency))
  const budget = budgetCurrencies.size === 1 ? running.reduce((n, c) => n + (c.dailyBudget ?? 0), 0) : 0
  const days = PERIOD_DAYS[shown]
  // The same number of days before, only when the import covers all of them.
  const prev = !days ? null : chosen ? chosen.previous ?? null : ads.previous?.complete ? ads.previous : null
  const usd = currency === "USD", cpi = cpiOf({ spend, installs }), prevCpi = prev ? cpiOf(prev) : null, full = prev?.compared, fullCpi = full ? cpiOf(full) : null
  const fullDays = `The ${days} full days to yesterday, against the ${days} before. Today is not over, so it does not count here.`
  const label = days ? `Last ${days} days` : ads.since ? `Since ${ads.since}` : "All time"
  const span = days ?? (ads.since ? daysSince(ads.since) : 1)
  const listed = rowsOf(level, ads, chosen?.campaignId ?? null, nameOf)
  const chosenName = chosen && nameOf(chosen.campaignId, chosen.campaign)
  const rows = sortRows(onlySpent ? listed.filter((r) => r.spend > 0) : listed, sort, reversed)
  const hidden = listed.length - rows.length
  const setLevel = (l: Level) => setParams({ ads: l === "campaigns" ? null : l })
  // First select: the column's first order; second: reversed; third: running first again.
  const onSort = (value: SortKey) => setSort(sort !== value ? value : reversed ? "" : `-${value}`)
  const chartTitle = `${!days && span > series.length ? "Last 180 days" : label}, ${chosenName ?? "all campaigns"}, UTC days`
  return (
    <div className={cn("ads-tab grid grid-cols-[minmax(0,1fr)] gap-4 transition-opacity", query.isPlaceholderData && "opacity-60")} aria-busy={query.isPlaceholderData}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={period} onValueChange={(v) => v && setPeriod(v as Period)} aria-label="Period">
          {PERIODS.map((p) => <ToggleGroupItem key={p} value={p}>{p === "all" ? "All" : p}</ToggleGroupItem>)}
        </ToggleGroup>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {chosenName ? <span className="font-medium text-foreground">Figures for {chosenName}</span>
            : <span>{plural(running.length, "campaign")} running{budget > 0 && `, ${money(budget, [...budgetCurrencies][0])} a day in budgets`}</span>}
          {ads.updated && <span>Updated {relative(ads.updated)}</span>}
          <Button asChild variant="outline" size="sm"><a href="https://app-ads.apple.com/cm/app" target="_blank" rel="noopener noreferrer">Open Apple Ads<ExternalLink /></a></Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile kpi="spend" icon={CircleDollarSign} label={days ? `Spend, last ${days} days` : "Spend, all time"} value={money(spend, currency)}
          note={prev && full && prev.spend > 0 ? <><ChangeTag better="none" format="money" change={relativeChange(full.spend, prev.spend, "money", currency)} delta={usd ? full.spend - prev.spend : null} /><span title={fullDays}>vs the {days} days before</span></> : <span>{money(spend / span, currency)} a day</span>} />
        <Tile kpi="installs" icon={Download} label="Installs" value={number(installs)}
          note={prev && full && prev.installs > 0 ? <><ChangeTag format="number" change={relativeChange(full.installs, prev.installs, "number")} delta={full.installs - prev.installs} /><span title={fullDays}>vs before</span></> : <span>{plural(taps, "tap")}, {percentOf(taps, impressions)} of {number(impressions)} seen</span>} />
        <Tile kpi="cpi" icon={MousePointerClick} label="Cost per install" value={cpi !== null ? money(cpi, currency) : "—"}
          note={fullCpi !== null && prevCpi ? <><ChangeTag better="down" format="money" change={relativeChange(fullCpi, prevCpi, "money", currency)} delta={usd ? fullCpi - prevCpi : null} /><span title={fullDays}>vs {money(prevCpi, currency)}</span></> : <span>{per(spend, taps, currency)} a tap</span>} />
        <Tile kpi="trials" icon={FlaskConical} label="Trials from ads" value={number(trials)} note={<span>{per(spend, trials, currency)} a trial</span>} />
        <Tile kpi="paying" icon={UserCheck} label="Paying customers" value={number(paying)} note={<span>{per(spend, paying, currency)} a payer</span>} />
        {/* Below 1× the ads cost more than their customers paid so far; renewals can still raise it. */}
        <Tile kpi="revenue" icon={Wallet} label="They paid" value={money(revenue, "USD")}
          note={roas !== null ? <span className={cn("font-medium", TONE_TEXT[roas >= 1 ? "good" : "warn"])}>{(roas < 1 ? Math.min(0.99, roas) : roas).toFixed(2)}× the spend</span> : <span>spend is in {currency}</span>} />
      </dl>

      {series.length > 0 && <SpendChart series={series} currency={currency} title={chartTitle} />}

      <Section title={chosenName ?? "Campaigns, ad groups and keywords"} icon={Megaphone}
        description={chosen ? <span className="inline-flex flex-wrap items-center gap-2"><AdStatus status={chosen.status} /><Countries codes={chosen.countries} />{chosen.dailyBudget ? `${money(chosen.dailyBudget, chosen.amountCurrency ?? currency)} a day` : null}</span> : `${label}. ${!sort ? "Running first, then by spend. Select a column heading to sort." : reversed ? "Select the column heading again to show running first." : "Select the column heading again to reverse the order."}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {chosen && <Button variant="outline" size="sm" onClick={() => setParams({ campaign: null })}><X />All campaigns</Button>}
            <Button size="sm" variant={onlySpent ? "secondary" : "outline"} aria-pressed={!!onlySpent} onClick={() => setOnlySpent(onlySpent ? "" : "spent")}>{onlySpent ? <EyeOff /> : <Eye />}Only with spend</Button>
            <ToggleGroup type="single" variant="outline" size="sm" value={level} onValueChange={(v) => v && setLevel(v as Level)} aria-label="Show">
              <ToggleGroupItem value="campaigns"><Megaphone />Campaigns</ToggleGroupItem>
              <ToggleGroupItem value="adgroups"><Layers />Ad groups</ToggleGroupItem>
              <ToggleGroupItem value="keywords"><KeyRound />Keywords</ToggleGroupItem>
            </ToggleGroup>
          </div>
        }>
        {rows.length ? <AdTable key={`${level}-${campaign}`} level={level} rows={rows} currency={currency} sort={sort} reversed={reversed} onSort={onSort}
          onCampaign={level === "campaigns" ? (id) => setParams({ campaign: String(id), ads: "keywords" }) : undefined} />
          : <p className="py-6 text-center text-sm text-muted-foreground">{hidden ? "Nothing spent in this period. Clear “Only with spend” to see all rows." : "Nothing delivered in this period."}</p>}
        {hidden > 0 && rows.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{plural(hidden, "row")} without spend hidden.</p>}
      </Section>

      <p className="text-xs text-muted-foreground">
        Spend, impressions, taps and installs come from Apple Ads every 6 hours, in UTC days and in {currency}. Status, budgets and bids are as of the last import.
        Trials, payers and revenue count the customers whose Apple Ads attribution names the campaign, ad group or keyword, first seen in the period
        ({number(ads.customers.matched)} of {number(ads.customers.sinceFirstAdDay)} attributed customers first seen in the period). Revenue is what they paid so far, in USD before store fees, so it grows as they renew.
        {rows.some((r) => r.previous) && " The small figures under spend and cost per install compare the full days to yesterday with the same number of days before."}
      </p>
    </div>
  )
}
