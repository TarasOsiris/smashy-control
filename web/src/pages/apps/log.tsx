import { createContext, useContext, useId, useMemo, useState, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Apple, ArrowDown, ArrowRight, ArrowUp, BadgeCheck, BadgeDollarSign, BookOpen, Bot, Bug, CheckCheck, CircleDollarSign, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleAlert, CircleCheck, ClipboardList, Code, Clock, CreditCard, Download, ExternalLink, FlaskConical, Gauge, GitCommitHorizontal, MapPin,
  Hourglass, Languages, Layers, Megaphone, OctagonAlert, Palette, Plane, Play, Repeat, RotateCcw, Rocket, Search, ShoppingBag, Sparkles, Tag, TestTubeDiagonal, TimerOff, TriangleAlert, Undo2, User, UserMinus, UserPlus, Users, UserX, Wrench,
  type LucideIcon,
} from "lucide-react"
import { api } from "@/lib/api"
import {
  byDay, customerName, customerUrl, daySummary, entries, feedStart, hasFigures, listedDays, PAYMENT_KINDS, markable, platformsOf, PLATFORMS, productName, purchasesByDay, splitGuide, trialRows, unlisted, STORES, statusLabel, statusTone, TRACKS,
  type App, type AppsData, type Change, type CustomerEvent, type CustomerSource, type CustomerUsage, type Entry, type LogItem, type LogView, type MergedRelease, type Purchase, type Screen, type TestGuide,
} from "@/lib/applog"
import { clock, dayLabel, duration, money, number, plural, relative, time } from "@/lib/format"
import { healthLink, MIN_PEOPLE, percent, percentFine, plainVersion, releaseHealth, signalLink, type Analytics, type CrashLine, type HealthLine, type Issue, type ReleaseHealth, type Signal } from "@/lib/health"
import { customerHref } from "@/lib/customers"
import { countryName, flag } from "@/lib/countries"
// Pages that show countries import them from here too.
export { countryName, flag }
import { href } from "@/lib/router"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppIcon } from "@/components/app-icon"
import { AdsBadge, PlatformChip, StatusPill, TypeChip } from "@/components/chips"
import { PlatformIcon, StoreIcon } from "@/components/platform-icon"
import { RevenueCatLogo } from "@/components/store-logos"
import { useToast } from "@/components/toaster"

const MUTED = "bg-muted text-muted-foreground ring-border"
const TYPES: Record<string, [string, LucideIcon, string]> = {
  feature: ["Feature", Sparkles, "bg-indigo-500/10 text-indigo-700 ring-indigo-500/20 dark:text-indigo-300"],
  fix: ["Fix", Bug, "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-300"],
  perf: ["Performance", Gauge, "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"],
  ui: ["Design", Palette, "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300"],
  l10n: ["Localization", Languages, "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300"],
  aso: ["ASO", Search, "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300"],
  monetization: ["Monetization", BadgeDollarSign, "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"],
  release: ["Version", Tag, MUTED],
  refactor: ["Refactor", Code, MUTED],
  tests: ["Tests", TestTubeDiagonal, MUTED],
  docs: ["Docs", BookOpen, MUTED],
  tooling: ["Tooling", Wrench, MUTED],
  marketing: ["Marketing", Megaphone, "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300"],
  revert: ["Revert", Undo2, "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-300"],
}
const STORE_ICONS: Record<string, LucideIcon> = { app_store: Apple, testflight: Plane, play: Play, direct: Download }
const GOOD = "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
const WARN = "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300"
const INFO = "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300"
const RENEW = "bg-violet-500/10 text-violet-700 ring-violet-500/25 dark:text-violet-300"
const BAD = "bg-destructive/10 text-destructive ring-destructive/25"
/** Customer event kinds: label, icon, tint, and whether RevenueCat dates it (false: noticed by the import). */
export const CUSTOMER: Record<string, [string, LucideIcon, string, boolean]> = {
  family_share: ["Family Sharing", Users, INFO, true],
  family_end: ["Family Sharing ended", Users, MUTED, true],
  trial: ["Trial started", Hourglass, INFO, true],
  new: ["New subscriber", UserPlus, GOOD, true],
  conversion: ["Trial converted", BadgeCheck, GOOD, true],
  renewal: ["Renewed", Repeat, RENEW, true],
  purchase: ["Bought", ShoppingBag, GOOD, true],
  cancel: ["Cancelled", UserX, WARN, false],
  trial_cancel: ["Trial cancelled", TimerOff, WARN, false],
  resume: ["Turned auto-renew back on", RotateCcw, INFO, false],
  billing: ["Billing issue", CreditCard, BAD, false],
  expire: ["Subscription ended", UserMinus, MUTED, true],
  trial_end: ["Trial ended", TimerOff, MUTED, true],
  refund: ["Refunded", Undo2, BAD, true],
}
/** Shorter labels for the later steps of a merged trial row ("Trial started → Cancelled"). */
const NEXT_STEP: Record<string, string> = { trial_cancel: "Cancelled", trial_end: "Ended" }
export const RC_STORES: Record<string, string> = { app_store: "App Store", mac_app_store: "Mac App Store", play_store: "Google Play", stripe: "Stripe", rc_billing: "Web", paddle: "Paddle", amazon: "Amazon" }


export function TypeBadge({ type }: { type: string }) {
  const [label, Icon, tint] = TYPES[type] ?? TYPES.feature
  return <TypeChip icon={<Icon />} label={label} className={tint} />
}

export function Hint({ children, tip }: { children: ReactNode; tip: ReactNode }) {
  return <Tooltip><TooltipTrigger asChild><span className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">{children}</span></TooltipTrigger><TooltipContent className="max-w-xs">{tip}</TooltipContent></Tooltip>
}

function AppTag({ app }: { app?: App }) {
  if (!app) return null
  return <a href={href("apps", { app: app.slug })} className="app-tag inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"><AppIcon app={app} className="size-4 rounded text-[7px]" />{app.name}</a>
}

export function useMark(id: number) {
  const client = useQueryClient(), toast = useToast()
  return useMutation({
    mutationFn: (marked: boolean) => api(`/api/changes/${id}`, { method: "POST", body: { marked } }),
    onMutate: (marked) => client.setQueryData<AppsData>(["apps"], (d) => d && { ...d, changes: d.changes.map((c) => (c.id === id ? { ...c, marked } : c)) }),
    onError: (e) => { toast(e.message, true); void client.invalidateQueries({ queryKey: ["apps"] }) },
  })
}

/* ---------- Timeline rows ---------- */

/** A row's time, for the details line on phones where there is no time column. */
const RowTime = createContext<ReactNode>(null)
function PhoneTime() {
  const time = useContext(RowTime)
  return time ? <span className="tabular-nums sm:hidden">{time}</span> : null
}

/** One entry of the timeline: its time, a node on the line (named by `label`) and the content. */
function Row({ at, node, tint, children, last, approx, label }: { at: number | null; node: LucideIcon; tint: string; children: ReactNode; last?: boolean; approx?: ReactNode; label?: string }) {
  const Icon = node, time = approx ?? (at ? clock(at) : "")
  return (
    <li className="timeline-row relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[4.25rem_2rem_minmax(0,1fr)]">
      <span className="hidden pt-1.5 text-right text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:block">{time}</span>
      <span className="relative flex justify-center">
        {!last && <span aria-hidden className="absolute top-2 -bottom-2 w-px bg-border" />}
        {/* The opaque backing keeps the line from showing through the tinted circle. */}
        <span className="relative z-[1] rounded-full bg-background outline-4 outline-background" title={label}>
          <span className={cn("grid size-7 place-items-center rounded-full ring-1 ring-inset sm:size-8", tint)}><Icon className="size-3.5 sm:size-4" />{label && <span className="sr-only">{label}</span>}</span>
        </span>
      </span>
      <div className={cn("min-w-0 pb-4", last && "pb-1")}><RowTime.Provider value={time}>{children}</RowTime.Provider></div>
    </li>
  )
}

/** The commit's "How to test" section, laid out for a tester: where to go, what to prepare, the steps, what should happen. */
export function GuideCard({ guide }: { guide: TestGuide }) {
  const section = (Icon: LucideIcon, title: string, children: ReactNode) => (
    <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2">
      <Icon className="mt-0.5 size-4 text-muted-foreground" />
      <div><div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>{children}</div>
    </div>
  )
  return (
    <div className="test-guide mt-2 grid gap-3 rounded-lg border border-sky-500/25 bg-sky-500/5 px-3 py-2.5 text-sm">
      {guide.where.length > 0 && section(MapPin, "Where", <ul className="mt-0.5 space-y-0.5">{guide.where.map((w, i) => <li key={i} className="font-medium">{w}</li>)}</ul>)}
      {guide.setup.length > 0 && section(ClipboardList, "Before you start", <ul className="mt-0.5 space-y-0.5">{guide.setup.map((w, i) => <li key={i}>{w}</li>)}</ul>)}
      {guide.steps.length > 0 && section(FlaskConical, "Steps", <ol className="mt-0.5 list-decimal space-y-0.5 pl-4">{guide.steps.map((w, i) => <li key={i}>{w}</li>)}</ol>)}
      {guide.expect.length > 0 && section(CheckCheck, "Expected", <ul className="mt-0.5 space-y-0.5">{guide.expect.map((w, i) => <li key={i}>{w}</li>)}</ul>)}
    </div>
  )
}

/** A commit's screenshots as thumbnails; each opens full size, and the arrow keys or buttons move between them. */
export function Screens({ shots, title }: { shots: Screen[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null)
  const shot = open === null ? null : shots[open]
  const step = (by: number) => setOpen((i) => (i === null ? i : (i + by + shots.length) % shots.length))
  const name = (s: Screen, i: number) => s.caption || `Screenshot ${i + 1}`
  return (
    <>
      <ul className="screens mt-2 flex gap-2 overflow-x-auto pb-1" aria-label="Screenshots">
        {shots.map((s, i) => (
          <li key={s.url} className="shrink-0">
            <button type="button" data-screen={i} onClick={() => setOpen(i)} title={s.caption || "Open screenshot"}
              className="block overflow-hidden rounded-md border bg-muted outline-none transition-shadow hover:ring-2 hover:ring-ring/40 focus-visible:ring-2 focus-visible:ring-ring">
              <img src={s.thumb} alt={name(s, i)} loading="lazy" decoding="async" width={s.width} height={s.height} className="h-20 w-auto max-w-56 object-cover" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={shot !== null} onOpenChange={(o) => { if (!o) setOpen(null) }}>
        {shot && open !== null && (
          <DialogContent className="screen-viewer gap-3 p-3 sm:max-w-4xl"
            onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1) }}>
            <DialogTitle className="pr-8 text-sm leading-snug">{shot.caption || title}</DialogTitle>
            <DialogDescription className="sr-only">Screenshot {open + 1} of {shots.length}</DialogDescription>
            <img src={shot.url} alt={name(shot, open)} width={shot.width} height={shot.height} className="mx-auto h-auto max-h-[78vh] w-auto max-w-full rounded-md object-contain" />
            {shots.length > 1 && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <Button variant="outline" size="sm" onClick={() => step(-1)}><ChevronLeft />Previous</Button>
                <span className="tabular-nums">{open + 1} / {shots.length}</span>
                <Button variant="outline" size="sm" onClick={() => step(1)}>Next<ChevronRight /></Button>
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

function ChangeRow({ change, app, perApp, last, nested }: { change: Change; app?: App; perApp: boolean; last?: boolean; nested?: boolean }) {
  const mark = useMark(change.id), [open, setOpen] = useState(false), [testing, setTesting] = useState(false)
  const [label, Icon, tint] = TYPES[change.type] ?? TYPES.feature
  const { text, guide } = splitGuide(change.details), steps = guide && !guide.none ? guide : null
  const repo = app && app.repos.length > 1 ? `${change.repo.split("/")[1]} ` : ""
  const body = (
    <article data-change={change.id} className={cn("flex gap-2", change.marked && "opacity-70")}>
      <div className="min-w-0 flex-1 pt-1">
        <strong className={cn("block font-medium leading-snug", change.marked && "text-muted-foreground")}>{change.title}</strong>
        {steps && (
          <button type="button" data-guide={change.id} aria-expanded={testing} onClick={() => setTesting(!testing)}
            className="mt-1 flex max-w-full items-center gap-1.5 rounded-md text-left text-sm text-sky-700 hover:underline dark:text-sky-300">
            <FlaskConical className="size-4 shrink-0" /><span className="shrink-0 font-medium">How to test</span>
            {steps.where[0] && <span className="min-w-0 truncate text-muted-foreground">· {steps.where[0]}</span>}
            <ChevronDown className={cn("size-4 shrink-0 transition-transform", testing && "rotate-180")} />
          </button>
        )}
        {steps && testing && <GuideCard guide={steps} />}
        {change.screens && change.screens.length > 0 && <Screens shots={change.screens} title={change.title} />}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {nested ? <span className="tabular-nums">{clock(change.at)}</span> : <PhoneTime />}
          {nested && <TypeBadge type={change.type} />}
          {perApp && <AppTag app={app} />}
          {platformsOf(change).map((p) => <PlatformChip key={p} platform={p} />)}
          {change.author && (
            <span className="author inline-flex items-center gap-1" title={change.coauthors ? `${change.author} with ${change.coauthors}` : "Author"}>
              <User className="size-3.5" />{change.author}{change.coauthors && <Bot aria-label={`with ${change.coauthors}`} className="size-3.5" />}
            </span>
          )}
          {change.source === "git" && <a className="inline-flex items-center gap-1 hover:text-foreground" href={change.url} target="_blank" rel="noopener noreferrer" title="Open commit on GitHub"><GitCommitHorizontal className="size-3.5" />{repo}{change.sha?.slice(0, 7)}</a>}
          {text && (
            <button type="button" data-expand={change.id} aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex items-center gap-0.5 rounded hover:text-foreground">
              {open ? "Hide details" : "Details"}<ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </button>
          )}
        </div>
        {text && open && <p id={`details-${change.id}`} className="mt-1.5 whitespace-pre-line rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{text}</p>}
      </div>
      {markable(change) && <button type="button" data-mark={change.id} aria-pressed={change.marked} disabled={mark.isPending}
        aria-label={`${change.marked ? "Unmark" : "Mark"} ${change.title}`} title={change.marked ? "Marked — click to unmark" : steps ? "Mark as tested" : "Mark as checked"} onClick={() => mark.mutate(!change.marked)}
        className={cn("mt-1 shrink-0 self-start rounded-md p-0.5 text-muted-foreground/50 transition-colors hover:text-foreground", change.marked && "text-emerald-600 dark:text-emerald-400")}>
        {change.marked ? <CircleCheck className="size-5" /> : <Circle className="size-5" />}
      </button>}
    </article>
  )
  return nested ? <div className="py-2.5 pl-3">{body}</div> : <Row at={change.at} node={Icon} tint={tint} last={last} label={label}>{body}</Row>
}

function MinorRow({ items, apps, perApp, last }: { items: Change[]; apps: App[]; perApp: boolean; last?: boolean }) {
  const types = [...new Set(items.map((c) => c.type))], several = apps.length > 1
  return (
    <Row at={items[0].at} node={Layers} tint={MUTED} last={last} label="Minor changes">
      <Collapsible className="change-group">
        <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md pt-1 text-left">
          <strong className="whitespace-nowrap text-sm font-medium">{plural(items.length, "minor change")}</strong>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{items.map((c) => c.title).join(" · ")}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <PhoneTime />
          {perApp && (several ? <span className="flex items-center gap-1">{apps.map((a) => <a key={a.id} href={href("apps", { app: a.slug })} title={a.name}><AppIcon app={a} className="size-4 rounded text-[7px]" /></a>)}</span> : apps[0] && <AppTag app={apps[0]} />)}
          <span>{types.map((t) => (TYPES[t] ?? TYPES.feature)[0]).join(", ")}</span>
        </div>
        <CollapsibleContent className="mt-2 divide-y border-l-2 border-border">{items.map((c) => <ChangeRow key={c.id} change={c} app={apps.find((a) => a.id === c.appId)} perApp={perApp && several} nested />)}</CollapsibleContent>
      </Collapsible>
    </Row>
  )
}

function releaseWhat(e: MergedRelease) {
  return <>{e.version || "Build"}{e.builds.length > 0 && <span className="font-normal text-muted-foreground"> ({e.builds.join(", ")})</span>}</>
}
function ReleaseLink({ e }: { e: MergedRelease }) {
  if (!e.url) return null
  const where = e.store === "play" ? "Google Play" : e.store === "direct" ? "the release notes" : "App Store Connect"
  return <a href={e.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${where}`} title={`Open ${where}`} className="inline-flex items-center text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a>
}
/** Play releases found on the first import are dated by their version-bump commit. */
function approxTime(e: MergedRelease) {
  return e.dated === 2 ? <Hint tip="Dated by the version-bump commit: Google Play doesn’t publish release dates.">≈ day</Hint> : e.dated === 0 ? "—" : undefined
}

function Notes({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const lines = text.split("\n").map((l) => l.replace(/^[•*-]\s*/, "")).filter(Boolean)
  if (!lines.length) return null
  const shown = open ? lines : lines.slice(0, 3)
  return (
    <div className="release-notes mt-2 text-sm text-muted-foreground">
      <ul className="list-disc space-y-1 pl-5">{shown.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {lines.length > 3 && <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-foreground hover:underline">{open ? "Show less" : `Show all ${lines.length} notes`}</button>}
    </div>
  )
}

/** People and failures (PostHog) and crash-free users (Sentry) under a released version. A Mac release on both the App Store and an appcast shows them once, on the App Store card. */
function HealthBlock({ e, app, data, analytics }: { e: MergedRelease; app?: App; data: AppsData; analytics?: Analytics }) {
  if (!analytics || !app) return null
  if (e.store === "direct" && data.releases.some((r) => r.appId === e.appId && r.store === "app_store" && r.platform === "mac" && plainVersion(r.version) === plainVersion(e.version))) return null
  const h = releaseHealth(analytics, e.appId, e.platforms, e.version)
  return h ? <HealthDetails h={h} app={app} /> : null
}

/** A version's people and failures (PostHog) and crash-free users (Sentry), as on release cards. */
export function HealthDetails({ h, app }: { h: ReleaseHealth; app: App }) {
  const where = h.platforms.map((p) => PLATFORMS[p] ?? p).join(" and ")
  return (
    <div className="release-health mt-2.5 grid gap-1.5 border-t border-emerald-500/20 pt-2.5 text-sm">
      {h.posthog && <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Users className="size-3.5" /><b className="font-semibold text-foreground tabular-nums">{number(h.users)}</b> {h.users === 1 ? "user" : "users"} on {h.version}</span>
        {h.share !== null && (
          <Hint tip={`${number(h.weekUsers)} people used ${h.version} on ${where} in the last 7 days, out of everyone who used the ${where} app (PostHog).`}>
            <span className="inline-flex items-center gap-1.5 tabular-nums">{percent(h.share)} of {where} users this week
              <span aria-hidden className="h-1.5 w-14 overflow-hidden rounded-full bg-emerald-500/15"><span className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${Math.round(h.share * 100)}%` }} /></span>
            </span>
          </Hint>
        )}
        {!!app.posthogProject && <a href={healthLink(app.posthogProject, h)} target="_blank" rel="noopener noreferrer" title="Compare versions in PostHog" className="inline-flex items-center gap-1 hover:text-foreground">PostHog<ExternalLink className="size-3" /></a>}
      </div>}
      {h.crash && <CrashRow crash={h.crash} version={h.version} />}
      {h.lines.length > 0 && <ul className="grid gap-1" aria-label={`Failures on ${h.version}`}>{h.lines.map((l) => <HealthRow key={l.event} line={l} health={h} />)}</ul>}
      {h.conversion && (
        <div className="conversion-line flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Hint tip={`Of the ${number(h.conversion.now.of)} people who saw the paywall on ${h.version}, the share who started a trial or bought (PostHog).`}><span className="font-medium">Paywall to purchase</span></Hint>
          <span className="tabular-nums">{percent(h.conversion.now.rate)} <span className="text-xs text-muted-foreground">· {number(h.conversion.now.failed)} of {number(h.conversion.now.of)} who saw it</span></span>
          {h.conversion.before && h.previous && <span className="text-xs tabular-nums text-muted-foreground">{h.previous}: {percent(h.conversion.before.rate)}</span>}
          {h.conversion.tone === "better" && <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><ArrowUp className="size-3.5" />better</span>}
          {h.conversion.tone === "worse" && <span className="inline-flex items-center gap-0.5 text-xs font-medium text-destructive"><ArrowDown className="size-3.5" />worse</span>}
        </div>
      )}
      {h.early && <p className="text-xs text-muted-foreground">Failure rates show once {MIN_PEOPLE} people use this version.</p>}
    </div>
  )
}

function HealthRow({ line: l, health: h }: { line: HealthLine; health: ReleaseHealth }) {
  const tip = l.attempts
    ? `Of the ${number(l.now.of)} people who sent ${l.event.replace(/(_failed|_timed_out)$/, "_started")} on ${h.version}, ${number(l.now.failed)} also sent ${l.event} (${plural(l.events, "failure")} in ${plural(l.tries ?? 0, "attempt")}).`
    : `${number(l.now.failed)} of the ${number(l.now.of)} people on ${h.version} sent ${l.event} (${plural(l.events, "time")}).`
  return (
    <li className="health-line flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <Hint tip={tip}><span className="font-medium">{l.label}</span></Hint>
      <span className="tabular-nums">{percent(l.now.rate)} <span className="text-xs text-muted-foreground">· {number(l.now.failed)} of {number(l.now.of)} {l.attempts ? "who tried" : "users"}</span></span>
      {l.before && h.previous && <span className="text-xs tabular-nums text-muted-foreground">{h.previous}: {percent(l.before.rate)}</span>}
      <ToneTag tone={l.tone} />
    </li>
  )
}

function ToneTag({ tone }: { tone: HealthLine["tone"] }) {
  if (tone === "better") return <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"><ArrowDown className="size-3.5" />better</span>
  if (tone === "worse") return <span className="inline-flex items-center gap-0.5 text-xs font-medium text-destructive"><ArrowUp className="size-3.5" />worse</span>
  return null
}

/** Sentry's crash-free users on the version, the version before it, and the issues it introduced. */
function CrashRow({ crash: c, version }: { crash: CrashLine; version: string }) {
  if (c.rate === null && !c.newIssues) return null
  const issues = plural(c.newIssues, "new issue")
  return (
    <div className="crash-line flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {c.rate !== null && <>
        <Hint tip={`Of the ${number(c.users)} people Sentry saw on ${version}, the share who never had a crash (sessions ending in a crash or a fatal hang).`}><span className="font-medium">Crash-free users</span></Hint>
        <span className="tabular-nums">{percentFine(c.rate)} <span className="text-xs text-muted-foreground">· {number(c.users)} users</span></span>
        {c.before && <span className="text-xs tabular-nums text-muted-foreground">{c.before.version}: {percentFine(c.before.rate)}</span>}
        <ToneTag tone={c.tone} />
      </>}
      {c.newIssues > 0 && (c.url
        ? <a href={c.url} target="_blank" rel="noopener noreferrer" title={`Issues first seen in ${version}, in Sentry`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">{issues}<ExternalLink className="size-3" /></a>
        : <span className="text-xs text-muted-foreground">{issues}</span>)}
    </div>
  )
}

function MilestoneRow({ e, app, perApp, last, data, analytics }: { e: MergedRelease; app?: App; perApp: boolean; last?: boolean; data: AppsData; analytics?: Analytics }) {
  return (
    <Row at={e.at} approx={approxTime(e)} node={Rocket} tint="bg-emerald-600 text-white ring-emerald-600" last={last} label="Release">
      <div className="release-hero rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 to-transparent px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold">
          {perApp && app && <><AppIcon app={app} className="size-5 rounded-md text-[8px]" /><span>{app.name}</span></>}
          <span>{releaseWhat(e)} released</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
          <PhoneTime />
          {e.platforms.map((p) => <PlatformChip key={p} platform={p} />)}
          <span className="inline-flex items-center gap-1"><StoreIcon store={e.store} />{STORES[e.store] ?? e.store}</span>
          <ReleaseLink e={e} />
        </div>
        <HealthBlock e={e} app={app} data={data} analytics={analytics} />
        {e.notes && <Notes text={e.notes} />}
      </div>
    </Row>
  )
}

/** A day when a failure hit far more people than usual, with where it happened and whether a newer version still has it. */
function SignalRow({ s, app, perApp, last }: { s: Signal; app?: App; perApp: boolean; last?: boolean }) {
  const usual = s.usualRate !== null && s.rate !== null ? ` (usually ${percent(s.usualRate)})` : ""
  return (
    <Row at={null} node={TriangleAlert} tint={BAD} last={last} label="Unusual day" approx={<Hint tip="Counted over the whole day (UTC) from PostHog.">all day</Hint>}>
      <article data-signal={`${s.appId}-${s.event}-${s.day}`} className="signal-row pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong className="font-medium">{s.label} {s.continued ? "still high" : "spiked"}</strong>
          <Hint tip={`${plural(s.people, "person")} sent ${s.event} (${plural(s.events, "time")}); on the 14 days before, a typical day had ${number(s.usual)}.`}>
            <span className="text-sm tabular-nums text-muted-foreground">{plural(s.people, "user")} · usually {number(s.usual)}</span>
          </Hint>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <PhoneTime />
          {perApp && <AppTag app={app} />}
          {s.top.map((t) => <span key={`${t.platform}${t.version}`} className="inline-flex items-center gap-1 tabular-nums"><PlatformChip platform={t.platform} />{t.version || "no version"} · {number(t.people)}</span>)}
          {s.rate !== null && <span className="tabular-nums">{percent(s.rate)} of active users{usual}</span>}
          {app?.posthogProject ? <a href={signalLink(app.posthogProject, s)} target="_blank" rel="noopener noreferrer" title="Open these failures in PostHog" className="inline-flex items-center gap-1 hover:text-foreground">PostHog<ExternalLink className="size-3" /></a> : null}
        </div>
        {s.version && s.newer && (
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            Over 90 days it hit {percent(s.version.rate)} of {s.version.attempts ? "people who tried" : "users"} on {s.version.version} and {percent(s.newer.rate)} on the newer {s.newer.version}.
          </p>
        )}
      </article>
    </Row>
  )
}

/** One version's store states that day, oldest first, as steps. */
function ProgressRow({ steps, app, perApp, last }: { steps: MergedRelease[]; app?: App; perApp: boolean; last?: boolean }) {
  const e = steps[steps.length - 1], Icon = STORE_ICONS[e.store] ?? Tag, tone = statusTone(e.status, e)
  const platforms = [...new Set(steps.flatMap((s) => s.platforms))], tracks = [...new Set(steps.flatMap((s) => s.tracks))]
  const tint = tone === "bad" ? BAD : tone === "pending" ? WARN : tone === "ready" || tone === "live" ? INFO : MUTED
  return (
    <Row at={e.at} approx={approxTime(e)} node={Icon} tint={tint} last={last} label={STORES[e.store] ?? e.store}>
      <article className="release-row pt-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="inline-flex items-center gap-1.5 font-medium"><StoreIcon store={e.store} className="size-4" />{STORES[e.store] ?? e.store} {releaseWhat(e)}</strong>
          {e.store === "play" && tracks.length > 0 && <span className="text-sm text-muted-foreground">{tracks.map((t) => TRACKS[t] ?? t).join(" · ")}</span>}
          <ReleaseLink e={e} />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <ol className="flex flex-wrap items-center gap-1.5" aria-label="Status changes">
          {steps.map((s, i) => (
            <li key={`${s.id}-${i}`} className="flex items-center gap-1.5">
              {i > 0 && <ArrowRight aria-hidden className="size-3.5 text-muted-foreground" />}
              <StatusPill tone={statusTone(s.status, s)}>{statusLabel(s.status)}</StatusPill>
              {steps.length > 1 && s.dated === 1 && <span className="text-[11px] tabular-nums text-muted-foreground">{clock(s.at)}</span>}
            </li>
          ))}
        </ol>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><PhoneTime />{perApp && <AppTag app={app} />}{platforms.map((p) => <PlatformChip key={p} platform={p} />)}</span>
        </div>
      </article>
    </Row>
  )
}

export function Price({ c }: { c: CustomerEvent }) {
  if (!c.usd && !c.amount) return c.kind === "trial" ? <span className="text-muted-foreground">free</span> : null
  const local = c.currency && c.currency !== "USD" && c.amount ? money(c.amount, c.currency) : null
  const usd = money(c.usd || c.amount, "USD")
  return local ? <Hint tip={`≈ ${usd}, including store fees and taxes`}><b className="font-semibold tabular-nums">{local}</b></Hint> : <b className="font-semibold tabular-nums">{usd}</b>
}

/** "12 sessions · 2 h 58 min · last used 2h ago": how much and how recently the customer used the app. */
function UsageBrief({ usage: u }: { usage: CustomerUsage }) {
  return (
    <span className="customer-usage inline-flex items-center gap-1 tabular-nums"><Clock className="size-3 shrink-0" />
      {u.days ? (
        <Hint tip={`App use in the last 180 days, active on ${plural(u.days, "day")}.`}>{plural(u.sessions, "session")}{u.timed > 0 && ` · ${duration(u.totalMs)}`} · <span className="whitespace-nowrap">last used {relative(u.lastSeen)}</span></Hint>
      ) : <Hint tip="PostHog has no activity for this customer in the last 180 days.">No usage data</Hint>}
    </span>
  )
}

/** What brought a customer from an ad: the keyword they searched for, else the campaign. The full trail is in the open row. */
function AdBrief({ source: s }: { source: CustomerSource }) {
  const text = s.keyword ? `“${s.keyword}”` : s.campaign
  if (!text) return null
  return <span className="customer-ad inline-flex min-w-0 items-center gap-1 font-medium text-violet-700 dark:text-violet-300">{s.keyword ? <Search aria-hidden className="size-3 shrink-0" /> : <Megaphone aria-hidden className="size-3 shrink-0" />}<Hint tip={adTrail(s)}><span className="break-words">{text}</span></Hint></span>
}
const adTrail = (s: CustomerSource) => [s.source, s.campaign && `campaign ${s.campaign}`, s.adGroup && `ad group ${s.adGroup}`, s.keyword && `keyword “${s.keyword}”`].filter(Boolean).join(" · ")

/** The customer's whole known history, oldest first, under one of their events. */
function CustomerHistory({ steps, data, app, usage: u, source }: { steps: CustomerEvent[]; data: AppsData; app?: App; usage?: CustomerUsage; source?: CustomerSource }) {
  const c = steps[0]
  const history = (data.customers ?? []).filter((x) => x.customer === c.customer && x.appId === c.appId).sort((a, b) => a.at - b.at)
  const spent = history.reduce((n, x) => n + (x.kind === "refund" ? 0 : x.usd), 0)
  return (
    <div className="customer-history mt-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
      <ol className="space-y-1">
        {history.map((x) => {
          const [label, Icon] = CUSTOMER[x.kind] ?? CUSTOMER.purchase
          return (
            <li key={x.id} className={cn("flex flex-wrap items-center gap-x-2", steps.includes(x) && "font-medium")}>
              <Icon className="size-3.5 text-muted-foreground" /><span className="w-28 shrink-0 text-xs tabular-nums text-muted-foreground">{time(x.at)}</span>
              <span>{label}</span><span className="text-muted-foreground">{productName(x.product, app?.name)}</span><Price c={x} />
            </li>
          )
        })}
      </ol>
      {data.sources && (
        <p className="customer-source mt-2 border-t pt-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Came from:</span> {source ? adTrail(source) : "unknown. Neither RevenueCat nor the app recorded a source."}
        </p>
      )}
      {!!u?.days && (
        <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">App use in the last 180 days:</span> {plural(u.sessions, "session")}
          {u.timed > 0 && ` · ${duration(u.totalMs)} in total · ${duration(u.totalMs / u.timed)} per session`} · active on {plural(u.days, "day")} · last used {relative(u.lastSeen)}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
        <span>{spent > 0 ? `${money(spent, "USD")} paid in the last 180 days` : "Nothing paid in the last 180 days"}</span>
        <a href={customerUrl(c)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">Open in RevenueCat <ExternalLink className="size-3.5" /></a>
      </div>
    </div>
  )
}

/** One customer event, or a trial start and its cancellation or end (`steps`, oldest first) in one row. */
function CustomerRow({ steps, data, app, perApp }: { steps: CustomerEvent[]; data: AppsData; app?: App; perApp: boolean }) {
  const [open, setOpen] = useState(false), { fullAccess } = useSession()
  const c = steps[steps.length - 1], merged = steps.length > 1
  const source = data.sources?.find((s) => s.appId === c.appId && s.customer === c.customer)
  const historyId = useId(), usage = data.usage?.find((u) => u.appId === c.appId && u.customer === c.customer)
  // The owner and admins open the customer's portrait in the app's Customers tab; app-log members, who can't see portraits, go to RevenueCat.
  const portrait = fullAccess && app ? customerHref(app.slug, c.customer) : null
  const kind = (x: CustomerEvent) => CUSTOMER[x.kind] ?? CUSTOMER.purchase
  const product = productName(c.product, app?.name)
  const period = c.period && !product.toLowerCase().includes(c.period.replace(/^\d+ /, "").replace(/s$/, "")) ? c.period : ""
  const paid = PAYMENT_KINDS.has(c.kind), refund = c.kind === "refund", problem = refund || c.kind === "billing"
  const hasAmount = !!(c.usd || c.amount), local = !!(c.currency && c.currency !== "USD" && c.amount)
  const eventTime = (x: CustomerEvent) => { const [, , , dated] = kind(x); return dated ? clock(x.at) : <Hint tip="RevenueCat doesn’t record when this happened; the time is when the import noticed it (checked every 30 minutes).">≈ {clock(x.at)}</Hint> }
  const pill = (x: CustomerEvent, i: number) => {
    const [label, Icon, tint] = kind(x)
    return <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset", tint)}><Icon className="size-3 shrink-0" />{x.kind === "purchase" ? "One-time purchase" : (i > 0 && NEXT_STEP[x.kind]) || label}</span>
  }
  return (
    <li className={cn("purchase-entry border-l-2 px-3 py-2 sm:px-4", problem ? "border-l-destructive bg-destructive/[0.035]" : c.kind === "renewal" ? "border-l-violet-500 bg-violet-500/[0.025]" : paid ? "border-l-emerald-500 bg-emerald-500/[0.025]" : c.kind === "trial" ? "border-l-sky-500" : "border-l-transparent")}>
      <article data-customer-event={c.id} data-event-kind={c.kind} data-steps={merged ? steps.map((x) => x.kind).join(" ") : undefined} className="customer-row grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 sm:gap-x-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {steps.map((x, i) => <span key={x.id} className="inline-flex items-center gap-1">{i > 0 && <ArrowRight aria-hidden className="size-3 text-muted-foreground" />}{pill(x, i)}</span>)}
            {source?.ads && <AdsBadge source={source.source} />}
            {perApp && <AppTag app={app} />}
            {product && <strong className="min-w-0 break-words text-sm font-medium">{product}{period && <span className="font-normal text-muted-foreground"> · per {period}</span>}</strong>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span className="shrink-0 tabular-nums">{steps.map((x, i) => <span key={x.id}>{i > 0 && " → "}{eventTime(x)}</span>)}</span>
            {portrait ? (
              <a href={portrait} className="customer-link inline-flex min-w-0 items-center gap-1 font-mono hover:text-foreground hover:underline" title="See everything about this customer"><User className="size-3 shrink-0" /><span className="truncate">{customerName(c.customer)}</span></a>
            ) : (
              <a href={customerUrl(c)} target="_blank" rel="noopener noreferrer" className="customer-link inline-flex min-w-0 items-center gap-1 font-mono hover:text-foreground hover:underline" title="Open this customer in RevenueCat">
                <User className="size-3 shrink-0" /><span className="truncate">{customerName(c.customer)}</span><ExternalLink className="size-3 shrink-0" />
              </a>
            )}
            {c.country && <span title={countryName(c.country)}>{flag(c.country)} <span className="hidden sm:inline">{countryName(c.country)}</span><span className="sm:hidden">{c.country}</span></span>}
            {c.ownership === "family_shared" && !c.kind.startsWith("family_") && <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-300"><Users className="size-3 shrink-0" />Family Sharing</span>}
            {c.store && <span className="inline-flex items-center gap-1" title={RC_STORES[c.store] ?? c.store}><StoreIcon store={c.store} /><span className="hidden sm:inline">{RC_STORES[c.store] ?? c.store}</span></span>}
            {source?.ads && <AdBrief source={source} />}
            {usage && <UsageBrief usage={usage} />}
          </div>
        </div>
        <div className={cn("purchase-amount max-w-32 text-right sm:max-w-44", problem ? "text-destructive" : paid && hasAmount ? "text-emerald-700 dark:text-emerald-300" : c.kind === "trial" ? "text-sky-700 dark:text-sky-300" : "text-muted-foreground")}>
          <div className="text-sm font-semibold tabular-nums sm:text-base">{hasAmount ? <>{refund && "−"}<Price c={c} /></> : c.ownership === "family_shared" ? "Shared access" : steps[0].kind === "trial" ? "Free" : <span aria-label="No payment">—</span>}</div>
          {local && <div className="text-[11px] tabular-nums text-muted-foreground">{c.currency}{!!c.usd && <> · ≈ {refund && "−"}{money(c.usd, "USD")} USD</>}</div>}
        </div>
        <div className="flex flex-col items-center gap-1 sm:flex-row">
          {/* Without a portrait, the customer link itself goes to RevenueCat. */}
          {portrait && <Button asChild variant="outline" size="icon" className="revenuecat-link"><a href={customerUrl(c)} target="_blank" rel="noopener noreferrer" aria-label="Open this customer in RevenueCat" title="Open this customer in RevenueCat"><RevenueCatLogo className="size-4.5" /></a></Button>}
          <button type="button" aria-expanded={open} aria-controls={open ? historyId : undefined} aria-label={`${open ? "Hide" : "Show"} customer history`} title={`${open ? "Hide" : "Show"} customer history`} onClick={() => setOpen(!open)} className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", open && "bg-muted text-foreground")}>
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
        </div>
        {open && <div id={historyId} className="col-span-full min-w-0"><CustomerHistory steps={steps} data={data} app={app} usage={usage} source={source} /></div>}
      </article>
    </li>
  )
}

/** A day's billing events stay together, ordered newest first, above development activity. */
function PurchasePanel({ events, data, perApp, day }: { events: CustomerEvent[]; data: AppsData; perApp: boolean; day: string }) {
  const payments = events.filter((c) => PAYMENT_KINDS.has(c.kind)).length, trials = events.filter((c) => c.kind === "trial").length, refunds = events.filter((c) => c.kind === "refund").length
  const ads = new Set((data.sources ?? []).filter((s) => s.ads).map((s) => `${s.appId} ${s.customer}`))
  const fromAds = new Set(events.map((c) => `${c.appId} ${c.customer}`).filter((k) => ads.has(k))).size
  return (
    <section className="purchase-panel mb-5 overflow-hidden rounded-lg border border-emerald-500/25 bg-card" aria-labelledby={`purchases-${day}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/15 bg-emerald-500/5 px-3 py-2 sm:px-4">
        <h4 id={`purchases-${day}`} className="flex items-center gap-2 text-sm font-semibold"><CircleDollarSign className="size-4 text-emerald-600 dark:text-emerald-400" />Purchases &amp; subscriptions</h4>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {payments > 0 && <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300"><ShoppingBag className="size-3.5" />{plural(payments, "payment")}</span>}
          {trials > 0 && <span className="inline-flex items-center gap-1"><Hourglass className="size-3.5" />{plural(trials, "trial")}</span>}
          {refunds > 0 && <span className="inline-flex items-center gap-1 font-medium text-destructive"><Undo2 className="size-3.5" />{plural(refunds, "refund")}</span>}
          {fromAds > 0 && <span className="purchase-ads inline-flex items-center gap-1 font-medium text-violet-700 dark:text-violet-300"><Megaphone className="size-3.5" />{plural(fromAds, "customer")} from ads</span>}
          <span>{plural(events.length, "event")} · newest first</span>
        </div>
      </header>
      <ol className="divide-y">{trialRows(events).map((steps) => <CustomerRow key={steps[0].id} steps={steps} data={data} app={data.apps.find((a) => a.id === steps[0].appId)} perApp={perApp} />)}</ol>
    </section>
  )
}

/** An error or crash Sentry first saw at this time, with everyone it has hit since and whether it is fixed. */
function IssueRow({ issue: i, app, perApp, last }: { issue: Issue; app?: App; perApp: boolean; last?: boolean }) {
  const crash = !!i.unhandled || i.level === "fatal", resolved = i.status === "resolved", label = crash ? "New crash" : "New error"
  return (
    <Row at={i.firstSeen} node={crash ? OctagonAlert : CircleAlert} tint={resolved ? MUTED : crash ? BAD : WARN} last={last} label={label}>
      <article data-issue={i.id} className="issue-row pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong className="font-medium">{label}</strong>
          <span className="min-w-0 break-words text-sm" title={i.culprit || undefined}>{i.title}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <PhoneTime />
          {perApp && <AppTag app={app} />}
          <PlatformChip platform={i.platform} />
          {i.version && <span className="tabular-nums">first in {i.version}</span>}
          <Hint tip={`Sentry has seen it ${plural(i.events, "time")} for ${plural(i.users, "person")}, most recently ${time(i.lastSeen)}.`}>
            <span className="tabular-nums">{plural(i.users, "user")} · {plural(i.events, "event")} so far</span>
          </Hint>
          {resolved ? <span className="font-medium text-emerald-700 dark:text-emerald-300">Resolved</span> : i.substatus === "escalating" ? <span className="font-medium text-destructive">Escalating</span> : null}
          {i.url && <a href={i.url} target="_blank" rel="noopener noreferrer" title="Open this issue in Sentry" className="inline-flex items-center gap-1 font-mono hover:text-foreground">{i.shortId || "Sentry"}<ExternalLink className="size-3" /></a>}
        </div>
      </article>
    </Row>
  )
}

function EntryRow({ entry, data, perApp, last, analytics }: { entry: Entry; data: AppsData; perApp: boolean; last: boolean; analytics?: Analytics }) {
  const appOf = (id: number) => data.apps.find((a) => a.id === id)
  switch (entry.kind) {
    case "change": return <ChangeRow change={entry.item} app={appOf(entry.item.appId)} perApp={perApp} last={last} />
    case "minor": return <MinorRow items={entry.items} apps={entry.appIds.map(appOf).filter((a): a is App => !!a)} perApp={perApp} last={last} />
    case "milestone": return <MilestoneRow e={entry.item} app={appOf(entry.item.appId)} perApp={perApp} last={last} data={data} analytics={analytics} />
    case "progress": return <ProgressRow steps={entry.steps} app={appOf(entry.appId)} perApp={perApp} last={last} />
    case "customer": return <CustomerRow steps={[entry.item]} data={data} app={appOf(entry.item.appId)} perApp={perApp} />
    case "signal": return <SignalRow s={entry.item} app={appOf(entry.item.appId)} perApp={perApp} last={last} />
    case "issue": return <IssueRow issue={entry.item} app={appOf(entry.item.appId)} perApp={perApp} last={last} />
  }
}

const entryKey = (e: Entry) => e.kind === "change" ? `c${e.item.id}` : e.kind === "minor" ? `m${e.items[0].id}` : e.kind === "milestone" ? `r${e.item.id}` : e.kind === "progress" ? `p${e.steps[0].id}` : e.kind === "signal" ? `s${e.item.appId}-${e.item.event}-${e.item.day}` : e.kind === "issue" ? `i${e.item.appId}-${e.item.id}` : `u${e.item.id}`

/* ---------- Day header ---------- */

const REVENUE_SOURCE = {
  events: "Paid in the purchases listed below",
  chart: "RevenueCat’s daily chart for the UTC day, a few hours behind",
  mixed: "The purchases listed below, plus RevenueCat’s daily chart (UTC day) for apps marked chart",
}

function DaySummary({ day, items, purchases, perApp, data, start, listed }: { day: string; items: LogItem[]; purchases: Purchase[]; perApp: boolean; data: AppsData; start: string; listed: Set<string> }) {
  const s = daySummary(day, items, purchases, start, listed)
  const part = (show: unknown, Icon: LucideIcon, text: string, className?: string) => show ? <span className={cn("inline-flex items-center gap-1", className)}><Icon className="size-3.5" />{text}</span> : null
  const revenueTip = (
    <div className="grid gap-1">
      {[...s.byApp].map(([appId, a]) => <div key={appId} className="flex justify-between gap-4">{perApp && <span>{data.apps.find((x) => x.id === appId)?.name}</span>}<span className="tabular-nums">{money(a.revenue, "USD")} · {plural(a.payments, a.source === "chart" ? "transaction" : "payment")}{a.refunds ? ` · ${plural(a.refunds, "refund")}` : ""}{a.source === "chart" ? " · chart" : ""}</span></div>)}
      <div className="opacity-75">{REVENUE_SOURCE[s.source]}, including store fees and taxes{s.incomplete ? ", still counting" : ""}.</div>
    </div>
  )
  return (
    <div className="day-summary flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-normal text-muted-foreground">
      {part(s.releases, Rocket, plural(s.releases, "release"), "font-medium text-emerald-700 dark:text-emerald-300")}
      {part(s.changes, GitCommitHorizontal, plural(s.changes, "change"))}
      {s.revenue !== null && <Hint tip={revenueTip}><span className="inline-flex items-center gap-1 font-medium text-foreground"><BadgeDollarSign className="size-3.5" />{money(s.revenue, "USD")}{s.incomplete ? " so far" : ""}</span></Hint>}
      {part(s.subscribers, UserPlus, plural(s.subscribers, "new subscriber"))}
      {part(s.purchases, ShoppingBag, plural(s.purchases, "one-time purchase"))}
      {part(s.trials, Hourglass, plural(s.trials, "trial"))}
      {part(s.cancellations, UserX, plural(s.cancellations, "cancellation"))}
      {part(s.refunds, Undo2, plural(s.refunds, "refund"))}
    </div>
  )
}

/* ---------- Toolbar and log ---------- */

export function LogToolbar({ platforms, platform, view, onPlatform, onView }: { platforms: string[]; platform: string; view: LogView; onPlatform: (p: string) => void; onView: (v: LogView) => void }) {
  const names: Record<string, string> = { all: "All platforms", ios: "iOS", mac: "Mac", android: "Android", windows: "Windows", linux: "Linux", web: "Web" }
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && onView(v as LogView)} aria-label="Show" className="max-w-full flex-wrap max-sm:[&_svg]:hidden">
        <ToggleGroupItem value="all"><Layers />All</ToggleGroupItem>
        <ToggleGroupItem value="changes"><GitCommitHorizontal />Changes</ToggleGroupItem>
        <ToggleGroupItem value="releases"><Rocket />Releases</ToggleGroupItem>
        <ToggleGroupItem value="purchases"><CircleDollarSign />Purchases</ToggleGroupItem>
      </ToggleGroup>
      {platforms.length > 1 && (
        <>
          {/* Phones get a menu; wider screens one button per platform. */}
          <Select value={platform} onValueChange={onPlatform}>
            <SelectTrigger size="sm" aria-label="Platform menu" className="sm:hidden"><SelectValue /></SelectTrigger>
            <SelectContent>{["all", ...platforms].map((p) => <SelectItem key={p} value={p}><PlatformIcon platform={p} />{names[p] ?? p}</SelectItem>)}</SelectContent>
          </Select>
          <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && onPlatform(v)} aria-label="Platform" className="platform-toggle hidden sm:flex">
            {["all", ...platforms].map((p) => <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{names[p] ?? p}</ToggleGroupItem>)}
          </ToggleGroup>
        </>
      )}
    </div>
  )
}

const PAGE = 21

/** Each day leads with its purchase ledger, followed by the development and release timeline. */
export function DailyLog({ items, data, perApp, view, platform, appIds, analytics }: { items: LogItem[]; data: AppsData; perApp: boolean; view: LogView; platform: string; appIds: Set<number>; analytics?: Analytics }) {
  const [shown, setShown] = useState(PAGE)
  const purchases = platform === "all" && (view === "all" || view === "purchases") ? purchasesByDay(data, appIds) : new Map<string, Purchase[]>()
  const days = byDay(items), start = feedStart(data.customers ?? []), listed = useMemo(() => listedDays(data.customers ?? []), [data.customers])
  for (const [day, rows] of purchases) if (!days.some((d) => d.day === day) && (day <= start || rows.some((p) => hasFigures(unlisted(p, listed))))) days.push({ day, items: [] })
  days.sort((a, b) => b.day.localeCompare(a.day))
  if (!days.length) {
    const [title, description] = {
      all: ["Nothing yet", "Link a repository or store IDs in the app's settings."],
      changes: ["No changes yet", "Link a GitHub repository in the app's settings."],
      releases: ["No releases yet", ""],
      purchases: ["No purchases yet", platform === "all" ? "" : "Purchases outside the app stores show under All platforms."],
    }[view]
    return <Empty className="border"><EmptyHeader><EmptyTitle>{title}</EmptyTitle>{description && <EmptyDescription>{description}</EmptyDescription>}</EmptyHeader></Empty>
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {days.slice(0, shown).map(({ day, items: list }) => {
        const events = list.filter((x): x is Extract<LogItem, { kind: "customer" }> => x.kind === "customer").map((x) => x.item).sort((a, b) => b.at - a.at || b.id - a.id)
        const rows = entries(list.filter((x) => x.kind !== "customer"))
        return (
          <section key={day} aria-labelledby={`day-${day}`} className="min-w-0">
            <header className="day-head sticky top-14 z-10 -mx-1 mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b bg-background/95 px-1 py-2 backdrop-blur">
              <h3 id={`day-${day}`} className="text-sm font-semibold">{dayLabel(day)}</h3>
              <DaySummary day={day} items={list} purchases={purchases.get(day) ?? []} perApp={perApp} data={data} start={start} listed={listed} />
            </header>
            {events.length > 0 && <PurchasePanel events={events} data={data} perApp={perApp} day={day} />}
            {rows.length > 0 ? <ol className="timeline mb-4">{rows.map((e, i) => <EntryRow key={entryKey(e)} entry={e} data={data} perApp={perApp} last={i === rows.length - 1} analytics={analytics} />)}</ol>
              : !events.length ? <p className="mb-4 pl-1 text-sm text-muted-foreground">Only daily totals were recorded.</p> : null}
          </section>
        )
      })}
      {days.length > shown && <Button variant="outline" className="justify-self-center" onClick={() => setShown(shown + 30)}>Show older days ({days.length - shown} more)</Button>}
    </div>
  )
}
