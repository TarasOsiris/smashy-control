import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { useToast } from "@/components/toaster"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { setParams, useParam, useRoute } from "@/lib/router"
import { ArrowDown, ArrowUp, Bug, Check, CheckCheck, ChevronDown, Circle, CircleCheck, CircleDollarSign, ExternalLink, Eye, EyeOff, FlaskConical, Globe, Layers, ListChecks, Package, Repeat, LoaderCircle, OctagonAlert, ShieldAlert, ShieldCheck, Sparkles, Star, TriangleAlert, UserPlus, Users, Wallet, type LucideIcon } from "lucide-react"
import { PLATFORMS, splitGuide, STORES, statusLabel, statusTone, TRACKS, type App, type AppsData, type Release } from "@/lib/applog"
import { average, money, number, plural, relative, seconds, time } from "@/lib/format"
import type { Analytics } from "@/lib/health"
import { cn } from "@/lib/utils"
import { appKpis, buildLabel, byBuild, byRisk, riskMap, type ChangeRisk, productionCut, testingQueue, UNRELEASED_DAYS, versionsOf, releaseChecklist, type CheckStep, type Kpi, type KpiExtras, type KpiTone, type Rating, type TestItem, type VersionInfo } from "@/lib/versions"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PlatformChip, StatusPill } from "@/components/chips"
import { PlatformIcon, StoreIcon } from "@/components/platform-icon"
import { TrendLine } from "@/components/trend-line"
import { GuideCard, HealthDetails, Screens, TypeBadge, useMark } from "./log"
import { NotesDraft } from "./drafts"
import { RISKS } from "@/lib/customers"
import { isWorking, useAskCodex, waitingText } from "./ai-draft"
import { triagePath, useTriage } from "@/lib/queries"
import { useSession } from "@/lib/session"

/* ---------- Headline figures ---------- */

function figure(k: Kpi) {
  if (k.value === null) return "—"
  if (k.format === "money") return money(k.value, "USD")
  if (k.format === "percent") return `${(k.value * 100).toFixed(k.value >= 0.9995 ? 0 : 1)}%`
  if (k.format === "rating") return `${k.value.toFixed(1)} ★`
  return number(k.value)
}
/** How a difference reads: as its figure, or as the difference of two averages ("5.6"). */
type DeltaFormat = Kpi["format"] | "average" | "points" | "seconds"
/** "$12.30", "3", "2.1 points" (of a share), "0.4 s": the size of a difference. */
const amount = (delta: number, format: DeltaFormat) => {
  const size = Math.abs(delta)
  return format === "money" ? money(size, "USD") : format === "average" ? average(size) : format === "points" ? `${(size * 100).toFixed(1)} points` : format === "seconds" ? seconds(size) : number(Math.round(size))
}
/** "+$12.30", "−$90", "+3": the plain difference, signed. */
export const signedDelta = (delta: number, format: DeltaFormat) => (delta > 0 ? "+" : delta < 0 ? "−" : "") + amount(delta, format)
export const TONE_TEXT: Record<KpiTone, string> = { good: "text-emerald-700 dark:text-emerald-300", warn: "text-amber-700 dark:text-amber-300", bad: "text-destructive" }

/**
 * Up or down, by a percentage when the earlier figure was large enough, otherwise by the plain difference. `better` says
 * which way is good (green): up by default, down for a cost, none for a figure such as spend.
 */
export function ChangeTag({ change, delta, format, better = "up" }: { change?: number | null; delta?: number | null; format: DeltaFormat; better?: "up" | "down" | "none" }) {
  const direction = change ?? delta
  if (direction == null) return null
  const good = better === "none" || direction === 0 ? null : (direction > 0) === (better === "up")
  const tint = good === true ? "text-emerald-700 dark:text-emerald-300" : good === false ? "text-destructive" : ""
  return (
    <span className={cn("kpi-change inline-flex items-center font-medium tabular-nums", tint)}>
      {direction > 0 ? <ArrowUp className="size-3" role="img" aria-label="up" /> : direction < 0 ? <ArrowDown className="size-3" role="img" aria-label="down" /> : null}
      {change != null ? `${Math.abs(Math.round(change * 100))}%` : amount(delta!, format)}
      {change != null && delta != null && <span className="ml-1 font-normal text-muted-foreground">({signedDelta(delta, format)})</span>}
    </span>
  )
}

/** The app at a glance: recurring revenue, the last week's revenue and subscribers, users, ratings, crash-free users, new issues and customers at risk. */
const KPI_ICON: Record<string, LucideIcon> = { mrr: CircleDollarSign, actives: Repeat, revenue: Wallet, subscriptions: UserPlus, users: Users, website: Globe, rating: Star, "rating-play": Star, issues: Bug, risk: TriangleAlert }
export function KpiStrip({ app, data, analytics, ratings, extras }: { app: App; data: AppsData; analytics?: Analytics; ratings?: Rating[]; extras?: KpiExtras }) {
  const kpis = appKpis(data, app, analytics, ratings, Date.now(), extras)
  if (!kpis.length) return null
  return (
    <dl className="kpi-strip mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {kpis.map((k) => {
        const Icon = KPI_ICON[k.key] ?? (k.key.startsWith("crash-") ? ShieldCheck : undefined)
        const body = (
          <>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground" title={k.label}>
              {Icon && <Icon className={cn("size-3.5 shrink-0", k.key.startsWith("rating") ? "text-amber-500" : k.tone && k.tone !== "good" && TONE_TEXT[k.tone])} aria-hidden />}
              <span className="truncate">{k.label}</span>
              {k.href && k.external && <ExternalLink className="ml-auto size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
            </dt>
            <dd className="mt-0.5 flex items-end justify-between gap-2">
              <span className={cn("text-lg font-semibold tabular-nums", k.tone && (k.tone !== "good" || k.format === "percent") && TONE_TEXT[k.tone])}>{figure(k)}</span>
              {k.spark && <TrendLine values={k.spark} className="mb-1" />}
            </dd>
            {(k.change != null || k.delta != null || k.note) && (
              <dd className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                <ChangeTag change={k.change} delta={k.delta} format={k.format} />
                {k.note && <span>{k.note}</span>}
              </dd>
            )}
          </>
        )
        const box = "rounded-lg border bg-card px-3 py-2"
        return k.href
          ? <a key={k.key} data-kpi={k.key} href={k.href} {...(k.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={cn(box, "group block transition-colors hover:border-foreground/20 hover:bg-muted/40")}>{body}</a>
          : <div key={k.key} data-kpi={k.key} className={box}>{body}</div>
      })}
    </dl>
  )
}

/* ---------- Versions ---------- */

function storeLine(v: VersionInfo) {
  // The newest entry per store and track says where the version stands.
  const seen = new Set<string>()
  return v.releases.filter((r) => { const key = `${r.store}/${r.track}`; if (seen.has(key)) return false; seen.add(key); return true })
}

const LIVE_WHERE: Record<string, string> = { app_store: "App Store", play: "Google Play", direct: "direct download" }

/** The next version's way to the store: each step done or open, with what is missing. */
/** What the version still needs; the owner and admins can have Codex draft its release notes from the changes. */
function Checklist({ steps, app, v }: { steps: CheckStep[]; app: App; v: VersionInfo }) {
  const done = steps.filter((s) => s.done).length, { fullAccess } = useSession(), [drafting, setDrafting] = useState(false)
  return (
    <div className="release-checklist mt-3 rounded-md border bg-muted/30 px-3 py-2">
      <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground"><ListChecks className="size-3.5" />Release checklist · {done} of {steps.length} done</div>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.key} data-step={s.key} data-done={s.done || undefined} className="flex min-w-0 items-start gap-2">
            {s.done ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Done" /> : <Circle className={cn("mt-0.5 size-4 shrink-0", s.tone ? TONE_TEXT[s.tone] : "text-muted-foreground")} aria-label="Open" />}
            <span className="min-w-0"><span className="font-medium">{s.label}</span> <span className={cn("text-muted-foreground", !s.done && s.tone && TONE_TEXT[s.tone])}>{s.detail}</span>
              {s.key === "notes" && fullAccess && !drafting && <Button variant="link" size="sm" className="ml-1 h-auto p-0 text-xs" onClick={() => setDrafting(true)}><Sparkles className="size-3" />{s.done ? "Redraft with Codex" : "Draft with Codex"}</Button>}
            </span>
          </li>
        ))}
      </ul>
      {drafting && <NotesDraft app={app} v={v} onClose={() => setDrafting(false)} />}
    </div>
  )
}

/** `target`: the version a link asked for (`version` in the address). Its card opens, gets a ring and scrolls into view, and its heading takes the focus. */
function VersionCard({ v, app, open, checklist, target }: { v: VersionInfo; app: App; open: boolean; checklist?: CheckStep[]; target?: boolean }) {
  const [showChanges, setShowChanges] = useState(open)
  const marked = v.changes.filter((c) => c.marked).length, live = v.stage === "live"
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!target) return
    setShowChanges(true)
    heading.current?.scrollIntoView?.({ block: "center" }); heading.current?.focus({ preventScroll: true })
  }, [target])
  return (
    <li data-version={`${v.platform}-${v.version}`} data-stage={v.stage} aria-current={live ? "true" : undefined} data-target={target || undefined}
      className={cn("version-card relative rounded-lg border bg-card p-4", live && "border-emerald-500/50 bg-emerald-500/[0.06] shadow-sm ring-1 ring-emerald-500/30 dark:bg-emerald-400/[0.06]", v.stage === "older" && "opacity-75", target && "ring-2 ring-ring")}>
      {live && <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r bg-emerald-500 dark:bg-emerald-400" />}
      <div className="flex flex-wrap items-center gap-2">
        <h3 ref={heading} tabIndex={target ? -1 : undefined} className={cn("font-semibold tabular-nums outline-none", live ? "text-lg" : "text-base")}>{v.version}</h3>
        <PlatformChip platform={v.platform} />
        {live && v.liveRelease && (
          <span className="live-badge inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-semibold text-white dark:bg-emerald-400 dark:text-emerald-950">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />Live on <StoreIcon store={v.liveRelease.store} />{LIVE_WHERE[v.liveRelease.store] ?? v.liveRelease.store}
          </span>
        )}
        {v.stage === "next" && <StatusPill tone="ready">Next</StatusPill>}
        {v.stage === "older" && <span className="text-xs font-medium text-muted-foreground">Older</span>}
        <span className="text-xs text-muted-foreground">
          {live && v.liveSince ? <>live since {v.liveSince.approximate ? "≈ " : ""}{time(v.liveSince.at)}{v.shippedBuild && <> · build <b className="font-semibold text-foreground tabular-nums">{v.shippedBuild}</b></>} · </> : null}
          first build {time(v.first)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {storeLine(v).map((r) => {
          const isLiveEntry = r.id === v.liveRelease?.id, shipped = live && !!r.build && r.build === v.shippedBuild && r.store !== "play"
          return (
            <span key={r.id} data-live-entry={isLiveEntry || undefined} className={cn("inline-flex items-center gap-1.5", isLiveEntry && "font-medium")}>
              <span className={cn("inline-flex items-center gap-1", isLiveEntry ? "text-foreground" : "text-muted-foreground")}><StoreIcon store={r.store} />{r.store === "play" ? TRACKS[r.track] ?? r.track : STORES[r.store] ?? r.store}{r.build && <span className="tabular-nums"> ({r.build})</span>}</span>
              <StatusPill tone={statusTone(r.status, r)}>{statusLabel(r.status)}</StatusPill>
              {shipped && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">shipped build</span>}
              {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground" aria-label="Open in the store console"><ExternalLink className="size-3.5" /></a>}
            </span>
          )
        })}
      </div>
      {checklist && <Checklist steps={checklist} app={app} v={v} />}
      {v.health && <HealthDetails h={v.health} app={app} />}
      <Collapsible open={showChanges} onOpenChange={setShowChanges} className="mt-3 border-t pt-2">
        <CollapsibleTrigger className="group flex w-full items-center gap-2 text-left text-sm">
          <span className="font-medium">{v.changes.length ? plural(v.changes.length, "change") : "No changes found"}</span>
          {v.changes.length > 0 && <span className="text-xs text-muted-foreground">{v.previous ? `since ${v.previous}` : "in the two months before"}{marked ? ` · ${marked} checked` : ""}</span>}
          {v.changes.length > 0 && <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />}
        </CollapsibleTrigger>
        {v.changes.length > 0 && (
          <CollapsibleContent>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {v.changes.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  <TypeBadge type={c.type} />
                  <a href={c.url || undefined} target="_blank" rel="noopener noreferrer" className={cn("min-w-0 flex-1 leading-snug hover:underline", c.marked && "text-muted-foreground")}>{c.title}</a>
                  {c.marked && <Check className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Checked" />}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Matched by commit time: commits made before the version’s first build and after the previous version’s.</p>
          </CollapsibleContent>
        )}
      </Collapsible>
      {v.events.length > 0 && (
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="group flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">Store history ({v.events.length})<ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /></CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="mt-1.5 grid gap-1 text-xs">
              {v.events.map((e) => (
                <li key={e.id} className="flex flex-wrap gap-x-2"><span className="w-32 shrink-0 tabular-nums text-muted-foreground">{e.dated === 1 ? time(e.at) : `≈ ${time(e.at)}`}</span>
                  <span className="inline-flex items-center gap-1"><StoreIcon store={e.store} className="size-3" />{e.store === "play" ? TRACKS[e.track] ?? e.track : STORES[e.store] ?? e.store}{e.build && ` (${e.build})`}: {statusLabel(e.status)}</span></li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      )}
    </li>
  )
}

/** Every version of the app per platform: where it stands in each store, what went into it and how it is doing. */
export function VersionsTab({ app, data, analytics }: { app: App; data: AppsData; analytics?: Analytics }) {
  const platforms = app.platformKeys.filter((p) => data.releases.some((r) => r.appId === app.id && r.platform === p))
  const first = platforms[0] ?? app.platformKeys[0], [platform] = useParam<string>("platform", first, platforms.length ? platforms : app.platformKeys)
  // The list shows the newest versions. If a link asks for an older version, the list goes back to that version.
  const asked = useRoute().params.get("version"), versions = versionsOf(data, app, platform, analytics, 12, asked)
  // The newest version on its way gets the release checklist (or the newest one at all, before anything is live).
  const upcoming = versions.find((v) => v.stage === "next") ?? (versions[0]?.stage === "unreleased" ? versions[0] : undefined)
  return (
    <div className="versions-tab">
      {platforms.length > 1 && (
        <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setParams({ platform: v === first ? null : v, version: null })} aria-label="Platform" className="mb-3">
          {platforms.map((p) => <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{PLATFORMS[p] ?? p}</ToggleGroupItem>)}
        </ToggleGroup>
      )}
      {versions.length ? <ul className="grid gap-3">{versions.map((v, i) => <VersionCard key={`${v.platform}-${v.version}`} v={v} app={app} open={i === 0 || v.stage === "live"} checklist={v === upcoming ? releaseChecklist(data, app, v) : undefined} target={v.version === asked} />)}</ul> : (
        <Empty className="border"><EmptyHeader><EmptyTitle>No versions yet</EmptyTitle>
          <EmptyDescription>Versions appear once the store import finds builds: add the App Store ID, Google Play package or appcast in the app’s settings.</EmptyDescription></EmptyHeader></Empty>
      )}
    </div>
  )
}

/* ---------- Testing ---------- */

function MarkButton({ id, marked }: { id: number; marked: boolean }) {
  const mark = useMark(id)
  return marked
    ? <Button size="sm" variant="ghost" disabled={mark.isPending} onClick={() => mark.mutate(false)} aria-label="Uncheck"><Check className="text-emerald-600 dark:text-emerald-400" />Checked</Button>
    : <Button size="sm" variant="outline" disabled={mark.isPending} onClick={() => mark.mutate(true)}><Check />Mark checked</Button>
}

const RISK_TAG: Record<ChangeRisk["risk"], [string, string]> = {
  high: ["High risk", "border-destructive/40 bg-destructive/10 text-destructive"],
  medium: ["Medium risk", "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"],
  low: ["Low risk", "border-border bg-muted text-muted-foreground"],
}

/** One change to check: its type, title, check mark, platforms, Codex's risk (when ranked), the build it is in (`showBuild`) and its guide. */
function TestRow({ item: { change: c, guide, platforms, build }, risk, showBuild }: { item: TestItem; risk?: ChangeRisk; showBuild?: boolean }) {
  const [open, setOpen] = useState(!c.marked)
  const body = splitGuide(c.details).text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4)
  return (
    <li data-test={c.id} data-marked={c.marked || undefined} className={cn("test-item rounded-lg border bg-card p-3", c.marked && "opacity-70")}>
      <div className="flex flex-wrap items-start gap-2">
        <TypeBadge type={c.type} />
        <a href={c.url || undefined} target="_blank" rel="noopener noreferrer" className={cn("min-w-0 flex-1 font-medium leading-snug hover:underline", c.marked && "text-muted-foreground")}>{c.title}</a>
        <MarkButton id={c.id} marked={c.marked} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {risk && <span className={cn("risk-tag inline-flex items-center gap-1 rounded-full border px-1.5 py-px font-medium", RISK_TAG[risk.risk][1])} title="Codex’s estimate of what could break">{RISK_TAG[risk.risk][0]}<span className="font-normal">· {risk.reason}</span></span>}
        {platforms.map((p) => <PlatformChip key={p} platform={p} />)}
        <span>{time(c.at)}</span>{c.author && <span>{c.author}</span>}
        {showBuild && <span>{build ? `in ${buildLabel(build)}` : "not in a build yet"}</span>}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline">
          {guide ? "How to test" : "Details"}<ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /></button>
      </div>
      {/* What it should look like: the screenshots the agent attached to the commit, as in the log. */}
      {c.screens && c.screens.length > 0 && <Screens shots={c.screens} title={c.title} />}
      {open && (guide ? <GuideCard guide={guide} /> : body.length
        ? <p className="mt-2 text-sm text-muted-foreground">{body.join(" ")}</p>
        : <p className="mt-2 text-sm text-muted-foreground">No testing guide: try the change where its title points.</p>)}
    </li>
  )
}

/** A group's changes without a testing guide fold away once the group is longer than this. */
const FOLD_AFTER = 6

/** Marks several changes checked at once, showing them checked straight away. */
function useMarkMany() {
  const client = useQueryClient(), toast = useToast()
  return useMutation({
    mutationFn: (ids: number[]) => Promise.all(ids.map((id) => api(`/api/changes/${id}`, { method: "POST", body: { marked: true } }))),
    onMutate: (ids) => { const set = new Set(ids); client.setQueryData<AppsData>(["apps"], (d) => d && { ...d, changes: d.changes.map((c) => (set.has(c.id) ? { ...c, marked: true } : c)) }) },
    onSuccess: (_, ids) => toast(`Marked ${plural(ids.length, "change")} checked.`),
    onError: (e) => { toast(e.message, true); void client.invalidateQueries({ queryKey: ["apps"] }) },
  })
}

/** One build's changes; `all` is the whole group, so its count stays true while checked changes are hidden. */
function TestGroup({ build, items, all, risks }: { build: Release | null; items: TestItem[]; all: TestItem[]; risks: Map<number, ChangeRisk> }) {
  const markMany = useMarkMany(), open = all.filter((i) => !i.change.marked)
  // Changes with a testing guide lead; the rest fold away in a long group, since they say less about what to try.
  const guided = items.filter((i) => i.guide), unguided = items.filter((i) => !i.guide)
  const fold = items.length > FOLD_AFTER && guided.length > 0 && unguided.length > 0
  return (
    <section data-build={build ? buildLabel(build) : "none"} className="test-group">
      <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
        {build ? <Package className="size-4 text-muted-foreground" /> : <FlaskConical className="size-4 text-muted-foreground" />}
        {build ? <>In {buildLabel(build)} <PlatformChip platform={build.platform} /><span className="font-normal text-muted-foreground">{time(build.created)}</span></> : "Not in a build yet"}
        <span className="font-normal text-muted-foreground">· {all.length - open.length} of {all.length} checked</span>
        {open.length > 1 && <Button size="sm" variant="outline" className="ml-auto" disabled={markMany.isPending} onClick={() => markMany.mutate(open.map((i) => i.change.id))}><CheckCheck />Mark all {open.length} checked</Button>}
      </h3>
      <ul className="grid gap-2">{(fold ? guided : [...guided, ...unguided]).map((item) => <TestRow key={item.change.id} item={item} risk={risks.get(item.change.id)} />)}</ul>
      {fold && (
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="group flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
            {plural(unguided.length, "more change")} without a testing guide<ChevronDown className="size-4 transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent><ul className="mt-2 grid gap-2">{unguided.map((item) => <TestRow key={item.change.id} item={item} risk={risks.get(item.change.id)} />)}</ul></CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}

/**
 * Codex's risk ranking of the unchecked changes, for the owner and admins: ask for one, see it being written, its summary
 * and how many changes came since, and rank again.
 */
function Triage({ app, open, risks, query }: { app: App; open: TestItem[]; risks: Map<number, ChangeRisk>; query: ReturnType<typeof useTriage> }) {
  const { ask: rank, asking } = useAskCodex(["triage", app.id], triagePath(app.id))
  const a = query.data, working = isWorking(a), written = a?.analysis?.result
  if (!a || (!open.length && !written)) return null
  const unranked = open.filter((i) => !risks.has(i.change.id)).length
  const counts = RISKS.map((r) => [r, open.filter((i) => risks.get(i.change.id)?.risk === r).length] as const).filter(([, n]) => n)
  const button = <Button size="sm" variant={written ? "outline" : "default"} onClick={rank} disabled={asking || working || !open.length}>{working ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{written ? "Rank again" : "Rank by risk"}</Button>
  return (
    <div className="testing-triage rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Sparkles className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          {working ? <span role="status">{waitingText(a, "ranking the changes")}</span>
            : written ? <>{written.summary}</>
            : <>Codex can rank the {plural(open.length, "unchecked change")} by what could break, so you test the riskiest first.</>}
          {written && a.analysis && <span className="block text-xs text-muted-foreground">
            {counts.map(([r, n]) => `${n} ${r}`).join(" · ")}{counts.length ? " · " : ""}ranked {relative(a.analysis.generated)}{unranked ? ` · ${plural(unranked, "change")} not ranked` : ""}</span>}
        </span>
        {button}
      </div>
      {a.status === "failed" && <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"><OctagonAlert className="size-3.5 shrink-0" />{a.job?.error || "The ranking failed."}</p>}
    </div>
  )
}

/**
 * Every change to check since each platform's production release, grouped by the first build made after it, with
 * platform and build filters. Checked changes stay in the list, marked done, so the list is the whole release's test
 * plan, unless "Hide checked" is on. With Codex's ranking, "Riskiest first" lists them in one list by risk instead.
 */
export function TestingTab({ app, data }: { app: App; data: AppsData }) {
  const { fullAccess } = useSession(), triage = useTriage(app.id, fullAccess)
  const result = triage.data?.analysis?.result, risks = useMemo(() => riskMap(result), [result])
  const [order, setOrder] = useParam<"risk" | "">("order", "", ["risk", ""])
  const [platform, setPlatform] = useParam<string>("platform", "all", ["all", ...app.platformKeys])
  const all = useMemo(() => testingQueue(data, app, platform), [data, app, platform]), groups = byBuild(all)
  const groupKey = (g: { build: Release | null }) => (g.build ? String(g.build.id) : "none")
  const buildKeys = groups.map(groupKey)
  const [build, setBuild] = useParam<string>("build", "all", ["all", ...buildKeys])
  const [hide, setHide] = useParam<"checked" | "">("hide", "", ["checked", ""])
  const keys = platform === "all" ? app.platformKeys : [platform]
  const cuts = keys.map((p) => ({ platform: p, cut: productionCut(data, app, p) }))
  const chosen = groups.filter((g) => build === "all" || groupKey(g) === build)
  const items = chosen.flatMap((g) => g.items), checked = items.filter((i) => i.change.marked).length
  const shown = chosen.map((g) => ({ ...g, all: g.items, items: hide ? g.items.filter((i) => !i.change.marked) : g.items })).filter((g) => g.items.length)
  const riskiest = order === "risk" && risks.size > 0
  // Codex ranks every platform's queue, whatever platform the tab shows; only the owner and admins see the ranking.
  const open = useMemo(() => (fullAccess ? (platform === "all" ? all : testingQueue(data, app, "all")).filter((i) => !i.change.marked) : []), [fullAccess, platform, all, data, app])
  return (
    <div className="testing-tab grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {app.platformKeys.length > 1 && (
          <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setPlatform(v)} aria-label="Platform">
            <ToggleGroupItem value="all"><Layers />All platforms</ToggleGroupItem>
            {app.platformKeys.map((p) => <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{PLATFORMS[p] ?? p}</ToggleGroupItem>)}
          </ToggleGroup>
        )}
        {groups.length > 1 && (
          <Select value={build} onValueChange={setBuild}>
            <SelectTrigger size="sm" aria-label="Build"><Package className="text-muted-foreground" /><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every build</SelectItem>
              {groups.map((g) => <SelectItem key={groupKey(g)} value={groupKey(g)}>{g.build ? `${buildLabel(g.build)} · ${PLATFORMS[g.build.platform] ?? g.build.platform}` : "Not in a build yet"} ({g.items.filter((i) => !i.change.marked).length} to check)</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {all.length > 0 && (
          <Button size="sm" variant={hide ? "secondary" : "outline"} aria-pressed={!!hide} onClick={() => setHide(hide ? "" : "checked")}>{hide ? <EyeOff /> : <Eye />}Hide checked</Button>
        )}
        {risks.size > 0 && all.length > 0 && (
          <Button size="sm" variant={riskiest ? "secondary" : "outline"} aria-pressed={riskiest} onClick={() => setOrder(riskiest ? "" : "risk")}><ShieldAlert />Riskiest first</Button>
        )}
        {items.length > 0 && (
          <span className="testing-progress inline-flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${Math.round((checked / items.length) * 100)}%` }} /></span>
            {checked} of {plural(items.length, "change")} checked
          </span>
        )}
      </div>
      {fullAccess && <Triage app={app} open={open} risks={risks} query={triage} />}
      <p className="production-since flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>Since the production release:</span>
        {cuts.map(({ platform: p, cut }) => (
          <span key={p} className="inline-flex items-center gap-1"><PlatformChip platform={p} />
            {cut ? <span>{cut.version} <span className="text-xs">(built {time(cut.at)})</span></span> : <span>not released yet, last {UNRELEASED_DAYS} days</span>}</span>
        ))}
      </p>
      {!shown.length ? (
        <Empty className="border"><EmptyHeader><EmptyTitle>{items.length ? "Everything here is checked" : "Nothing to test"}</EmptyTitle>
          <EmptyDescription>{items.length ? "Turn off “Hide checked” to see the checked changes." : `Every change with something to check is already in production${platform === "all" ? "" : ` on ${PLATFORMS[platform] ?? platform}`}.`}</EmptyDescription></EmptyHeader></Empty>
      ) : riskiest ? (
        <ul className="test-by-risk grid gap-2">{byRisk(shown.flatMap((g) => g.items), risks).map((item) => <TestRow key={item.change.id} item={item} risk={risks.get(item.change.id)} showBuild />)}</ul>
      ) : shown.map((g) => <TestGroup key={g.build?.id ?? "none"} build={g.build} items={g.items} all={g.all} risks={risks} />)}
    </div>
  )
}
