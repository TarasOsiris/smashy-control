import { useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Activity, ArrowDown, ArrowDownWideNarrow, ArrowLeft, ArrowUp, ArrowUpDown, ArrowUpNarrowWide, Bug, CalendarClock, CalendarDays, CalendarPlus, ChevronDown, CircleCheck, CircleDollarSign, CircleHelp, CircleSlash, Clock, Copy, Cpu, CreditCard, Dot, Download, Flag, Gift, Hash, History,
  Hourglass, Image, Info, ExternalLink, Languages, Fingerprint, FlaskConical, KeyRound, Layers, LayoutTemplate, Leaf, Lightbulb, ListChecks, LoaderCircle, Mail, MapPin, Megaphone, MonitorSmartphone, MousePointer2, MousePointerClick, OctagonAlert, Package,
  Phone, RefreshCw, Repeat, Route, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Smartphone, Sparkles, Tag, TrendingUp, TriangleAlert, User, UserMinus, Users, UserX, X, type LucideIcon,
} from "lucide-react"
import { api, ApiError } from "@/lib/api"
import { customerName, customerUrl, PAYMENT_KINDS, paymentCount, productName, type App, type CustomerEvent } from "@/lib/applog"
import {
  acquisition, activitySeries, breakdown, currentPlan, customerState, deviceName, eventLabel, firstSeen, isPaying, journey, lastActive, overview, CUSTOMER_PLATFORMS, customerPlatform, normalizePlatform, type CustomerPlatform, posthogCustomerLink, sentryCustomerLink, sentryIssueLink, shortDate, utcDay,
  type Customer, type CustomerIssue, type RcSubscription, CUSTOMER_SORTS, type CustomerSort, matchedId, matchesSearch, sortCustomers, sortName, sortsUp, riskReasons, RISK_REASONS, type CustomerLinks, type JourneyItem, type Session, atRisk, contact, grantEnds, isGrant, place, readAnalysis, usesNow, locationCountry, storeCountry, deviceLocale, localeLanguage, type AnalysisAction, type AnalysisSection, type CustomerAnalysis, type Finding, type FindingTone } from "@/lib/customers"
import { clock, dateTime, dayLabel, money, number, plural, relative, time } from "@/lib/format"
import { AdsSection } from "./reviews"
import { PaidUsage } from "./paid-usage"
import { FunnelSection } from "./funnel"
import { isFailure } from "@/lib/health"
import { useCustomer, useCustomerAnalysis, useCustomers } from "@/lib/queries"
import { hrefWith, setParams, useParam, useRoute } from "@/lib/router"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PlatformChip, StatusPill } from "@/components/chips"
import { PlatformIcon, StoreIcon } from "@/components/platform-icon"
import { useToast } from "@/components/toaster"
import { CUSTOMER, Hint, Price, RC_STORES } from "./log"
import { countryName, flag, languageName } from "@/lib/countries"

const DAY = 86400000
/** Events that are bookkeeping rather than something a person did. */
const QUIET = new Set(["$set", "$identify", "$create_alias", "$groupidentify", "$feature_flag_called", "Application Opened", "Application Backgrounded"])
const days = (ms: number) => Math.max(1, Math.round(ms / DAY))
const minuteNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const duration = (ms: number) => ms < 60000 ? "<1 min" : `${minuteNumber.format(ms / 60000)} min`

function Section({ title, icon: Icon, description, action, children, className, open, onOpenChange }: {
  title: string
  icon?: LucideIcon
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const visible = open ?? expanded
  return (
    <Collapsible asChild open={visible} onOpenChange={onOpenChange ?? setExpanded}>
      <section className={cn("rounded-lg border bg-card", className)}>
        <header className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="text-sm font-semibold">
              <CollapsibleTrigger className="group flex w-full cursor-pointer items-center gap-1.5 rounded-sm text-left hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                {title}
                <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
              </CollapsibleTrigger>
            </h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </header>
        <CollapsibleContent forceMount hidden={!visible} className="border-t px-4 py-3">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  )
}

const TONE = { warn: "text-amber-600 dark:text-amber-400", bad: "text-destructive", good: "text-emerald-600 dark:text-emerald-400" }
function Stat({ label, value, note, icon: Icon, tone }: { label: string; value: ReactNode; note?: ReactNode; icon?: LucideIcon; tone?: keyof typeof TONE }) {
  return (
    <div className="stat min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{Icon && <Icon className={cn("size-3.5 shrink-0", tone && TONE[tone])} aria-hidden />}<span className="truncate">{label}</span></div>
      <div className="mt-0.5 truncate text-xl font-semibold tracking-tight">{value}</div>
      {note && <div className="mt-0.5 truncate text-xs text-muted-foreground">{note}</div>}
    </div>
  )
}

function ExternalButton({ url, children }: { url: string | null; children: ReactNode }) {
  if (!url) return null
  return <Button asChild variant="outline" size="sm"><a href={url} target="_blank" rel="noopener noreferrer">{children}<ExternalLink /></a></Button>
}

/* ---------- Charts ---------- */

/** 30 days of activity as tiny columns; the last week in the series hue, older days recede. */
function Sparkline({ c }: { c: Customer }) {
  const series = activitySeries(c.posthog?.daily, 30), max = Math.max(1, ...series.map((d) => d.events)), active = series.filter((d) => d.events).length
  if (!c.posthog) return <span className="w-24 text-xs text-muted-foreground">—</span>
  return (
    <span className="sparkline flex h-6 w-24 items-end gap-px" title={`Active ${plural(active, "day")} of the last 30`}>
      <span className="sr-only">Active {plural(active, "day")} of the last 30</span>
      {series.map((d, i) => <span key={d.day} aria-hidden className={cn("flex-1 rounded-t-[1px]", i >= 23 ? "bg-viz-1" : "bg-muted-foreground/35")} style={{ height: d.events ? `${Math.max(12, (d.events / max) * 100)}%` : 0 }} />)}
    </span>
  )
}

type Marks = { payments: CustomerEvent[]; errors: number; crash: boolean }
const RANGES = ["30", "90", "180"] as const
/** Events per day with what happened that day underneath: payments, cancellations and errors. Hover or arrow keys read a day. */
function ActivityChart({ c, events }: { c: Customer; events: CustomerEvent[] }) {
  const [rangeParam, setRange] = useParam("range", "90", RANGES), range = Number(rangeParam), [at, setAt] = useState<number | null>(null)
  const series = activitySeries(c.posthog?.daily, range), max = Math.max(1, ...series.map((d) => d.events))
  const usage = c.posthog?.sessionUsage
  const marks = new Map<string, Marks>()
  const mark = (day: string) => { if (!marks.has(day)) marks.set(day, { payments: [], errors: 0, crash: false }); return marks.get(day)! }
  for (const e of events) mark(utcDay(e.at)).payments.push(e)
  const levels = new Map((c.sentry?.issues ?? []).map((i) => [i.id, i]))
  for (const [day, id, n] of c.sentry?.days ?? []) { const m = mark(day), i = levels.get(id); m.errors += Number(n) || 0; m.crash ||= !!i && (i.unhandled || i.level === "fatal") }
  const shown = at === null ? null : series[at], shownMarks = shown ? marks.get(shown.day) : undefined
  const total = series.reduce((n, d) => n + d.events, 0), activeDays = series.filter((d) => d.events).length
  const move = (delta: number) => setAt((i) => Math.min(series.length - 1, Math.max(0, (i ?? series.length - 1) + delta)))
  return (
    <Section title="Activity" icon={Activity} description={`${number(total)} events on ${plural(activeDays, "day")} in the last ${range} days`}
      action={<ToggleGroup type="single" variant="outline" size="sm" value={String(range)} onValueChange={(v) => { if (v) { setRange(v as typeof rangeParam); setAt(null) } }} aria-label="Range">{RANGES.map((r) => <ToggleGroupItem key={r} value={r}>{r}d</ToggleGroupItem>)}</ToggleGroup>}>
      {usage?.count ? (
        <div className="mb-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Stat icon={Clock} label="Time in app" value={duration(usage.totalMs)} />
            <Stat icon={Clock} label="Average session" value={duration(usage.totalMs / usage.count)} />
            <Stat icon={Clock} label="Longest session" value={duration(usage.longestMs)} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Last 180 days · Time between the first and last event in each of {plural(usage.count, "timed session")}.
          </p>
        </div>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">{usage ? "No timed sessions in the last 180 days." : "Session timing will appear after this customer’s activity is refreshed."}</p>
      )}
      <div className="activity-chart relative outline-none focus-visible:ring-2 focus-visible:ring-ring/50" tabIndex={0} role="group" aria-label={`Events per day, last ${range} days. Use the arrow keys to read a day.`}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1) } else if (e.key === "ArrowRight") { e.preventDefault(); move(1) } }}
        onFocus={() => setAt((i) => i ?? series.length - 1)} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
        <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground"><span>{number(max)}</span>{shown && <span className="sr-only" aria-live="polite">{dayLabel(shown.day)}: {plural(shown.events, "event")}</span>}</div>
        <div className={cn("flex h-36 items-end border-b border-border", range > 60 ? "gap-px" : "gap-[2px]")}>
          {series.map((d, i) => (
            <div key={d.day} className={cn("flex h-full flex-1 items-end justify-center", at === i && "bg-muted/70")} onPointerEnter={() => setAt(i)}>
              <div className={cn("w-full max-w-6 rounded-t-[4px] bg-viz-1 transition-opacity", at !== null && at !== i && "opacity-60")} style={{ height: d.events ? `${Math.max(2, (d.events / max) * 100)}%` : 0 }} />
            </div>
          ))}
        </div>
        {/* What happened each day, under its column. */}
        <div className="relative mt-1 h-4" aria-hidden>
          {series.map((d, i) => {
            const m = marks.get(d.day); if (!m) return null
            const paid = m.payments.some((p) => PAYMENT_KINDS.has(p.kind)), lost = m.payments.some((p) => ["cancel", "trial_cancel", "expire", "refund", "billing"].includes(p.kind))
            const left = `${((i + 0.5) / series.length) * 100}%`
            return (
              <span key={d.day} className="absolute top-0 flex -translate-x-1/2 gap-px" style={{ left }} onPointerEnter={() => setAt(i)}>
                {m.payments.length > 0 && <span className={cn("size-2 rounded-full ring-2 ring-card", paid ? "bg-emerald-500" : lost ? "bg-amber-500" : "bg-sky-500")} />}
                {m.errors > 0 && <span className={cn("size-2 rotate-45 ring-2 ring-card", m.crash ? "bg-destructive" : "bg-muted-foreground/60")} />}
              </span>
            )
          })}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{dayLabel(series[0].day)}</span><span>Today</span></div>
        {shown && (
          <div className="chart-readout pointer-events-none absolute top-5 z-10 w-56 rounded-md border bg-popover px-3 py-2 text-xs shadow-md" style={at! > series.length / 2 ? { right: `${100 - ((at! + 0.5) / series.length) * 100}%` } : { left: `${((at! + 0.5) / series.length) * 100}%` }}>
            <div className="flex items-center gap-1.5 font-medium"><CalendarDays className="size-3.5 text-muted-foreground" />{dayLabel(shown.day)}</div>
            <div className="mt-1 flex items-center gap-1.5"><MousePointerClick className="size-3.5 text-muted-foreground" /><span><b className="font-semibold tabular-nums">{number(shown.events)}</b> <span className="text-muted-foreground">events in {plural(shown.sessions, "session")}</span></span></div>
            {shownMarks?.payments.map((p) => { const [label, Icon] = CUSTOMER[p.kind] ?? CUSTOMER.purchase
              return <div key={p.id} className="mt-0.5 flex items-center gap-1.5"><Icon className="size-3.5 text-muted-foreground" /><span className="text-muted-foreground">{label}</span><Price c={p} /></div> })}
            {!!shownMarks?.errors && <div className={cn("mt-0.5 flex items-center gap-1.5", shownMarks.crash ? "text-destructive" : "text-muted-foreground")}>{shownMarks.crash ? <OctagonAlert className="size-3.5" /> : <Bug className="size-3.5" />}{plural(shownMarks.errors, "error")}{shownMarks.crash && ", with a crash"}</div>}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2 rounded-t-[2px] bg-viz-1" />Events per day</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" />Paid</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" />Cancelled or ended</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rotate-45 bg-destructive" />Crash</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rotate-45 bg-muted-foreground/60" />Error</span>
      </div>
    </Section>
  )
}

/** Ranked bars on one baseline: a label, a bar against the largest value, and the figures. */
function RankedBars({ rows }: { rows: { key: string; label: ReactNode; value: number; figure: ReactNode; bad?: boolean }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 truncate">{r.label}</span>
          <span className="text-right text-xs tabular-nums text-muted-foreground">{r.figure}</span>
          <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", r.bad ? "bg-destructive/80" : "bg-viz-1")} style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

/* ---------- The list ---------- */

const FILTERS = ["paying", "non_paying", "risk", "trials", "lapsed", "all"] as const
type Filter = (typeof FILTERS)[number]
/** Each group's button label and icon, and what its people are called in a sentence. */
const GROUPS: Record<Filter, [string, LucideIcon, string]> = {
  paying: ["Paying", CircleDollarSign, "paying customers"],
  non_paying: ["Non-paying", User, "non-paying customers"],
  risk: ["At risk", TriangleAlert, "customers at risk"],
  trials: ["Trials", Hourglass, "customers in a trial"],
  lapsed: ["Lapsed", UserMinus, "lapsed customers"],
  all: ["All", Users, "customers"],
}
const SORT_KEYS = Object.keys(CUSTOMER_SORTS) as CustomerSort[]
/** The sort in the address: its name, with a leading "-" when turned the other way round. */
const SORT_VALUES = SORT_KEYS.flatMap((k) => [k, `-${k}`])
const SORT_ICONS: Record<CustomerSort, LucideIcon> = { spent: CircleDollarSign, active: Activity, usage: TrendingUp, newest: CalendarPlus, errors: Bug, ends: CalendarClock }
function matches(c: Customer, filter: Filter) {
  if (filter === "paying") return isPaying(c)
  if (filter === "non_paying") return !isPaying(c)
  if (filter === "risk") return atRisk(c) !== null
  if (filter === "trials") return c.status === "trialing"
  if (filter === "lapsed") return c.status === "expired" && c.spent > 0
  return true
}

function SourceBadge({ c }: { c: Customer }) {
  const a = acquisition(c)
  if (!a.ads) return null
  return <span className="inline-flex items-center gap-1 rounded bg-violet-500/10 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 ring-1 ring-violet-500/20 ring-inset dark:text-violet-300"><Megaphone className="size-3" />{a.source === "Apple Search Ads" ? "Search Ads" : a.source}</span>
}

function ErrorBadge({ c }: { c: Customer }) {
  const issues = c.sentry?.issues ?? []
  if (!issues.length) return null
  const crash = issues.some((i) => i.unhandled || i.level === "fatal")
  return <span className={cn("inline-flex items-center gap-1 text-xs", crash ? "text-destructive" : "text-muted-foreground")}>{crash ? <OctagonAlert className="size-3.5" /> : <Bug className="size-3.5" />}{plural(issues.length, crash ? "issue" : "error")}{crash && ", crashed"}</span>
}

/** A small fact with its icon, for the dense lines under a name. */
function Meta({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1"><Icon className="size-3.5 shrink-0" aria-hidden />{children}</span>
}

/** "App Store country", "Google Play country"; web payments (Stripe, Paddle, RevenueCat Billing) have a billing country. */
const storeCountryLabel = (store: string) => ["app_store", "mac_app_store", "play_store", "amazon"].includes(store) ? `${RC_STORES[store]} country` : store ? "Billing country" : "Store country"
const locationTitle = (country: string) => country ? `Location: ${countryName(country)} (from their IP address)` : "Location unknown"

function CustomerPlatformBadge({ platform }: { platform: CustomerPlatform }) {
  return <span aria-label={`Platform: ${CUSTOMER_PLATFORMS[platform]}`}><PlatformChip platform={platform} label={CUSTOMER_PLATFORMS[platform]} /></span>
}

function CustomerRow({ app, c, search }: { app: App; c: Customer; search: string }) {
  const state = customerState(c), plan = currentPlan(c), rc = c.revenuecat, buy = rc?.purchases?.[0]
  const product = productName(plan?.product || buy?.product || "", app.name), store = plan?.store || buy?.store || ""
  const country = locationCountry(c), bought = storeCountry(c), locale = deviceLocale(c)
  const seen = lastActive(c), risk = atRisk(c), who = contact(c), route = useRoute(), now = usesNow(c), platform = customerPlatform(c), other = matchedId(c, search)
  return (
    <li>
      <a href={hrefWith({ customer: c.id }, route)} data-customer={c.id} data-platform={platform} className="customer-item grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted/40 md:grid-cols-[minmax(0,1fr)_6rem_6rem_5.5rem]">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-base leading-none" title={locationTitle(country)}>{flag(country) || <User className="size-4 text-muted-foreground" />}</span>
            {who.name ? <><span className="customer-name text-sm font-medium">{who.name}</span><span className="font-mono text-xs text-muted-foreground">{customerName(c.id)}</span></>
              : <span className="font-mono text-sm font-medium">{customerName(c.id)}</span>}
            <StatusPill tone={state.tone}>{state.label}</StatusPill>
            <CustomerPlatformBadge platform={platform} /><SourceBadge c={c} />
            {plan?.ownership === "family_shared" && <StatusPill tone="pending">Family Sharing</StatusPill>}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {product && <Meta icon={plan ? Repeat : Package}>{product}</Meta>}
            {store && <span className="inline-flex items-center gap-1"><StoreIcon store={store} />{RC_STORES[store] ?? store}
              {bought.country && bought.store === store && <span className="store-country" title={`${storeCountryLabel(bought.store)}: ${countryName(bought.country)}`}>· {flag(bought.country)} {bought.country.toUpperCase()}</span>}</span>}
            {locale && <span className="device-language inline-flex items-center gap-1" title={`Device language: ${languageName(locale)}`}><Languages className="size-3.5 shrink-0" aria-hidden />{localeLanguage(locale)}</span>}
            {now.version && <Meta icon={Tag}>version {now.version}</Meta>}
            {state.note && <Meta icon={CalendarClock}>{state.note}</Meta>}
            {risk && <span className="at-risk inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300"><TriangleAlert className="size-3.5 shrink-0" />{risk.reason}{risk.monthly > 0 && ` · ${money(risk.monthly, "USD")}/month`}</span>}
            <ErrorBadge c={c} />
          </span>
          {other && <span className="matched-id mt-1 flex items-start gap-1 text-xs text-muted-foreground"><Fingerprint className="mt-px size-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-all">{other.label}: <span className="font-mono text-foreground">{other.id}</span></span></span>}
        </span>
        <span className="customer-revenue text-right" title={`Total revenue from this customer: ${money(c.spent, "USD")}, before store fees`}>
          <b className={cn("tabular-nums", c.spent > 0 ? "font-semibold" : "font-normal text-muted-foreground")}>{money(c.spent, "USD")}</b>
          <span className="block text-[11px] text-muted-foreground md:hidden">total revenue</span>
        </span>
        <span className="hidden md:block"><Sparkline c={c} /></span>
        <span className="col-span-2 inline-flex items-center gap-1 text-xs text-muted-foreground md:col-span-1 md:justify-end"><Clock className="size-3 shrink-0" />{seen ? `Active ${relative(seen)}` : "Never seen in the app"}</span>
      </a>
    </li>
  )
}

function LinkNote({ links, app }: { links: CustomerLinks; app: App }) {
  const notes: string[] = []
  if (!links.posthog) notes.push("No PostHog project is named after this app, so app activity is missing.")
  else if (!links.posthogMatched) notes.push(`No PostHog activity is currently imported for ${app.name}’s customers.`)
  if (!notes.length) return null
  return <Alert className="mb-4"><CircleHelp /><AlertDescription>{notes.map((n) => <p key={n}>{n}</p>)}</AlertDescription></Alert>
}

/** The three places a customer is "from", each with what it means; `key` groups customers in the overview. */
const WHERE = {
  location: { short: "Location", title: "Location", icon: MapPin, description: "Where they are, from their IP address", country: true, key: locationCountry },
  store: { short: "Store", title: "Store country", icon: ShoppingBag, description: "Where their store account is registered; it sets their price", country: true, key: (c: Customer) => storeCountry(c).country },
  language: { short: "Language", title: "Device language", icon: Languages, description: "The language set on their phone or computer", country: false, key: (c: Customer) => localeLanguage(deviceLocale(c)) },
} satisfies Record<string, { short: string; title: string; icon: LucideIcon; description: string; country: boolean; key: (c: Customer) => string }>

/** Location, store country and device language as labelled facts, each explaining itself on hover. */
function placeFacts(c: Customer): Fact[] {
  const props = c.posthog?.properties ?? {}, country = locationCountry(c), bought = storeCountry(c), locale = deviceLocale(c)
  const where = place(props.$geoip_city_name, props.$geoip_subdivision_1_name, props.$geoip_country_name || countryName(country))
  return [
    ["Location", where && <Hint tip={WHERE.location.description}>{flag(country)} {where}</Hint>, WHERE.location.icon],
    [storeCountryLabel(bought.store), bought.country && <Hint tip={WHERE.store.description}>{flag(bought.country)} {countryName(bought.country)}</Hint>, WHERE.store.icon],
    ["Device language", locale && <Hint tip={WHERE.language.description}>{languageName(locale)}</Hint>, WHERE.language.icon],
  ]
}

function Overview({ list }: { list: Customer[] }) {
  const o = overview(list)
  const source = (c: Customer) => acquisition(c).source
  const plan = (c: Customer) => currentPlan(c)?.product || c.revenuecat?.purchases?.[0]?.product || "No plan"
  const figure = (b: { customers: number; revenue: number }) => <>{plural(b.customers, "customer")} · {money(b.revenue, "USD")}</>
  const [where, setWhere] = useState<keyof typeof WHERE>("location")
  const w = WHERE[where], scope = where === "store" ? list.filter(w.key) : list
  const whereRows = breakdown(scope, w.key).map((b) => ({ key: b.label, value: b.customers, figure: figure(b),
    label: w.country && b.label !== "Unknown" && b.label !== "Other" ? <>{flag(b.label)} {countryName(b.label)}</> : b.label }))
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat icon={CircleDollarSign} tone="good" label="Customers who paid" value={number(o.paying)} note={`${money(o.revenue, "USD")} in total`} />
        <Stat icon={Repeat} label="Subscribed now" value={number(o.subscribers)} note={o.trials ? `and ${number(o.trials)} in a trial` : "no one in a trial"} />
        <Stat icon={TriangleAlert} tone={o.atRisk ? "warn" : undefined} label="At risk" value={number(o.atRisk)} note={o.atRisk ? `${money(o.atRiskMonthly, "USD")} a month at stake` : "no one is about to lapse"} />
        <Stat icon={Activity} label="Used the app this week" value={number(o.active)} note={`of ${plural(list.length, "customer")}`} />
        <Stat icon={Megaphone} label="Came from ads" value={number(o.fromAds)} note={o.attributed ? `${Math.round((o.fromAds / Math.max(1, o.attributed)) * 100)}% of ${number(o.attributed)} with a known source` : "no attribution data"} />
        <Stat icon={Bug} tone={o.crashed ? "bad" : undefined} label="Hit an error" value={number(o.withErrors)} note={o.crashed ? `${number(o.crashed)} had a crash` : "no crashes"} />
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <Section title="Where they came from" icon={Route}>
          <RankedBars rows={breakdown(list, source).map((b) => ({ key: b.label, label: <span className="inline-flex items-center gap-1.5">{b.label === "Unknown" ? <CircleHelp className="size-3.5 text-muted-foreground" /> : b.label === "Organic" ? <Leaf className="size-3.5 text-muted-foreground" /> : <Megaphone className="size-3.5 text-muted-foreground" />}{b.label}</span>, value: b.customers, figure: figure(b) }))} />
        </Section>
        <Section title={w.title} icon={w.icon} description={where === "store" ? `${w.description} · ${plural(scope.length, "customer")} with a known one` : w.description}
          action={<ToggleGroup type="single" variant="outline" size="sm" value={where} onValueChange={(v) => v && setWhere(v as keyof typeof WHERE)} aria-label="Group customers by">
            {(Object.keys(WHERE) as (keyof typeof WHERE)[]).map((k) => <ToggleGroupItem key={k} value={k} aria-label={WHERE[k].title}>{WHERE[k].short}</ToggleGroupItem>)}
          </ToggleGroup>}>
          {!scope.length ? <p className="text-sm text-muted-foreground">No store country is known yet.</p> : <RankedBars rows={whereRows} />}
        </Section>
        <Section title="Plans" icon={Package}>
          <RankedBars rows={breakdown(list, plan).map((b) => ({ key: b.label, label: <span className="inline-flex items-center gap-1.5">{b.label === "No plan" ? <CircleSlash className="size-3.5 text-muted-foreground" /> : /lifetime/i.test(b.label) ? <ShoppingBag className="size-3.5 text-muted-foreground" /> : <Repeat className="size-3.5 text-muted-foreground" />}{b.label}</span>, value: b.customers, figure: figure(b) }))} />
        </Section>
      </div>
    </>
  )
}

/** The at-risk customers by why, each with what it means; picking one narrows the list to it. */
function RiskReasons({ list, reason, onReason }: { list: Customer[]; reason: string; onReason: (r: string) => void }) {
  const rows = riskReasons(list)
  if (!rows.length) return null
  return (
    <div className="risk-reasons mb-3 grid gap-2 sm:grid-cols-3" role="group" aria-label="Why they are at risk">
      {rows.map((r) => (
        <button key={r.reason} type="button" aria-pressed={reason === r.reason} onClick={() => onReason(reason === r.reason ? "" : r.reason)}
          className={cn("rounded-lg border bg-card px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40", reason === r.reason && "border-amber-500 bg-amber-500/10")}>
          <span className="flex items-baseline justify-between gap-2"><span className="font-medium">{r.reason}</span><span className="tabular-nums">{number(r.customers)}</span></span>
          <span className="block text-xs text-muted-foreground">{r.monthly > 0 && `${money(r.monthly, "USD")} a month · `}{RISK_REASONS[r.reason] ?? ""}</span>
        </button>
      ))}
    </div>
  )
}

/** A column heading that sorts the list by its figure; pressing it again turns the order round. */
function SortHeader({ value, sort, reversed, onSort, className, children }: { value: CustomerSort; sort: CustomerSort; reversed: boolean; onSort: (s: CustomerSort, reversed: boolean) => void; className?: string; children: ReactNode }) {
  const on = value === sort, Arrow = !on ? ArrowUpDown : sortsUp(value, reversed) ? ArrowUp : ArrowDown, next = sortName(value, on && !reversed)
  return (
    <button type="button" onClick={() => onSort(value, on ? !reversed : false)} aria-label={`Sort: ${next}`} title={`Sort: ${next}`}
      className={cn("group inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none", on && "text-foreground", className)}>
      {children}<Arrow className={cn("size-3 shrink-0", !on && "opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60")} aria-hidden />
    </button>
  )
}

const PAGE = 50
/** How far each list view (its address without the open customer) was expanded, so the way back from a portrait keeps the customer in reach. */
const expanded = new Map<string, number>()

/** The customers of the current view under headings that sort them; the headings stay put (and keep focus) as the order changes. */
function CustomerList({ app, list, search, sort, reversed, onSort }: { app: App; list: Customer[]; search: string; sort: CustomerSort; reversed: boolean; onSort: (s: CustomerSort, reversed: boolean) => void }) {
  const header = { sort, reversed, onSort }
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="customer-columns hidden grid-cols-[minmax(0,1fr)_6rem_6rem_5.5rem] items-center gap-x-4 border-b bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
        <span>Customer</span>
        <SortHeader value="spent" {...header} className="justify-self-end">Total revenue</SortHeader>
        <SortHeader value="usage" {...header}>Last 30 days</SortHeader>
        <SortHeader value="active" {...header} className="justify-self-end">Last active</SortHeader>
      </div>
      <CustomerRows app={app} list={list} search={search} />
    </div>
  )
}

/** The rows, 50 at a time; a new view starts again at 50 (rows still in it stay mounted), and "Show all" stays all as the list grows. */
function CustomerRows({ app, list, search }: { app: App; list: Customer[]; search: string }) {
  const view = hrefWith({ customer: null, range: null }, useRoute())
  const [paged, setPaged] = useState(() => ({ view, limit: expanded.get(view) ?? PAGE }))
  if (paged.view !== view) setPaged({ view, limit: expanded.get(view) ?? PAGE })
  const { limit } = paged
  const show = (n: number) => { expanded.set(view, n); setPaged({ view, limit: n }) }
  return (
    <>
      <ul className="customer-list divide-y">{list.slice(0, limit).map((c) => <CustomerRow key={c.id} app={app} c={c} search={search} />)}</ul>
      {list.length > limit && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-sm text-muted-foreground">
          <span className="tabular-nums">Showing {number(limit)} of {number(list.length)}</span>
          <span className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => show(limit + PAGE)}>Show {number(Math.min(PAGE, list.length - limit))} more</Button>
            <Button variant="ghost" size="sm" onClick={() => show(Infinity)}>Show all</Button>
          </span>
        </div>
      )}
    </>
  )
}

/** The search field: Escape or the cross clears it. On a phone, a tap moves it to the top, so the matches show above the keyboard. */
function CustomerSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const mobile = useIsMobile()
  return (
    <InputGroup className="mb-3 h-10 w-full scroll-mt-18 sm:max-w-lg md:h-8">
      <InputGroupAddon><Search /></InputGroupAddon>
      <InputGroupInput value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && value) { e.preventDefault(); e.stopPropagation(); onChange("") } else if (e.key === "Enter" && mobile) e.currentTarget.blur() }}
        placeholder="RevenueCat or other ID, name, email" aria-label="Find a customer by RevenueCat ID, other ID, name, email, country, plan or version"
        onClick={(e) => { if (mobile) e.currentTarget.parentElement?.scrollIntoView({ block: "start" }) }}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
      {value && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="max-md:size-8" aria-label="Clear search" onClick={() => onChange("")}><X /></InputGroupButton></InputGroupAddon>}
    </InputGroup>
  )
}

export function CustomersTab({ app }: { app: App }) {
  const { params } = useRoute(), selected = params.get("customer")
  const query = useCustomers(app.id)
  const usage = params.get("tab") === "usage"
  const scroll = useRef({ view: "", left: 0, top: 0 })
  // The list's filter, sort and search live in the address, so a link (and the way back from a portrait) keeps them.
  const [platform, setPlatform] = useParam("platform", "all", ["all", ...Object.keys(CUSTOMER_PLATFORMS)])
  const [filter] = useParam<Filter>("show", "paying", FILTERS), [reason, setReason] = useParam<string>("reason", ""), [search, setSearch] = useParam<string>("q", "")
  // At-risk customers read soonest-ending first unless another order is picked.
  const defaultSort: CustomerSort = filter === "risk" ? "ends" : "spent"
  const [sortValue, setSort] = useParam<string>("sort", defaultSort, SORT_VALUES), reversed = sortValue.startsWith("-"), sort = sortValue.replace(/^-/, "") as CustomerSort
  if (selected) return <CustomerPortrait key={`${app.id}:${selected}`} app={app} id={selected} />
  if (!query.data) {
    if (query.error) return <Alert variant="destructive"><OctagonAlert /><AlertDescription>{query.error.message}</AlertDescription></Alert>
    return <div aria-busy="true" className="space-y-3"><div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div><Skeleton className="h-64 rounded-lg" /></div>
  }
  const { customers, links } = query.data
  if (!customers.length) return (
    <Empty className="border"><EmptyHeader><EmptyTitle>No customers imported yet</EmptyTitle>
      <EmptyDescription>The host collects all RevenueCat customers hourly, including free users, with their activity from PostHog and errors from Sentry.</EmptyDescription></EmptyHeader></Empty>
  )
  const header = (
    <>
      <CustomerSearch value={search} onChange={usage ? (q) => setParams({ q, page: null }) : setSearch} />
      <LinkNote links={links} app={app} />
      {!!links.pending && <p className="mb-3 text-sm text-muted-foreground">{number(customers.length)} of {number(links.discovered ?? customers.length + links.pending)} customers imported. {plural(links.pending, "customer")} are waiting for their billing history to be checked. The customer list updates as the import progresses.</p>}
    </>
  )
  if (usage) return (
    <div className="max-md:min-h-dvh">
      {header}
      <PaidUsage customers={customers} search={search.trim()} connected={!!links.posthog} scroll={scroll} />
    </div>
  )
  const onPlatform = (c: Customer) => platform === "all" || customerPlatform(c) === platform
  const scoped = customers.filter(onPlatform)
  const needle = search.trim()
  // A search narrows every group, so each button counts the matches it holds.
  const found = needle ? customers.filter((c) => matchesSearch(c, needle)) : customers, matched = needle ? found.filter(onPlatform) : scoped
  // A reason that no match on this platform has filters nothing, so the list never empties without a card to undo it.
  const active = filter === "risk" && matched.some((c) => atRisk(c)?.reason === reason) ? reason : ""
  const inFilter = matched.filter((c) => matches(c, filter))
  const shown = sortCustomers(active ? inFilter.filter((c) => atRisk(c)?.reason === active) : inFilter, sort, reversed)
  const elsewhere = matched.length - inFilter.length
  // An ID can belong to a customer on another platform.
  const otherPlatforms = needle ? found.length - matched.length : 0
  const matchCount = (n: number) => (n === 1 ? "the match" : `${number(n)} matches`)
  const count = (f: Filter) => (f === filter ? inFilter : matched.filter((c) => matches(c, f))).length
  const showGroup = (f: Filter) => setParams({ show: f === "paying" ? null : f, reason: null })
  const sortBy = (s: CustomerSort, back: boolean) => setSort(back ? `-${s}` : s)
  const narrowed = filter !== "paying" || !!needle || !!active || sortValue !== defaultSort
  const clear = () => setParams({ show: null, reason: null, q: null, sort: null })
  const where = platform === "all" ? "" : ` on ${CUSTOMER_PLATFORMS[platform as CustomerPlatform]}`
  const [, , noun] = GROUPS[filter], SortIcon = SORT_ICONS[sort], flip = `Reverse order: ${sortName(sort, !reversed)}`
  return (
    <div className={cn("customers-tab", needle && "max-md:min-h-dvh")}>
      {header}
      <div className="mb-4 space-y-1.5">
        <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setPlatform(v)} aria-label="Customer platform" className="flex flex-wrap justify-start">
          <ToggleGroupItem value="all"><MonitorSmartphone />All platforms {number(customers.length)}</ToggleGroupItem>
          {(Object.keys(CUSTOMER_PLATFORMS) as CustomerPlatform[]).filter((p) => ["ios", "android", "mac"].includes(p) || p === platform || customers.some((c) => customerPlatform(c) === p)).map((p) => (
            <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{CUSTOMER_PLATFORMS[p]} {number(customers.filter((c) => customerPlatform(c) === p).length)}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p hidden={!!needle} className="text-xs text-muted-foreground">Last seen platform. Summary figures and customer counts below follow this selection.</p>
      </div>
      {/* A search is about its matches, so they move up under the field; the summaries stay mounted to come back as they were. */}
      <div hidden={!!needle} className="customers-summary">
        <Overview list={scoped} />
        {platform === "all" && <FunnelSection app={app} />}
        {platform === "all" && <AdsSection app={app} />}
      </div>
      <div className="customer-toolbar mb-3 space-y-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => v && showGroup(v as Filter)} aria-label="Show" className="flex flex-wrap justify-start">
          {FILTERS.map((f) => {
            const [label, Icon] = GROUPS[f], n = count(f)
            return <ToggleGroupItem key={f} value={f} className={cn(!n && f !== filter && "text-muted-foreground")}><Icon />{label} <span className="tabular-nums opacity-70">{number(n)}</span></ToggleGroupItem>
          })}
        </ToggleGroup>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Select value={sort} onValueChange={(v) => sortBy(v as CustomerSort, false)}>
              <SelectTrigger size="sm" aria-label="Sort"><SelectValue><SortIcon />{sortName(sort, reversed)}</SelectValue></SelectTrigger>
              <SelectContent>{SORT_KEYS.map((k) => { const Icon = SORT_ICONS[k]; return <SelectItem key={k} value={k}><Icon />{CUSTOMER_SORTS[k].label}</SelectItem> })}</SelectContent>
            </Select>
            <Button variant="outline" size="icon-sm" aria-pressed={reversed} aria-label={flip} title={flip} onClick={() => sortBy(sort, !reversed)}>
              {sortsUp(sort, reversed) ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
            </Button>
          </div>
          <p role="status" className="customer-count flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground sm:ml-auto">
            <span className="tabular-nums">{number(shown.length)} of {plural(scoped.length, "customer")}{where}{shown.some((c) => c.spent) && ` · ${money(shown.reduce((n, c) => n + c.spent, 0), "USD")} total revenue`}</span>
            {narrowed && <Button variant="link" size="sm" className="h-auto p-0" onClick={clear}>Clear filters</Button>}
          </p>
        </div>
        {elsewhere > 0 && shown.length > 0 && (
          <p className="search-elsewhere text-xs text-muted-foreground">
            {elsewhere === 1 ? "1 more match is" : `${number(elsewhere)} more matches are`} outside {GROUPS[filter][0]}. <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => showGroup("all")}>Show all matches</Button>
          </p>
        )}
      </div>
      {filter === "risk" && <RiskReasons list={matched} reason={active} onReason={setReason} />}
      {shown.length ? (
        <CustomerList app={app} list={shown} search={needle} sort={sort} reversed={reversed} onSort={sortBy} />
      ) : (
        <Empty className="customers-empty border border-solid">
          <EmptyHeader><EmptyDescription className="wrap-anywhere">{needle ? <>No {noun}{where} match “{needle}”.</> : <>No {noun}{where} right now.</>}</EmptyDescription></EmptyHeader>
          <EmptyContent>
            {elsewhere > 0 ? <Button variant="outline" size="sm" onClick={() => showGroup("all")}>Show {matchCount(elsewhere)} in All</Button>
              : otherPlatforms > 0 ? <Button variant="outline" size="sm" onClick={() => setParams({ platform: null, show: "all", reason: null })}>Show {matchCount(otherPlatforms)} on all platforms</Button>
              : needle ? <Button variant="outline" size="sm" onClick={() => setSearch("")}>Clear search</Button>
                : filter !== "all" && <Button variant="outline" size="sm" onClick={() => showGroup("all")}>Show all customers</Button>}
          </EmptyContent>
        </Empty>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><RefreshCw className="size-3 shrink-0" />Updated {relative(Math.max(...customers.map((c) => c.updated)))}. App activity covers 180 days and errors 90. Revenue is what the stores charged, before fees.</p>
    </div>
  )
}

/* ---------- One customer ---------- */

type Fact = [string, ReactNode] | [string, ReactNode, LucideIcon]
function Facts({ rows }: { rows: Fact[] }) {
  const shown = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false)
  if (!shown.length) return null
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {shown.map(([k, v, Icon]) => <div key={k} className="contents"><dt className="flex items-center gap-1.5 text-muted-foreground">{Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
    </dl>
  )
}
/** Icons for the attribution details RevenueCat and the app record. */
const ATTRIBUTION_ICON: Record<string, LucideIcon> = {
  Campaign: Megaphone, "Campaign ID": Hash, "Ad group": Layers, "Ad group ID": Hash, Keyword: KeyRound, "Keyword ID": Hash, Ad: Image, Creative: Image,
  "Ad country": Flag, Placement: LayoutTemplate, "Ad tapped": MousePointer2, Install: Download,
}

function Acquisition({ c }: { c: Customer }) {
  const a = acquisition(c), att = c.revenuecat?.attributes?.$attConsentStatus
  const Icon = a.ads ? Megaphone : a.known ? Leaf : CircleHelp
  return (
    <Section title="Where they came from" icon={Route}>
      <div className="mb-2 flex items-center gap-2 text-base font-semibold"><Icon className="size-4 text-muted-foreground" />{a.source === "Unknown" ? "Source unknown" : a.source}</div>
      <Facts rows={[...a.details.map(([k, v]): Fact => [k, v, ATTRIBUTION_ICON[k] ?? Info]), ["Tracking permission", att ? att.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (x) => x.toUpperCase()) : "", ShieldCheck]]} />
      {!a.known && <p className="mt-2 text-xs text-muted-foreground">Neither RevenueCat nor the app recorded an ad or campaign for this customer.</p>}
    </Section>
  )
}

/** A plan's USD catalog price, 0 when the catalog has none. */
const price = (s: RcSubscription) => Number(s.priceUsd) || 0

/** What one subscription or purchase has brought in so far, labelled so it isn't read as the price. */
function RevenueFigure({ usd, what }: { usd: number; what: string }) {
  return <span className="ml-auto text-right tabular-nums" title={`Revenue from ${what} so far, before store fees`}>{money(usd, "USD")} <span className="text-xs text-muted-foreground">total</span></span>
}

/** The customer's lifetime revenue, the first figure in their portrait. */
function TotalRevenue({ c, events }: { c: Customer; events: CustomerEvent[] }) {
  const payments = paymentCount(events), refunds = events.filter((e) => e.kind === "refund").length
  const note = c.spent > 0 || payments || refunds ? [payments && plural(payments, "payment"), refunds && plural(refunds, "refund"), "before store fees"].filter(Boolean).join(" · ")
    : c.status === "trialing" ? "in a free trial, nothing paid yet" : "nothing paid yet"
  return (
    <div className={cn("total-revenue rounded-lg border px-4 py-2.5 lg:min-w-56 lg:text-right", c.spent > 0 ? "border-emerald-500/30 bg-emerald-500/5" : "bg-card")}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground lg:justify-end"><CircleDollarSign className={cn("size-3.5 shrink-0", c.spent > 0 && TONE.good)} aria-hidden />Total revenue</div>
      <div className={cn("text-3xl font-semibold tracking-tight tabular-nums", c.spent > 0 ? TONE.good : "text-muted-foreground")}>{money(c.spent, "USD")}</div>
      <div className="text-xs text-muted-foreground">{note}</div>
    </div>
  )
}

const SUB_STATUS: Record<string, string> = { active: "Active", trialing: "In trial", expired: "Expired", in_grace_period: "Grace period", in_billing_retry: "Billing retry", paused: "Paused" }
function Plans({ c, app, events, project }: { c: Customer; app: App; events: CustomerEvent[]; project?: string }) {
  const rc = c.revenuecat, payments = paymentCount(events)
  const priced = (rc?.subscriptions ?? []).some((s) => !isGrant(s)) || !!rc?.purchases?.length
  return (
    <Section title="Plans and payments" icon={CreditCard} description={`${money(c.spent, "USD")} total revenue${payments ? ` from ${plural(payments, "payment")}` : ""}`}
      action={project ? <a href={customerUrl({ project, customer: c.id })} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium hover:underline">RevenueCat <ExternalLink className="size-3" /></a> : undefined}>
      <ul className="space-y-3">
        {(rc?.subscriptions ?? []).map((s, i) => isGrant(s) ? (
          <li key={i} className="text-sm">
            <div className="flex flex-wrap items-center gap-x-2"><Gift className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden /><b className="font-medium">{productName(s.product, app.name) || "Free access"}</b><span className="text-muted-foreground">granted in RevenueCat</span></div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 pl-6 text-xs text-muted-foreground">
              {s.startsAt > 0 && <span>since {shortDate(s.startsAt)}</span>}
              {s.access ? <span>{grantEnds(s.periodEndsAt || s.endsAt)}</span> : (s.endsAt || s.periodEndsAt) > 0 && <span>ended {shortDate(s.endsAt || s.periodEndsAt)}</span>}
            </div>
          </li>
        ) : (
          <li key={i} className="text-sm">
            <div className="flex flex-wrap items-center gap-x-2"><Repeat className={cn("size-4 shrink-0", s.access ? "text-sky-600 dark:text-sky-400" : "text-muted-foreground")} aria-hidden /><b className="font-medium">{productName(s.product, app.name) || "Subscription"}</b>{(s.period || price(s)) && <span className="text-muted-foreground" title={price(s) ? "Catalog price in US dollars; the store charges in the customer’s currency" : undefined}>{[price(s) && money(price(s), "USD"), s.period && `per ${s.period}`].filter(Boolean).join(" ")}</span>}<RevenueFigure usd={s.usd} what="this subscription" /></div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 pl-6 text-xs text-muted-foreground">
              <span>{SUB_STATUS[s.status] ?? s.status}{s.access && s.autoRenew === "will_not_renew" ? ", won’t renew" : ""}</span>
              {s.ownership === "family_shared" && <span className="font-medium text-sky-700 dark:text-sky-300">Family Sharing</span>}
              <span className="inline-flex items-center gap-1"><StoreIcon store={s.store} />{RC_STORES[s.store] ?? s.store}</span>
              {s.startsAt > 0 && <span>since {shortDate(s.startsAt)}</span>}
              {s.access && s.periodEndsAt > 0 && <span>{s.ownership === "family_shared" ? "access until" : s.autoRenew === "will_not_renew" ? "ends" : s.status === "trialing" ? "pays" : "renews"} {shortDate(s.periodEndsAt)}</span>}
              {!s.access && s.endsAt > 0 && <span>ended {shortDate(s.endsAt)}</span>}
            </div>
          </li>
        ))}
        {(rc?.purchases ?? []).map((p, i) => (
          <li key={`p${i}`} className="text-sm">
            <div className="flex flex-wrap items-center gap-x-2"><ShoppingBag className={cn("size-4 shrink-0", p.status === "refunded" ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400")} aria-hidden /><b className="font-medium">{productName(p.product, app.name) || "Purchase"}</b><span className="text-muted-foreground">one-time</span><RevenueFigure usd={p.usd} what="this purchase" /></div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 pl-6 text-xs text-muted-foreground"><span>{p.status === "refunded" ? "Refunded" : "Owned"}</span><span className="inline-flex items-center gap-1"><StoreIcon store={p.store} />{RC_STORES[p.store] ?? p.store}</span>{p.at > 0 && <span>{shortDate(p.at)}</span>}</div>
          </li>
        ))}
        {!rc && <li className="text-sm text-muted-foreground">RevenueCat details arrive with the next hourly import.</li>}
        {rc && !rc.subscriptions.length && !rc.purchases.length && <li className="text-sm text-muted-foreground">No trials, subscriptions or purchases recorded.</li>}
      </ul>
      {priced && <div className="plans-total mt-3 flex items-baseline gap-2 border-t pt-2 text-sm"><b className="font-semibold">Total revenue</b><span className="text-xs text-muted-foreground">before store fees</span><b className="ml-auto font-semibold tabular-nums">{money(c.spent, "USD")}</b></div>}
      {!!rc?.entitlements?.length && <div className="mt-3 flex flex-wrap gap-1.5">{rc.entitlements.map((e) => <span key={e} className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/20 ring-inset dark:text-emerald-300"><Sparkles className="size-3" />{e}</span>)}</div>}
      {rc?.experiment?.name && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><FlaskConical className="size-3.5 shrink-0" />In the experiment “{rc.experiment.name}”{rc.experiment.variant && `, variant ${rc.experiment.variant}`}.</p>}
    </Section>
  )
}

function Errors({ c, links }: { c: Customer; links: CustomerLinks }) {
  const issues = c.sentry?.issues ?? []
  const empty = links.sentry ? "No errors or crashes matched to this customer in the last 90 days." : "This app has no Sentry project linked."
  return (
    <Section title="Errors and crashes" icon={Bug} description={issues.length ? `${plural(issues.length, "issue")} in the last 90 days` : undefined}
      action={issues.length ? <a href={sentryCustomerLink(c.id)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium hover:underline">Sentry <ExternalLink className="size-3" /></a> : undefined}>
      {issues.length ? (
        <ul className="space-y-2.5">{issues.map((i) => <IssueLine key={i.id} issue={i} customer={c.id} />)}</ul>
      ) : <p className="text-sm text-muted-foreground">{empty}</p>}
    </Section>
  )
}

function IssueLine({ issue, customer, count }: { issue: CustomerIssue; customer: string; count?: number }) {
  const crash = issue.unhandled || issue.level === "fatal", link = sentryIssueLink(issue.id, customer)
  const Icon = crash ? OctagonAlert : issue.level === "warning" || issue.level === "info" ? TriangleAlert : Bug
  const kind = crash ? "Crash" : issue.level === "warning" ? "Warning" : issue.level === "info" ? "Info" : "Error"
  return (
    <li className="flex gap-2 text-sm">
      <Icon className={cn("mt-0.5 size-4 shrink-0", crash ? "text-destructive" : "text-muted-foreground")} />
      <span className="min-w-0">
        <span className="block break-words">{issue.title || "Untitled issue"}</span>
        <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span className={cn(crash && "font-medium text-destructive")}>{kind}</span>
          <CustomerPlatformBadge platform={normalizePlatform(issue.platform)} />
          <span>{plural(count ?? issue.events, "time")}</span>
          {!!issue.versions?.length && <span>in {issue.versions.join(", ")}</span>}
          {count === undefined && <span>last {relative(issue.lastSeen)}</span>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-mono hover:text-foreground">{issue.shortId || "Sentry"}<ExternalLink className="size-3" /></a>}
        </span>
      </span>
    </li>
  )
}

function TopActions({ c }: { c: Customer }) {
  const top = (c.posthog?.top ?? []).filter(([e]) => !QUIET.has(e)).slice(0, 12)
  if (!top.length) return null
  return (
    <Section title="What they do most" icon={MousePointerClick} description="Events in the last 180 days">
      <RankedBars rows={top.map(([event, n, last]) => ({ key: event, value: n, bad: isFailure(event), figure: <Hint tip={`Last ${time(last)}`}>{number(n)}</Hint>,
        label: <span className={cn("inline-flex items-center gap-1.5", isFailure(event) && "text-destructive")}>{isFailure(event) && <TriangleAlert className="size-3.5" />}{eventLabel(event)}</span> }))} />
    </Section>
  )
}

function Device({ c }: { c: Customer }) {
  const p = c.posthog, rc = c.revenuecat, props = p?.properties ?? {}
  const now = usesNow(c)
  return (
    <Section title="Device and app" icon={MonitorSmartphone}>
      <Facts rows={[
        ...placeFacts(c),
        ["Time zone", props.$geoip_time_zone ?? "", Clock],
        ["Last seen platform", <CustomerPlatformBadge platform={customerPlatform(c)} />, MonitorSmartphone],
        ["Device", deviceName(p?.device, p?.os), Smartphone],
        ["System", now.system, Cpu],
        ["App version", now.version, Tag],
        ["Started on", p?.firstVersion && p.firstVersion !== p.appVersion ? p.firstVersion : "", History],
        ["Versions used", (p?.versions?.length ?? 0) > 1 ? p!.versions!.join(", ") : "", Layers],
        ["First seen", firstSeen(c) ? time(firstSeen(c)) : "", CalendarPlus],
        ["Other IDs", rc?.aliases?.length ? <Hint tip={rc.aliases.join(", ")}>{plural(rc.aliases.length, "ID")}</Hint> : "", Fingerprint],
      ]} />
    </Section>
  )
}

function Properties({ c }: { c: Customer }) {
  const props = Object.entries(c.posthog?.properties ?? {}), attributes = Object.entries(c.revenuecat?.attributes ?? {})
  const custom = props.filter(([k]) => !k.startsWith("$")).sort(([a], [b]) => a.localeCompare(b)), system = props.filter(([k]) => k.startsWith("$")).sort(([a], [b]) => a.localeCompare(b))
  const [open, setOpen] = useState(false)
  if (!props.length && !attributes.length) return null
  const group = (title: string, rows: [string, string][]) => rows.length > 0 && (
    <div className="mt-3 first:mt-0">
      <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</h3>
      <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="truncate font-mono text-muted-foreground" title={k}>{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
    </div>
  )
  return (
    <Section title="Everything else they told us" icon={SlidersHorizontal} description={`${plural(custom.length, "app setting")}, ${plural(attributes.length, "RevenueCat attribute")} and ${number(system.length)} PostHog ${system.length === 1 ? "property" : "properties"}`}>
      {group("Settings and flags the app recorded", custom)}
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild><button type="button" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">{open ? "Hide" : "Show"} RevenueCat attributes and PostHog properties<ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /></button></CollapsibleTrigger>
        <CollapsibleContent>{group("RevenueCat attributes", attributes)}{group("PostHog person properties", system)}</CollapsibleContent>
      </Collapsible>
    </Section>
  )
}

const DETAIL_LIMIT = 4
function SessionItem({ s }: { s: Session }) {
  const [open, setOpen] = useState(false)
  const durationMs = s.durationMs ?? s.end - s.start
  const highlights = s.steps.filter((x) => x.event !== "$screen").slice(0, 8)
  return (
    <div className="session min-w-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <b className="font-medium">Used the app{durationMs > 0 ? ` for ${s.durationMs === undefined && durationMs >= 60000 ? "about " : ""}${duration(durationMs)}` : ""}</b>
          {durationMs <= 0 && <span className="text-xs text-muted-foreground">Duration unavailable</span>}
          <span className="text-xs text-muted-foreground">{plural(s.events.length, "event")}{s.version && ` · ${s.version}`}</span>
          {s.platform && <CustomerPlatformBadge platform={normalizePlatform(s.platform)} />}
          {s.failures > 0 && <span className="inline-flex items-center gap-1 text-xs text-destructive"><TriangleAlert className="size-3.5" />{plural(s.failures, "failure")}</span>}
          <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
        </span>
        {s.screens.length > 0 && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{s.screens.slice(0, 8).join(" → ")}{s.screens.length > 8 ? " → …" : ""}</span>}
        {!open && highlights.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {highlights.map((x, i) => <span key={i} className={cn("rounded px-1.5 py-0.5 text-[11px] ring-1 ring-inset", x.failure ? "bg-destructive/10 text-destructive ring-destructive/20" : "bg-muted text-muted-foreground ring-border")}>{eventLabel(x.event)}{x.count > 1 && ` ×${x.count}`}</span>)}
            {s.steps.length > highlights.length + s.steps.filter((x) => x.event === "$screen").length && <span className="px-1 text-[11px] text-muted-foreground">…</span>}
          </span>
        )}
      </button>
      {open && (
        <ol className="session-steps mt-2 space-y-1 border-l pl-3 text-xs">
          {s.steps.map((x, i) => {
            const detail = Object.entries(x.detail)
            return (
              <li key={i} className="flex gap-2">
                <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{clock(x.at)}</span>
                <span className="min-w-0">
                  <span className={cn(x.failure && "font-medium text-destructive")}>{x.failure && <TriangleAlert className="mr-1 inline size-3" />}{eventLabel(x.event, x.screen)}</span>
                  {x.count > 1 && <span className="text-muted-foreground"> ×{x.count}</span>}
                  {detail.length > 0 && <span className="ml-1.5 text-muted-foreground">{detail.slice(0, DETAIL_LIMIT).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ")}{detail.length > DETAIL_LIMIT && " · …"}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

function JourneyRow({ x, customer }: { x: JourneyItem; customer: string }) {
  if (x.kind === "payment") {
    const [label, Icon, tint] = CUSTOMER[x.event.kind] ?? CUSTOMER.purchase
    return (
      <li className="flex gap-3">
        <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{clock(x.at)}</span>
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full ring-1 ring-inset", tint)}><Icon className="size-3.5" /></span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 pt-0.5"><b className="font-medium">{label}</b><span className="inline-flex items-center gap-1 text-muted-foreground"><StoreIcon store={x.event.store} />{RC_STORES[x.event.store] ?? x.event.store}</span><span className="text-muted-foreground">{x.event.product}</span><Price c={x.event} /></span>
      </li>
    )
  }
  if (x.kind === "error") {
    return (
      <li className="flex gap-3">
        <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{x.exact ? clock(x.at) : ""}</span>
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive ring-1 ring-destructive/25 ring-inset"><Bug className="size-3.5" /></span>
        <ul className="min-w-0 flex-1 pt-0.5"><IssueLine issue={x.issue} customer={customer} count={x.count} /></ul>
      </li>
    )
  }
  if (x.kind === "seen") {
    return (
      <li className="flex gap-3">
        <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{clock(x.at)}</span>
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground ring-1 ring-border ring-inset"><Fingerprint className="size-3.5" /></span>
        <span className="pt-0.5 font-medium">{x.label}</span>
      </li>
    )
  }
  return (
    <li className="flex gap-3">
      <span className="w-12 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{clock(x.at)}</span>
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sky-500/10 text-sky-700 ring-1 ring-sky-500/25 ring-inset dark:text-sky-300"><MonitorSmartphone className="size-3.5" /></span>
      <span className="min-w-0 flex-1 pt-0.5"><SessionItem s={x.session} /></span>
    </li>
  )
}

const JOURNEY_PAGE = 10
function Journey({ c, events, links }: { c: Customer; events: CustomerEvent[]; links: CustomerLinks }) {
  const [shown, setShown] = useState(JOURNEY_PAGE)
  const groups = journey(c, events)
  const ph = posthogCustomerLink(links.posthog, c.posthog?.persons)
  return (
    <Section title="Journey" icon={Route} description="Payments, app sessions and errors, newest first. Sessions show the latest 400 things they did."
      action={ph ? <a href={ph} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium hover:underline">All events in PostHog <ExternalLink className="size-3" /></a> : undefined}>
      {groups.length ? (
        <div className="journey space-y-4">
          {groups.slice(0, shown).map((g) => (
            <div key={g.day}>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><CalendarDays className="size-3.5" />{dayLabel(g.day)}</h3>
              <ol className="space-y-2.5 text-sm">{g.items.map((x, i) => <JourneyRow key={`${x.kind}-${x.at}-${i}`} x={x} customer={c.id} />)}</ol>
            </div>
          ))}
          {groups.length > shown && <Button variant="outline" size="sm" onClick={() => setShown(shown + JOURNEY_PAGE)}><History />Show older days</Button>}
        </div>
      ) : <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
    </Section>
  )
}

function NoActivity({ links, app, c }: { links: CustomerLinks; app: App; c: Customer }) {
  const text = !links.posthog ? `${app.name} has no PostHog project named after it, so there is no app activity.`
    : !c.posthogChecked ? "Activity hasn’t been imported for this customer yet. Background enrichment is still pending."
    : "No PostHog events matched to this customer in the last 180 days."
  return <Section title="Activity" icon={Activity}><p className="text-sm text-muted-foreground">{text}</p></Section>
}

/** Text with its key numbers and phrases (marked **like this** by the analysis) in bold. */
function Marked({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-foreground">{part}</strong> : part))}</>
}
/** How the analysis reads the customer's future, as a banner color and label. */
const OUTLOOK: Record<string, { label: string; icon: LucideIcon; box: string; text: string }> = {
  "likely to stay": { label: "Likely to stay", icon: TrendingUp, box: "border-emerald-600/70 bg-emerald-500/10", text: "text-emerald-800 dark:text-emerald-300" },
  "at risk": { label: "At risk", icon: TriangleAlert, box: "border-amber-500/80 bg-amber-500/10", text: "text-amber-800 dark:text-amber-300" },
  "already gone": { label: "Already gone", icon: UserX, box: "border-destructive/70 bg-destructive/10", text: "text-destructive" },
  "too early to tell": { label: "Too early to tell", icon: Hourglass, box: "border-border bg-muted/50", text: "text-muted-foreground" },
}
const FINDING: Record<FindingTone, [typeof CircleCheck, string, string]> = {
  bad: [OctagonAlert, "text-destructive", "Problem"], warning: [TriangleAlert, "text-amber-600 dark:text-amber-400", "Worth watching"],
  good: [CircleCheck, "text-emerald-600 dark:text-emerald-400", "Good sign"], neutral: [Dot, "text-muted-foreground", ""],
}
function Findings({ items, className }: { items: Finding[]; className?: string }) {
  return (
    <ul className={cn("space-y-1.5", className)}>
      {items.map((f, i) => { const [Icon, color, label] = FINDING[f.tone]
        return <li key={i} data-tone={f.tone} className="flex gap-2"><Icon className={cn("mt-0.5 size-4 shrink-0", color)} aria-label={label || undefined} aria-hidden={!label} /><span className="min-w-0"><Marked text={f.text} /></span></li> })}
    </ul>
  )
}
const PRIORITY: Record<AnalysisAction["priority"], string> = {
  high: "bg-destructive/10 text-destructive ring-destructive/25", medium: "bg-amber-500/10 text-amber-800 ring-amber-500/30 dark:text-amber-300", low: "bg-muted text-muted-foreground ring-border",
}
const SECTION_ICON: Record<AnalysisSection["kind"], typeof CircleCheck> = { money: CircleDollarSign, usage: Activity, problems: Bug, acquisition: Megaphone, device: Smartphone, other: Info }

/** The analysis for scanning: the outlook first, then what matters most and what to do, then the detail, then what's missing. */
function AnalysisBody({ raw }: { raw: unknown }) {
  const r = readAnalysis(raw), outlook = OUTLOOK[r.outlook.verdict] ?? OUTLOOK["too early to tell"]
  const [gapsOpen, setGapsOpen] = useState(false)
  return (
    <div className="analysis-result space-y-4 text-sm">
      <div className={cn("analysis-outlook rounded-md border-l-4 px-4 py-3", outlook.box)}>
        <p className={cn("flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase", outlook.text)}><outlook.icon className="size-4" aria-hidden />{outlook.label}</p>
        <p className="mt-1 text-base leading-snug font-semibold"><Marked text={r.headline} /></p>
        {r.outlook.why && <p className="mt-1"><Marked text={r.outlook.why} /></p>}
        {r.summary && <p className="mt-2 leading-relaxed text-muted-foreground"><Marked text={r.summary} /></p>}
      </div>
      {(r.highlights.length > 0 || r.actions.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {r.highlights.length > 0 && (
            <div className="analysis-highlights min-w-0">
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold"><Lightbulb className="size-4 text-muted-foreground" />What matters most</h3>
              <Findings items={r.highlights} />
            </div>
          )}
          {r.actions.length > 0 && (
            <div className="analysis-actions min-w-0">
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold"><ListChecks className="size-4 text-muted-foreground" />What you could do</h3>
              <ol className="space-y-1.5">
                {r.actions.map((a, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className={cn("mt-px w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-medium capitalize ring-1 ring-inset", PRIORITY[a.priority])}>{a.priority}</span>
                    <span className="min-w-0"><Marked text={a.text} /></span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
      {r.sections.length > 0 && (
        <div className="analysis-sections grid gap-3 md:grid-cols-2">
          {r.sections.map((s, i) => { const Icon = SECTION_ICON[s.kind]
            return (
              <div key={`${s.title}-${i}`} className="min-w-0 rounded-md border px-3 py-2.5">
                <h3 className="mb-1.5 flex items-center gap-1.5 font-medium"><Icon className="size-4 text-muted-foreground" />{s.title}</h3>
                <Findings items={s.points} className="text-[13px]" />
              </div>
            ) })}
        </div>
      )}
      {r.gaps.length > 0 && (
        <Collapsible open={gapsOpen} onOpenChange={setGapsOpen}>
          <CollapsibleTrigger asChild><button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"><CircleHelp className="size-3.5" />Missing data ({r.gaps.length})<ChevronDown className={cn("size-3.5 transition-transform", gapsOpen && "rotate-180")} /></button></CollapsibleTrigger>
          <CollapsibleContent><ul className="analysis-gaps mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{r.gaps.map((g, i) => <li key={i}><Marked text={g} /></li>)}</ul></CollapsibleContent>
        </Collapsible>
      )}
    </div>
  )
}

/**
 * Codex's summary of the customer, kept until refreshed: when it was generated, a refresh in progress (the last one stays on
 * screen meanwhile), a failed refresh, and a hint when they used the app after it was written.
 */
function AiAnalysis({ a, c, onRun, busy, open, onOpenChange }: {
  a: CustomerAnalysis
  c: Customer
  onRun: () => void
  busy: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const working = a.status === "queued" || a.status === "running", written = a.analysis?.result ? a.analysis : null
  if (!written && !working && a.status !== "failed") return null
  const generated = written?.generated ?? 0, job = a.job
  return (
    <Section title="AI analysis" icon={Sparkles} className="ai-analysis mb-4" open={open} onOpenChange={onOpenChange}
      description={written ? <>Generated <time className="analysis-date font-medium text-foreground" dateTime={new Date(generated).toISOString()}>{dateTime(generated)}</time> ({relative(generated)}) by Codex{written.model ? ` ${written.model}` : ""}, without their name or contact details</> : undefined}
      action={written ? <Button variant="outline" size="sm" onClick={onRun} disabled={busy || working}>{working ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{working ? "Refreshing…" : "Refresh"}</Button> : undefined}>
      {working && (
        <p role="status" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 shrink-0 animate-spin" />
          {a.status === "running" ? `Codex is reading their portrait (started ${relative(job?.started)}). This takes a minute or two.`
            : a.runnerOnline ? "Waiting for Codex…" : "Waiting for the host’s AI runner, which hasn’t checked in lately. It starts with the maintenance installer."}
          {written && " The analysis below stays until the new one is ready."}
        </p>
      )}
      {a.status === "failed" && (
        <Alert variant="destructive" className="mb-3"><OctagonAlert /><AlertDescription className="flex flex-wrap items-center gap-2">
          {written ? `Couldn’t refresh: ${job?.error || "the analysis failed."}` : job?.error || "The analysis failed."}
          {!written && <Button variant="outline" size="sm" onClick={onRun} disabled={busy}>Try again</Button>}
        </AlertDescription></Alert>
      )}
      {written && !working && lastActive(c) > generated && <p className="analysis-stale mb-3 text-xs text-amber-700 dark:text-amber-300">They used the app after this analysis was generated. Refresh to include it.</p>}
      {written && <AnalysisBody raw={written.result} />}
    </Section>
  )
}

function CustomerPortrait({ app, id }: { app: App; id: string }) {
  const query = useCustomer(app.id, id), toast = useToast(), analysis = useCustomerAnalysis(app.id, id), client = useQueryClient(), [asking, setAsking] = useState(false)
  const [analysisOpen, setAnalysisOpen] = useState(false)
  const analyze = async () => {
    setAnalysisOpen(true)
    setAsking(true)
    try { client.setQueryData(["analysis", app.id, id], await api<CustomerAnalysis>(`/api/customer/analysis?app=${app.id}&id=${encodeURIComponent(id)}`, { method: "POST" })) }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn’t start the analysis.", true) }
    finally { setAsking(false) }
  }
  const a = analysis.data, working = a?.status === "queued" || a?.status === "running", hasAnalysis = !!a?.analysis?.result
  const route = useRoute()
  const back = <a href={hrefWith({ customer: null, range: null }, route)} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{route.params.get("tab") === "usage" ? "Paid usage" : "All customers"}</a>
  if (!query.data) {
    if (query.error instanceof ApiError && query.error.status === 404) return <>{back}<Empty className="border"><EmptyHeader><EmptyTitle>No portrait yet</EmptyTitle><EmptyDescription>This customer is new to the panel. Their portrait arrives with the next hourly import.</EmptyDescription></EmptyHeader></Empty></>
    if (query.error) return <>{back}<Alert variant="destructive"><OctagonAlert /><AlertDescription>{query.error.message}</AlertDescription></Alert></>
    return <>{back}<div aria-busy="true" className="space-y-3"><Skeleton className="h-16 rounded-lg" /><div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div><Skeleton className="h-64 rounded-lg" /></div></>
  }
  const { customer: c, events, links } = query.data
  const state = customerState(c), p = c.posthog
  const country = locationCountry(c), places = placeFacts(c).filter(([, v]) => v)
  const since = firstSeen(c), seen = lastActive(c), issues = c.sentry?.issues ?? [], now = usesNow(c), who = contact(c)
  const crashes = issues.filter((i) => i.unhandled || i.level === "fatal").length
  const copy = async () => { try { await navigator.clipboard.writeText(c.id); toast("Customer ID copied.") } catch { toast("Couldn’t copy the ID.", true) } }
  return (
    <div className="customer-portrait">
      {back}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 lg:flex-nowrap">
        <div className="min-w-0 lg:flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-2xl leading-none" title={locationTitle(country)}>{flag(country) || <Users className="size-6 text-muted-foreground" />}</span>
            {who.name ? <><h2 className="customer-name text-xl font-semibold">{who.name}</h2><span className="font-mono text-sm text-muted-foreground">{customerName(c.id)}</span></>
              : <h2 className="font-mono text-xl font-semibold">{customerName(c.id)}</h2>}
            <StatusPill tone={state.tone}>{state.label}</StatusPill>
            <CustomerPlatformBadge platform={customerPlatform(c)} />
            {state.note && <span className="text-sm text-muted-foreground">{state.note}</span>}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            {([[Smartphone, deviceName(p?.device, p?.os)], [Cpu, now.system], [Tag, now.version && `version ${now.version}`]] as [LucideIcon, string][])
              .filter(([, text]) => text).map(([Icon, text]) => <Meta key={text} icon={Icon}>{text}</Meta>)}
          </p>
          {places.length > 0 && (
            <p className="customer-places mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
              {places.map(([label, value, Icon]) => <span key={label} className="inline-flex items-center gap-1">{Icon && <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}<span className="text-muted-foreground">{label}</span>{value}</span>)}
            </p>
          )}
          {(who.email || who.phone) && (
            <p className="customer-contact mt-0.5 flex flex-wrap gap-x-3 text-sm">
              {who.email && <a href={`mailto:${who.email}`} className="inline-flex min-w-0 items-center gap-1 break-all hover:underline"><Mail className="size-3.5 text-muted-foreground" />{who.email}</a>}
              {who.phone && <a href={`tel:${who.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:underline"><Phone className="size-3.5 text-muted-foreground" />{who.phone}</a>}
            </p>
          )}
          {since > 0 && <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"><CalendarDays className="size-3.5 shrink-0" />With you for {plural(days(Date.now() - since), "day")}, since {shortDate(since)}</p>}
        </div>
        <div className="flex w-full flex-col gap-2 lg:w-auto lg:max-w-sm lg:shrink-0 lg:items-end">
          <TotalRevenue c={c} events={events} />
          <div className="flex flex-wrap gap-2 lg:justify-end">
          {!hasAnalysis && <Button size="sm" onClick={analyze} disabled={asking || working || !a}>{working ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{working ? "Analyzing…" : "Analyze with AI"}</Button>}
          <Button variant="outline" size="sm" onClick={copy}><Copy />Copy ID</Button>
          <ExternalButton url={links.project ? customerUrl({ project: links.project, customer: c.id }) : null}>RevenueCat</ExternalButton>
          <ExternalButton url={posthogCustomerLink(links.posthog, p?.persons)}>PostHog</ExternalButton>
          {links.sentry ? <ExternalButton url={sentryCustomerLink(c.id)}>Sentry</ExternalButton> : null}
          </div>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat icon={CalendarDays} label="Days in the app" value={p ? number(p.days) : "—"} note={p && since ? `of ${plural(days(Date.now() - Math.max(since, Date.now() - 180 * DAY)), "day")}` : "no activity data"} />
        <Stat icon={MonitorSmartphone} label="Sessions" value={p ? number(p.sessions) : "—"} note={p ? `${number(p.events)} events` : undefined} />
        <Stat icon={Clock} label="Last active" value={seen ? relative(seen) : "—"} note={seen ? time(seen) : undefined} />
        <Stat icon={crashes ? OctagonAlert : Bug} tone={crashes ? "bad" : undefined} label="Errors" value={number(issues.length)} note={issues.length ? (crashes ? plural(crashes, "crash") : "no crashes") : links.sentry ? "none matched in 90 days" : "no Sentry project"} />
        <Stat icon={acquisition(c).ads ? Megaphone : acquisition(c).known ? Leaf : CircleHelp} label="Source" value={acquisition(c).source} note={acquisition(c).details[0]?.[1]} />
      </div>
      {a && <AiAnalysis a={a} c={c} onRun={analyze} busy={asking} open={analysisOpen} onOpenChange={setAnalysisOpen} />}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {p ? <ActivityChart c={c} events={events} /> : <NoActivity links={links} app={app} c={c} />}
          <Journey c={c} events={events} links={links} />
        </div>
        <div className="min-w-0 space-y-4">
          <Plans c={c} app={app} events={events} project={links.project} />
          <Acquisition c={c} />
          <Errors c={c} links={links} />
          <TopActions c={c} />
          <Device c={c} />
          <Properties c={c} />
        </div>
      </div>
    </div>
  )
}
