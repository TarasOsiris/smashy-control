import { CircleAlert, FlaskConical, FolderGit2, Globe, Package, Pencil, Plus, RefreshCw, ScrollText, Star, Users } from "lucide-react"
import { LOG_VIEWS, PLATFORM_ORDER, PLATFORMS, liveVersion, releaseLines, staleImports, timeline, type App, type AppsData, type LogView } from "@/lib/applog"
import { relative } from "@/lib/format"
import { useAnalytics, useAppsData, useCustomers, useRefreshAll } from "@/lib/queries"
import { href, navigate, useRoute } from "@/lib/router"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppIcon } from "@/components/app-icon"
import { AppStoreLogo, GooglePlayLogo } from "@/components/store-logos"
import { PlatformChip } from "@/components/chips"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { AppFormDialog } from "./app-form"
import { isPaying } from "@/lib/customers"
import { CustomersTab } from "./customers"
import { DailyLog, LogToolbar } from "./log"
import { KpiStrip, TestingTab, VersionsTab } from "./versions"
import { testingQueue } from "@/lib/versions"
import { ratingsFor } from "@/lib/insights"
import { useReviews } from "@/lib/queries"
import { ReviewsTab, useLowReviews } from "./reviews"
import { useState } from "react"

function RefreshButton() {
  const refresh = useRefreshAll(), toast = useToast(), [busy, setBusy] = useState(false)
  return (
    <Button variant="outline" size="icon" aria-label="Refresh" title="Refresh" disabled={busy} onClick={async () => { setBusy(true); try { await refresh(); toast("Refreshed.") } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) } }}>
      <RefreshCw className={cn(busy && "animate-spin")} />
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
  const { fullAccess } = useSession()
  const keys = PLATFORM_ORDER.filter((k) => data.apps.some((a) => a.platformKeys.includes(k)))
  const { platform, view, set } = useLogParams(keys)
  const apps = data.apps.filter((a) => platform === "all" || a.platformKeys.includes(platform)), ids = new Set(apps.map((a) => a.id)), analytics = useAnalytics().data
  return (
    <>
      <PageHeader title="Apps" actions={<><RefreshButton />{fullAccess && <AppFormDialog trigger={<Button aria-label="Add app"><Plus /><span className="hidden sm:inline">Add app</span></Button>} />}</>} />
      <nav aria-label="Apps" className="mb-6 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pb-0">{apps.map((a) => <AppCard key={a.id} app={a} data={data} />)}</nav>
      <LogToolbar platforms={keys} platform={platform} view={view} onPlatform={(p) => set({ platform: p })} onView={(v) => set({ show: v })} />
      <DailyLog key={`${platform}-${view}`} items={timeline(data, ids, platform, view, analytics)} data={data} perApp view={view} platform={platform} appIds={ids} analytics={analytics} />
    </>
  )
}

/** One line per platform (or group of identical platforms): live version, what is next and test builds. */
function Releases({ app, data }: { app: App; data: AppsData }) {
  const lines = releaseLines(data, app)
  const tint: Record<string, string> = { pending: "text-amber-700 dark:text-amber-300", bad: "text-destructive", ready: "text-sky-700 dark:text-sky-300", live: "text-emerald-700 dark:text-emerald-300", neutral: "text-muted-foreground" }
  return (
    <div className="release-lines mb-5 divide-y rounded-lg border text-sm">
      {lines.map(({ platforms, facts }) => (
        <div key={platforms.join()} data-platforms={platforms.join(",")} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2">
          <span className="flex w-28 shrink-0 gap-1">{platforms.map((p) => <PlatformChip key={p} platform={p} />)}</span>
          {facts.length ? facts.map((f) => (
            <span key={f.label} className="whitespace-nowrap">
              <span className="text-muted-foreground">{f.label}</span> <b className="font-semibold tabular-nums">{f.version || "—"}</b>
              {f.build && <span className="text-muted-foreground tabular-nums"> ({f.build})</span>}
              {f.note && <span className={cn("ml-1.5", tint[f.tone])}>{f.note}</span>}
            </span>
          )) : <span className="text-muted-foreground">{platforms.includes("android") ? (app.playPackage ? "Waiting for Google Play." : "Add the Play package in the app's settings.") : app.ascId || app.appcast ? "Waiting for the next store import." : "Add the App Store ID or an appcast in the app's settings."}</span>}
        </div>
      ))}
    </div>
  )
}

function LinkButton({ url, label, icon, text }: { url: string; label: string; icon: React.ReactNode; text?: string }) {
  const button = <Button asChild variant="outline" size={text ? "sm" : "icon-sm"}><a href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>{icon}{text}</a></Button>
  return text ? button : <Tooltip><TooltipTrigger asChild>{button}</TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
}

function AppDetail({ app, data }: { app: App; data: AppsData }) {
  const { fullAccess } = useSession(), { params } = useRoute()
  const { platform, view, set } = useLogParams(app.platformKeys), ids = new Set([app.id]), analytics = useAnalytics().data
  // Everyone sees the log, versions and the testing queue; only the owner and admins see the app's customers.
  const asked = params.get("tab") ?? "log"
  const tab = asked === "versions" || asked === "testing" || asked === "reviews" || (fullAccess && asked === "customers") ? asked : "log"
  const waiting = testingQueue(data, app).filter((i) => !i.change.marked).length, low = useLowReviews(app), ratings = ratingsFor(useReviews(app.id).data, app.id)
  const customers = useCustomers(app.id, fullAccess).data?.customers
  const paying = customers?.filter(isPaying).length
  const actions = (
    <>
      {app.website && <LinkButton url={app.website} label="Website" icon={<Globe />} />}
      {app.appStore && <LinkButton url={app.appStore} label="App Store" icon={<AppStoreLogo />} />}
      {app.playStore && <LinkButton url={app.playStore} label="Google Play" icon={<GooglePlayLogo />} />}
      {app.repos.map((r) => <LinkButton key={r} url={`https://github.com/${r}`} label={r} icon={<FolderGit2 />} text={r.split("/")[1]} />)}
      {fullAccess && <AppFormDialog app={app} trigger={<Button variant="outline" size="icon-sm" aria-label="Edit app"><Pencil /></Button>} />}
    </>
  )
  const log = (
    <>
      <Releases app={app} data={data} />
      <LogToolbar platforms={app.platformKeys} platform={platform} view={view} onPlatform={(p) => set({ platform: p })} onView={(v) => set({ show: v })} />
      <DailyLog key={`${app.id}-${platform}-${view}`} items={timeline(data, ids, platform, view, analytics)} data={data} perApp={false} view={view} platform={platform} appIds={ids} analytics={analytics} />
    </>
  )
  return (
    <>
      <PageHeader title={app.name} icon={<AppIcon app={app} className="size-11" />} actions={actions} />
      <KpiStrip app={app} data={data} analytics={analytics} ratings={ratings} />
      <Tabs value={tab} onValueChange={(t) => navigate(href("apps", { app: app.slug, tab: t === "log" ? undefined : t }))} className="gap-4">
        <TabsList variant="line" aria-label={`${app.name} sections`}>
          <TabsTrigger value="log"><ScrollText />Log</TabsTrigger>
          <TabsTrigger value="versions"><Package />Versions</TabsTrigger>
          <TabsTrigger value="testing"><FlaskConical />Testing{waiting > 0 && <span className="text-xs tabular-nums text-muted-foreground">{waiting}</span>}</TabsTrigger>
          <TabsTrigger value="reviews"><Star />Reviews{low > 0 && <span className="text-xs tabular-nums text-destructive" title="1–2 star reviews in the last 30 days">{low}</span>}</TabsTrigger>
          {fullAccess && <TabsTrigger value="customers"><Users />Customers{paying !== undefined && <span className="text-xs tabular-nums text-muted-foreground">{paying}</span>}</TabsTrigger>}
        </TabsList>
        <TabsContent value="log">{log}</TabsContent>
        <TabsContent value="versions"><VersionsTab app={app} data={data} analytics={analytics} /></TabsContent>
        <TabsContent value="testing"><TestingTab app={app} data={data} /></TabsContent>
        <TabsContent value="reviews"><ReviewsTab app={app} /></TabsContent>
        {fullAccess && <TabsContent value="customers"><CustomersTab app={app} /></TabsContent>}
      </Tabs>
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
