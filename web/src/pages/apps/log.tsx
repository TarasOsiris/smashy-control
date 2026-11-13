import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Apple, BadgeDollarSign, BookOpen, Bot, Bug, ChevronDown, Circle, CircleCheck, CircleX, Code, ExternalLink, Gauge, GitCommitHorizontal, Hourglass,
  Languages, Megaphone, Palette, Plane, Play, Receipt, Rocket, Search, Sparkles, Tag, TestTubeDiagonal, Undo2, User, UserMinus, UserPlus, Wrench, type LucideIcon,
} from "lucide-react"
import { api } from "@/lib/api"
import { arrange, byDay, platformsOf, STORES, statusLabel, statusTone, TRACKS, type AppsData, type Change, type LogItem, type LogView, type MergedRelease, type Purchase } from "@/lib/applog"
import { clock, dayLabel, money, plural } from "@/lib/format"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppIcon } from "@/components/app-icon"
import { PlatformChip, StatusPill, TypeChip } from "@/components/chips"
import { useToast } from "@/components/toaster"

const TYPES: Record<string, [string, LucideIcon, string]> = {
  feature: ["Feature", Sparkles, "bg-indigo-500/10 text-indigo-700 ring-indigo-500/20 dark:text-indigo-300"],
  fix: ["Fix", Bug, "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-300"],
  perf: ["Performance", Gauge, "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"],
  ui: ["Design", Palette, "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300"],
  l10n: ["Localization", Languages, "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300"],
  aso: ["ASO", Search, "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300"],
  monetization: ["Monetization", BadgeDollarSign, "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300"],
  release: ["Version", Tag, "bg-muted text-muted-foreground ring-border"],
  refactor: ["Refactor", Code, "bg-muted text-muted-foreground ring-border"],
  tests: ["Tests", TestTubeDiagonal, "bg-muted text-muted-foreground ring-border"],
  docs: ["Docs", BookOpen, "bg-muted text-muted-foreground ring-border"],
  tooling: ["Tooling", Wrench, "bg-muted text-muted-foreground ring-border"],
  marketing: ["Marketing", Megaphone, "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300"],
  revert: ["Revert", Undo2, "bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-300"],
}
const STORE_ICONS: Record<string, LucideIcon> = { app_store: Apple, testflight: Plane, play: Play }

function TypeBadge({ type }: { type: string }) {
  const [label, Icon, tint] = TYPES[type] ?? TYPES.feature
  return <TypeChip icon={<Icon />} label={label} className={tint} />
}

function useMark(id: number) {
  const client = useQueryClient(), toast = useToast()
  return useMutation({
    mutationFn: (marked: boolean) => api(`/api/changes/${id}`, { method: "POST", body: { marked } }),
    onMutate: (marked) => client.setQueryData<AppsData>(["apps"], (d) => d && { ...d, changes: d.changes.map((c) => (c.id === id ? { ...c, marked } : c)) }),
    onError: (e) => { toast(e.message, true); void client.invalidateQueries({ queryKey: ["apps"] }) },
  })
}

function ChangeRow({ change, app }: { change: Change; app?: { repos: string[] } }) {
  const mark = useMark(change.id)
  const [open, setOpen] = useState(false)
  const repo = app && app.repos.length > 1 ? `${change.repo.split("/")[1]} ` : ""
  return (
    <article data-change={change.id} className={cn("flex gap-3 px-4 py-3", change.marked && "bg-muted/30")}>
      <button type="button" data-mark={change.id} aria-pressed={change.marked} disabled={mark.isPending}
        aria-label={`${change.marked ? "Unmark" : "Mark"} ${change.title}`} title={change.marked ? "Marked" : "Mark"} onClick={() => mark.mutate(!change.marked)}
        className={cn("mt-0.5 shrink-0 rounded-md text-muted-foreground/60 transition-colors hover:text-foreground", change.marked && "text-emerald-600 dark:text-emerald-400")}>
        {change.marked ? <CircleCheck className="size-5" /> : <Circle className="size-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge type={change.type} />
          <strong className={cn("font-medium", change.marked && "text-muted-foreground")}>{change.title}</strong>
          {change.details && (
            <button type="button" data-expand={change.id} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} details`} onClick={() => setOpen(!open)} className="rounded text-muted-foreground hover:text-foreground">
              <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
            </button>
          )}
        </div>
        {change.details && open && <p id={`details-${change.id}`} className="mt-1.5 whitespace-pre-line text-sm text-muted-foreground">{change.details}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {platformsOf(change).map((p) => <PlatformChip key={p} platform={p} />)}
          {change.author && <span className="author inline-flex items-center gap-1" title="Author"><User className="size-3.5" />{change.author}</span>}
          {change.coauthors && <span className="author inline-flex items-center gap-1" title="Co-author"><Bot className="size-3.5" />{change.coauthors}</span>}
          {change.source === "git" && <a className="inline-flex items-center gap-1 hover:text-foreground" href={change.url} target="_blank" rel="noopener noreferrer" title="Open commit"><GitCommitHorizontal className="size-3.5" />{repo}{change.sha?.slice(0, 7)}</a>}
          <span>{clock(change.at)}</span>
        </div>
      </div>
    </article>
  )
}

function MinorGroup({ type, changes, app }: { type: string; changes: Change[]; app?: { repos: string[] } }) {
  if (changes.length === 1) return <ChangeRow change={changes[0]} app={app} />
  return (
    <Collapsible className="change-group">
      <CollapsibleTrigger className="group flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50">
        <TypeBadge type={type} />
        <strong className="whitespace-nowrap text-sm font-medium">{plural(changes.length, "change")}</strong>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{changes.map((c) => c.title).join(" · ")}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="divide-y border-t bg-muted/20">{changes.map((c) => <ChangeRow key={c.id} change={c} app={app} />)}</CollapsibleContent>
    </Collapsible>
  )
}

function releaseWhat(e: MergedRelease) {
  return <>{e.version}{e.builds.length > 0 && <span className="text-muted-foreground"> ({e.builds.join(", ")})</span>}</>
}
function ReleaseLink({ e }: { e: MergedRelease }) {
  if (!e.url) return null
  const where = e.store === "play" ? "Google Play" : "App Store Connect"
  return <a href={e.url} target="_blank" rel="noopener noreferrer" aria-label={`Open in ${where}`} title={`Open in ${where}`} className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a>
}

/** Store-dated events show their time; Play releases found on the first import are dated by their version-bump commit. */
function When({ e }: { e: MergedRelease }) {
  if (e.dated === 1) return <span>{clock(e.at)}</span>
  if (e.dated === 2) return <Tooltip><TooltipTrigger asChild><span className="cursor-help underline decoration-dotted underline-offset-2">approx.</span></TooltipTrigger><TooltipContent>Dated by the version-bump commit; Google Play doesn’t publish release dates.</TooltipContent></Tooltip>
  return null
}

function ReleaseRow({ e }: { e: MergedRelease }) {
  const Icon = STORE_ICONS[e.store] ?? Tag, tone = statusTone(e.status, e)
  return (
    <article className="release-row flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
      <TypeChip icon={<Icon />} label={STORES[e.store] ?? e.store} className="bg-muted text-muted-foreground ring-border" />
      <strong className="font-medium">{releaseWhat(e)}</strong>
      {e.store === "play" && e.tracks.length > 0 && <span className="text-muted-foreground">{e.tracks.map((t) => TRACKS[t] ?? t).join(" · ")}</span>}
      <StatusPill tone={tone}>{statusLabel(e.status)}</StatusPill>
      {e.platforms.map((p) => <PlatformChip key={p} platform={p} />)}
      <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground"><When e={e} /><ReleaseLink e={e} /></span>
    </article>
  )
}

function ReleaseHero({ e, app }: { e: MergedRelease; app?: AppsData["apps"][number] }) {
  const Icon = STORE_ICONS[e.store] ?? Tag
  return (
    <div className="release-hero mb-3 flex items-center gap-4 rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 to-transparent px-4 py-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white"><Rocket className="size-5" /></span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-base font-semibold">
          {app && <><AppIcon app={app} className="size-5 rounded-md text-[8px]" /><span>{app.name}</span></>}
          <span>{releaseWhat(e)} released</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {e.platforms.map((p) => <PlatformChip key={p} platform={p} />)}
          <span className="inline-flex items-center gap-1"><Icon className="size-3.5" />{STORES[e.store] ?? e.store}</span>
          <When e={e} />
          <ReleaseLink e={e} />
        </div>
      </div>
    </div>
  )
}

function PurchasesRow({ p }: { p: Purchase }) {
  const part = (Icon: LucideIcon, n: number | null, text: string, title: string) =>
    n ? <Tooltip><TooltipTrigger asChild><span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Icon className="size-3.5" />{text}</span></TooltipTrigger><TooltipContent>{title}</TooltipContent></Tooltip> : null
  return (
    <article className="purchases-row flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      <TypeChip icon={<BadgeDollarSign />} label="Purchases" className="bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300" />
      <strong className="font-semibold tabular-nums">{money(p.revenue, p.currency)}</strong>
      {part(Receipt, p.transactions, plural(p.transactions, "purchase"), "Paid transactions")}
      {part(UserPlus, p.subscriptions, plural(p.subscriptions, "new subscription"), "New paid subscriptions")}
      {part(Hourglass, p.trials, plural(p.trials, "trial"), "Trials started")}
      {part(CircleX, p.cancellations, plural(p.cancellations ?? 0, "cancellation"), "Subscriptions set to cancel that day (estimated from RevenueCat subscription status)")}
      {part(UserMinus, p.expired, `${p.expired} expired`, "Subscriptions that ended")}
      {part(Undo2, p.refunds, plural(p.refunds, "refund"), "Refunded transactions")}
      {p.incomplete ? <span className="text-xs text-muted-foreground">so far</span> : null}
    </article>
  )
}

function Rows({ items, data }: { items: LogItem[]; data: AppsData }) {
  const { purchases, product, stores, minor } = arrange(items)
  const appOf = (id: number) => data.apps.find((a) => a.id === id)
  if (!purchases.length && !product.length && !stores.length && !minor.length) return null
  return (
    <Card className="change-list gap-0 divide-y overflow-hidden py-0">
      {purchases.map((x) => x.kind === "purchases" && <PurchasesRow key={`p${x.item.appId}${x.day}`} p={x.item} />)}
      {product.map((x) => x.kind === "change" && <ChangeRow key={x.item.id} change={x.item} app={appOf(x.item.appId)} />)}
      {stores.map((x) => x.kind === "release" && <ReleaseRow key={`r${x.item.id}`} e={x.item} />)}
      {minor.map(([type, changes]) => <MinorGroup key={type} type={type} changes={changes} app={appOf(changes[0].appId)} />)}
    </Card>
  )
}

export function LogToolbar({ platforms, platform, view, onPlatform, onView }: { platforms: string[]; platform: string; view: LogView; onPlatform: (p: string) => void; onView: (v: LogView) => void }) {
  const names: Record<string, string> = { ios: "iOS", mac: "Mac", android: "Android", windows: "Windows", linux: "Linux", web: "Web" }
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      {platforms.length > 1 ? (
        <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && onPlatform(v)} aria-label="Platform" className="platform-toggle">
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {platforms.map((p) => <ToggleGroupItem key={p} value={p}>{names[p] ?? p}</ToggleGroupItem>)}
        </ToggleGroup>
      ) : <span />}
      <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && onView(v as LogView)} aria-label="Show">
        <ToggleGroupItem value="all">All</ToggleGroupItem>
        <ToggleGroupItem value="releases">Releases</ToggleGroupItem>
        <ToggleGroupItem value="purchases">Purchases</ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

/** The day-by-day log. On the dashboard each day is split per app under one header. */
export function DailyLog({ items, data, perApp, view, platform }: { items: LogItem[]; data: AppsData; perApp: boolean; view: LogView; platform: string }) {
  const days = byDay(items)
  if (!days.length) {
    const [title, description] = view === "releases" ? ["No releases yet", ""] : view === "purchases" ? [platform === "all" ? "No purchases yet" : "Purchases cover all platforms", ""] : ["Nothing yet", "Link a repository or store IDs in the app's settings."]
    return <Empty className="border"><EmptyHeader><EmptyTitle>{title}</EmptyTitle>{description && <EmptyDescription>{description}</EmptyDescription>}</EmptyHeader></Empty>
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {days.map(({ day, items: list }) => {
        const heroes = list.filter((x) => x.kind === "release" && x.prod), rest = list.filter((x) => !(x.kind === "release" && x.prod))
        const apps = [...new Set(rest.map((x) => x.item.appId))]
        return (
          <section key={day} aria-labelledby={`day-${day}`} className="min-w-0">
            <h3 id={`day-${day}`} className="day-head sticky top-14 z-10 -mx-1 mb-2 bg-background/90 px-1 py-1 text-sm font-semibold backdrop-blur">{dayLabel(day)}</h3>
            {heroes.map((x) => x.kind === "release" && <ReleaseHero key={`h${x.item.id}`} e={x.item} app={perApp ? data.apps.find((a) => a.id === x.item.appId) : undefined} />)}
            {perApp ? apps.map((id) => {
              const app = data.apps.find((a) => a.id === id)
              return (
                <div key={id} className="app-group mb-3 min-w-0">
                  {app && <a href={href("apps", { app: app.slug })} className="app-group-head mb-1.5 inline-flex items-center gap-2 text-sm font-medium hover:underline"><AppIcon app={app} className="size-5 rounded-md text-[8px]" />{app.name}</a>}
                  <Rows items={rest.filter((x) => x.item.appId === id)} data={data} />
                </div>
              )
            }) : <Rows items={rest} data={data} />}
          </section>
        )
      })}
    </div>
  )
}
