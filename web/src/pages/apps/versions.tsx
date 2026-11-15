import { useState } from "react"
import { useParam } from "@/lib/router"
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleDollarSign, ExternalLink, FlaskConical, Layers, Package, Repeat, Star, UserPlus, Wallet, type LucideIcon } from "lucide-react"
import { PLATFORMS, splitGuide, STORES, statusLabel, statusTone, TRACKS, type App, type AppsData } from "@/lib/applog"
import { money, number, plural, time } from "@/lib/format"
import type { Analytics } from "@/lib/health"
import { cn } from "@/lib/utils"
import { appKpis, buildLabel, byBuild, productionCut, testingQueue, UNRELEASED_DAYS, versionsOf, type Kpi, type Rating, type TestItem, type VersionInfo } from "@/lib/versions"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PlatformChip, StatusPill } from "@/components/chips"
import { PlatformIcon, StoreIcon } from "@/components/platform-icon"
import { GuideCard, HealthDetails, Screens, TypeBadge, useMark } from "./log"

/* ---------- Headline figures ---------- */

function figure(k: Kpi) {
  if (k.value === null) return "—"
  if (k.format === "money") return money(k.value, "USD")
  if (k.format === "percent") return `${(k.value * 100).toFixed(k.value >= 0.9995 ? 0 : 1)}%`
  if (k.format === "rating") return `${k.value.toFixed(1)} ★`
  return number(k.value)
}

/** The app at a glance: recurring revenue, the last week's revenue and subscribers, rating and crash-free users per platform. */
const KPI_ICON: Record<string, LucideIcon> = { mrr: CircleDollarSign, actives: Repeat, revenue: Wallet, subscriptions: UserPlus, rating: Star }
export function KpiStrip({ app, data, analytics, ratings }: { app: App; data: AppsData; analytics?: Analytics; ratings?: Rating[] }) {
  const kpis = appKpis(data, app, analytics, ratings)
  if (!kpis.length) return null
  return (
    <dl className="kpi-strip mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {kpis.map((k) => (
        <div key={k.key} data-kpi={k.key} className="rounded-lg border bg-card px-3 py-2">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground" title={k.label}>{(() => { const Icon = KPI_ICON[k.key]; return Icon ? <Icon className={cn("size-3.5 shrink-0", k.key === "rating" && "text-amber-500")} aria-hidden /> : null })()}<span className="truncate">{k.label}</span></dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{figure(k)}</dd>
          {(k.change != null || k.note) && (
            <dd className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
              {k.change != null && (
                <span className={cn("inline-flex items-center font-medium tabular-nums", k.change > 0 ? "text-emerald-700 dark:text-emerald-300" : k.change < 0 ? "text-destructive" : "")}>
                  {k.change > 0 ? <ArrowUp className="size-3" /> : k.change < 0 ? <ArrowDown className="size-3" /> : null}{Math.abs(Math.round(k.change * 100))}%
                </span>
              )}
              {k.note && <span>{k.note}</span>}
            </dd>
          )}
        </div>
      ))}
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

function VersionCard({ v, app, open }: { v: VersionInfo; app: App; open: boolean }) {
  const [showChanges, setShowChanges] = useState(open)
  const marked = v.changes.filter((c) => c.marked).length, live = v.stage === "live"
  return (
    <li data-version={`${v.platform}-${v.version}`} data-stage={v.stage} aria-current={live ? "true" : undefined}
      className={cn("version-card relative rounded-lg border bg-card p-4", live && "border-emerald-500/50 bg-emerald-500/[0.06] shadow-sm ring-1 ring-emerald-500/30 dark:bg-emerald-400/[0.06]", v.stage === "older" && "opacity-75")}>
      {live && <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r bg-emerald-500 dark:bg-emerald-400" />}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={cn("font-semibold tabular-nums", live ? "text-lg" : "text-base")}>{v.version}</h3>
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
  const [platform, setPlatform] = useParam<string>("platform", platforms[0] ?? app.platformKeys[0], platforms.length ? platforms : app.platformKeys)
  const versions = versionsOf(data, app, platform, analytics)
  return (
    <div className="versions-tab">
      {platforms.length > 1 && (
        <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setPlatform(v)} aria-label="Platform" className="mb-3">
          {platforms.map((p) => <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{PLATFORMS[p] ?? p}</ToggleGroupItem>)}
        </ToggleGroup>
      )}
      {versions.length ? <ul className="grid gap-3">{versions.map((v, i) => <VersionCard key={v.version} v={v} app={app} open={i === 0 || v.stage === "live"} />)}</ul> : (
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

function TestRow({ item: { change: c, guide, platforms } }: { item: TestItem }) {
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
        {platforms.map((p) => <PlatformChip key={p} platform={p} />)}
        <span>{time(c.at)}</span>{c.author && <span>{c.author}</span>}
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

/**
 * Every change to check since each platform's production release, grouped by the first build made after it, with a
 * platform filter. Checked changes stay in the list, marked done, so the list is the whole release's test plan.
 */
export function TestingTab({ app, data }: { app: App; data: AppsData }) {
  const [platform, setPlatform] = useParam<string>("platform", "all", ["all", ...app.platformKeys])
  const items = testingQueue(data, app, platform), groups = byBuild(items)
  const keys = platform === "all" ? app.platformKeys : [platform]
  const cuts = keys.map((p) => ({ platform: p, cut: productionCut(data, app, p) }))
  const checked = items.filter((i) => i.change.marked).length
  return (
    <div className="testing-tab grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {app.platformKeys.length > 1 && (
          <ToggleGroup type="single" variant="outline" size="sm" value={platform} onValueChange={(v) => v && setPlatform(v)} aria-label="Platform">
            <ToggleGroupItem value="all"><Layers />All platforms</ToggleGroupItem>
            {app.platformKeys.map((p) => <ToggleGroupItem key={p} value={p}><PlatformIcon platform={p} />{PLATFORMS[p] ?? p}</ToggleGroupItem>)}
          </ToggleGroup>
        )}
        {items.length > 0 && (
          <span className="testing-progress inline-flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${Math.round((checked / items.length) * 100)}%` }} /></span>
            {checked} of {plural(items.length, "change")} checked
          </span>
        )}
      </div>
      <p className="production-since flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>Since the production release:</span>
        {cuts.map(({ platform: p, cut }) => (
          <span key={p} className="inline-flex items-center gap-1"><PlatformChip platform={p} />
            {cut ? <span>{cut.version} <span className="text-xs">(built {time(cut.at)})</span></span> : <span>not released yet, last {UNRELEASED_DAYS} days</span>}</span>
        ))}
      </p>
      {!groups.length ? (
        <Empty className="border"><EmptyHeader><EmptyTitle>Nothing to test</EmptyTitle>
          <EmptyDescription>Every change with something to check is already in production{platform === "all" ? "" : ` on ${PLATFORMS[platform] ?? platform}`}.</EmptyDescription></EmptyHeader></Empty>
      ) : groups.map((g) => (
        <section key={g.build?.id ?? "none"} data-build={g.build ? buildLabel(g.build) : "none"} className="test-group">
          <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
            {g.build ? <Package className="size-4 text-muted-foreground" /> : <FlaskConical className="size-4 text-muted-foreground" />}
            {g.build ? <>In {buildLabel(g.build)} <PlatformChip platform={g.build.platform} /><span className="font-normal text-muted-foreground">{time(g.build.created)}</span></> : "Not in a build yet"}
            <span className="font-normal text-muted-foreground">· {g.items.filter((i) => i.change.marked).length} of {g.items.length} checked</span>
          </h3>
          <ul className="grid gap-2">{g.items.map((item) => <TestRow key={item.change.id} item={item} />)}</ul>
        </section>
      ))}
    </div>
  )
}
