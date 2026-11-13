import { Apple, CircleAlert, FolderGit2, Globe, Pencil, Play, Plus, RefreshCw } from "lucide-react"
import { LOG_VIEWS, PLATFORM_ORDER, PLATFORMS, isProduction, liveVersion, platformRows, staleImports, statusLabel, statusTone, timeline, type App, type AppsData, type LogView } from "@/lib/applog"
import { relative } from "@/lib/format"
import { useAppsData, useRefreshAll } from "@/lib/queries"
import { href, navigate, useRoute } from "@/lib/router"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppIcon } from "@/components/app-icon"
import { PlatformChip, StatusPill } from "@/components/chips"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { AppFormDialog } from "./app-form"
import { DailyLog, LogToolbar } from "./log"
import { useState } from "react"

function RefreshButton() {
  const refresh = useRefreshAll(), toast = useToast(), [busy, setBusy] = useState(false)
  return (
    <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await refresh(); toast("Refreshed.") } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) } }}>
      <RefreshCw className={cn(busy && "animate-spin")} /> Refresh
    </Button>
  )
}

function StaleWarning({ data, error }: { data?: AppsData; error?: Error | null }) {
  const late = staleImports(data?.imports)
  return (
    <>
      {error && data && <Alert variant="destructive" className="mb-4"><CircleAlert /><AlertDescription>Couldn’t refresh. Showing the last loaded log. {error.message}</AlertDescription></Alert>}
      {late.length > 0 && (
        <Alert variant="destructive" className="mb-4"><CircleAlert />
          <AlertDescription>No new {late.map((l) => l.label).join(", ")} since {relative(Math.min(...late.map((l) => l.at)))}. The host import may have stopped.</AlertDescription>
        </Alert>
      )}
    </>
  )
}

function useLogParams(keys: string[]) {
  const { params } = useRoute()
  const raw = params.get("platform") ?? "all"
  const platform = raw === "all" || keys.includes(raw) ? raw : "all"
  const show = params.get("show")
  const view: LogView = LOG_VIEWS.includes(show as LogView) ? (show as LogView) : "all"
  const set = (next: { platform?: string; show?: LogView }) => {
    const p = new URLSearchParams(params)
    const nextPlatform = next.platform ?? platform, nextView = next.show ?? view
    if (nextPlatform === "all") p.delete("platform"); else p.set("platform", nextPlatform)
    if (nextView === "all") p.delete("show"); else p.set("show", nextView)
    navigate(`#apps${p.size ? `?${p}` : ""}`, true)
  }
  return { platform, view, set }
}

/** One compact pill per app: icon, name and the live version on each platform. */
function AppCard({ app, data }: { app: App; data: AppsData }) {
  return (
    <a href={href("apps", { app: app.slug })} className="app-card flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg border bg-card py-1.5 pr-3 pl-1.5 transition-colors hover:border-foreground/20 hover:bg-muted/40">
      <AppIcon app={app} className="size-8 rounded-md text-[9px]" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium leading-tight">{app.name}</span>
        <span className="live-versions mt-0.5 flex flex-wrap gap-x-2 text-[11px] leading-tight text-muted-foreground">
          {app.platformKeys.map((k) => {
            const live = liveVersion(data, app, k)
            return <span key={k} className="whitespace-nowrap">{PLATFORMS[k]} <span className={cn("tabular-nums", live && "font-medium text-foreground")}>{live?.version ?? "—"}</span></span>
          })}
        </span>
      </span>
    </a>
  )
}

function Dashboard({ data }: { data: AppsData }) {
  const { isOwner } = useSession()
  const keys = PLATFORM_ORDER.filter((k) => data.apps.some((a) => a.platformKeys.includes(k)))
  const { platform, view, set } = useLogParams(keys)
  const apps = data.apps.filter((a) => platform === "all" || a.platformKeys.includes(platform)), ids = new Set(apps.map((a) => a.id))
  return (
    <>
      <PageHeader title="Apps" actions={<><RefreshButton />{isOwner && <AppFormDialog trigger={<Button><Plus /> Add app</Button>} />}</>} />
      <nav aria-label="Apps" className="mb-6 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pb-0">{apps.map((a) => <AppCard key={a.id} app={a} data={data} />)}</nav>
      <LogToolbar platforms={keys} platform={platform} view={view} onPlatform={(p) => set({ platform: p })} onView={(v) => set({ show: v })} />
      <DailyLog key={`${platform}-${view}`} items={timeline(data, ids, platform, view)} data={data} perApp view={view} platform={platform} appIds={ids} />
    </>
  )
}

function PlatformCard({ app, data, platform, selected, onSelect }: { app: App; data: AppsData; platform: string; selected: boolean; onSelect: () => void }) {
  const rows = platformRows(data, app, platform)
  return (
    <button type="button" data-platform={platform} aria-pressed={selected} onClick={onSelect} className="platform-card text-left">
      <Card className={cn("h-full gap-2 p-4 transition-colors hover:border-foreground/20", selected && "border-primary ring-1 ring-primary")}>
        <span className="self-start"><PlatformChip platform={platform} /></span>
        {rows.length ? rows.map(({ label, release }) => (
          <div key={label} className="flex items-baseline justify-between gap-3 border-t pt-2 text-sm">
            <span className="text-muted-foreground">{label}</span>
            {release ? <span className="flex flex-wrap items-baseline justify-end gap-1.5"><b className="font-semibold">{release.version || "—"}</b>{release.build && <span className="text-muted-foreground">({release.build})</span>}{!isProduction(release) && <StatusPill tone={statusTone(release.status, release)}>{statusLabel(release.status)}</StatusPill>}</span> : <span className="text-muted-foreground">—</span>}
          </div>
        )) : <p className="text-sm text-muted-foreground">{platform === "android" ? (app.playPackage ? "Waiting for Google Play." : "Add the Play package in the app's settings.") : (app.ascId || app.appcast ? "Waiting for the next store import." : "Add the App Store ID or an appcast in the app's settings.")}</p>}
      </Card>
    </button>
  )
}

function LinkButton({ url, label, icon, text }: { url: string; label: string; icon: React.ReactNode; text?: string }) {
  const button = <Button asChild variant="outline" size={text ? "sm" : "icon-sm"}><a href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>{icon}{text}</a></Button>
  return text ? button : <Tooltip><TooltipTrigger asChild>{button}</TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
}

function AppDetail({ app, data }: { app: App; data: AppsData }) {
  const { isOwner } = useSession()
  const { platform, view, set } = useLogParams(app.platformKeys), ids = new Set([app.id])
  const actions = (
    <>
      {app.website && <LinkButton url={app.website} label="Website" icon={<Globe />} />}
      {app.appStore && <LinkButton url={app.appStore} label="App Store" icon={<Apple />} />}
      {app.playStore && <LinkButton url={app.playStore} label="Google Play" icon={<Play />} />}
      {app.repos.map((r) => <LinkButton key={r} url={`https://github.com/${r}`} label={r} icon={<FolderGit2 />} text={r.split("/")[1]} />)}
      {isOwner && <AppFormDialog app={app} trigger={<Button variant="outline" size="icon-sm" aria-label="Edit app"><Pencil /></Button>} />}
    </>
  )
  return (
    <>
      <PageHeader title={app.name} icon={<AppIcon app={app} className="size-11" />} actions={actions} />
      <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {app.platformKeys.map((k) => <PlatformCard key={k} app={app} data={data} platform={k} selected={platform === k} onSelect={() => set({ platform: platform === k ? "all" : k })} />)}
      </div>
      <LogToolbar platforms={app.platformKeys} platform={platform} view={view} onPlatform={(p) => set({ platform: p })} onView={(v) => set({ show: v })} />
      <DailyLog key={`${app.id}-${platform}-${view}`} items={timeline(data, ids, platform, view)} data={data} perApp={false} view={view} platform={platform} appIds={ids} />
    </>
  )
}

export function AppsPage() {
  const { params } = useRoute(), query = useAppsData()
  const slug = params.get("app")
  if (!query.data) {
    if (query.error) return <><PageHeader title="Apps" actions={<RefreshButton />} /><Alert variant="destructive"><CircleAlert /><AlertDescription>{query.error.message}</AlertDescription></Alert></>
    return (
      <div aria-busy="true"><Skeleton className="mb-6 h-8 w-40" /><div className="mb-6 flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-56 rounded-lg" />)}</div><Skeleton className="h-64 rounded-xl" /></div>
    )
  }
  const app = slug ? query.data.apps.find((a) => a.slug === slug) : undefined
  return (
    <>
      <StaleWarning data={query.data} error={query.error} />
      {slug && !app ? <PageHeader title="App not found" actions={<Button asChild variant="outline"><a href="#apps">All apps</a></Button>} /> : app ? <AppDetail app={app} data={query.data} /> : <Dashboard data={query.data} />}
    </>
  )
}
