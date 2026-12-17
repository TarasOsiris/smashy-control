import { CalendarDays, ChartColumn, CircleAlert, FlaskConical, FolderGit2, Globe, Megaphone, Package, Pencil, Plus, ScrollText, Star, TrendingUp, Users } from "lucide-react"
import { LOG_VIEWS, PLATFORM_ORDER, releaseLines, staleImports, timeline, type App, type AppsData, type LogView } from "@/lib/applog"
import { relative } from "@/lib/format"
import { useAds, useAnalytics, useAppsData, useAsoOverview, useCustomerSummary, useCustomers, useReviews, useWebsiteOverview } from "@/lib/queries"
import { href, navigate, useRoute } from "@/lib/router"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppIcon } from "@/components/app-icon"
import { AppStoreLogo, GooglePlayLogo } from "@/components/store-logos"
import { PlatformChip } from "@/components/chips"
import { PageHeader } from "@/components/page-header"
import { AppFormDialog } from "./app-form"
import { isPaying, overview } from "@/lib/customers"
import { UpcomingSubscriptions } from "./upcoming"
import { CustomersTab } from "./customers"
import { DailyLog, LogToolbar } from "./log"
import { NeedsAttention, Portfolio } from "./portfolio"
import { appSummaries, attention } from "@/lib/portfolio"
import { KpiStrip, TestingTab, VersionsTab } from "./versions"
import { testingQueue } from "@/lib/versions"
import { ratingsFor } from "@/lib/insights"
import { ReviewsTab, useLowReviews } from "./reviews"
import { WebsiteTab } from "./website"
import { AsoTab } from "./aso"
import { AdsTab } from "./ads"
import { AnalyticsTab } from "./analytics"
import { useMemo } from "react"

function StaleWarning({ data, error }: { data?: AppsData; error?: Error | null }) {
  const { session } = useSession()
  const late = session.manualImports ? [] : staleImports(data?.imports)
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

function EmptyPortfolio() {
  const { fullAccess } = useSession()
  return <>
    <PageHeader title="Apps" />
    <Empty className="min-h-64 border">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Package /></EmptyMedia>
        <EmptyTitle>{fullAccess ? "Add your first app" : "No apps yet"}</EmptyTitle>
        <EmptyDescription>{fullAccess ? "Start with a name and platform. Link a GitHub repository or store when you’re ready to import its history." : "Apps will appear here when an owner or administrator adds them."}</EmptyDescription>
      </EmptyHeader>
      {fullAccess && <EmptyContent><AppFormDialog trigger={<Button><Plus /> Add app</Button>} /></EmptyContent>}
    </Empty>
  </>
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

function Dashboard({ data }: { data: AppsData }) {
  const { fullAccess } = useSession()
  const keys = PLATFORM_ORDER.filter((k) => data.apps.some((a) => a.platformKeys.includes(k)))
  const { platform, view, set } = useLogParams(keys)
  const apps = data.apps.filter((a) => platform === "all" || a.platformKeys.includes(platform)), ids = new Set(apps.map((a) => a.id)), analytics = useAnalytics().data
  // Customers at risk are the owner's and admins' only: members never ask, so `risk` stays undefined for them.
  const reviews = useReviews().data, website = useWebsiteOverview().data, customerSummary = useCustomerSummary(fullAccess), risk = customerSummary.data?.apps
  // Every app's figures, once per data change: the attention list reads them for all apps, the table for the filtered ones.
  const summaries = useMemo(() => appSummaries(data, data.apps, analytics, reviews, fullAccess ? risk ?? [] : undefined, Date.now(), website), [data, analytics, reviews, risk, fullAccess, website])
  const items = useMemo(() => attention(data, summaries, analytics, reviews?.reviews), [data, summaries, analytics, reviews])
  return (
    <>
      <PageHeader title="Apps" actions={fullAccess && <AppFormDialog trigger={<Button aria-label="Add app"><Plus /><span className="hidden sm:inline">Add app</span></Button>} />} />
      <NeedsAttention items={items} apps={data.apps} canSnooze={fullAccess} />
      <nav aria-label="Apps"><Portfolio data={data} rows={summaries.filter((s) => ids.has(s.app.id))} showRisk={fullAccess} /></nav>
      {fullAccess && <UpcomingSubscriptions summaries={risk} apps={apps} platform={platform} error={customerSummary.error} />}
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
  const { fullAccess, session } = useSession(), { params } = useRoute()
  const { platform, view, set } = useLogParams(app.platformKeys), ids = new Set([app.id]), analytics = useAnalytics().data
  // Everyone sees the log, versions and the testing queue; only the owner and admins see the app's customers.
  const asked = params.get("tab") ?? "log"
  const tab = asked === "versions" || asked === "testing" || asked === "reviews" || asked === "website" || asked === "aso" || (fullAccess && (asked === "analytics" || asked === "customers" || asked === "usage" || asked === "ads")) ? asked : "log"
  // The Apple Ads tab shows for apps that have campaigns (or when a link asks for it).
  const ads = useAds(app.id, fullAccess, 30).data, hasAds = !!ads?.since || !!ads?.campaigns?.length || tab === "ads"
  const runningAds = ads?.campaigns?.filter((c) => c.status === "RUNNING").length
  const reviews = useReviews(app.id).data
  const website = useWebsiteOverview().data?.apps?.find((w) => w.appId === app.id)
  // Recommendations in the first market's latest Pumf.it report, for the ASO tab's label.
  const advice = useAsoOverview().data?.apps?.find((a) => a.appId === app.id)?.markets?.[0]?.recommendations
  const waiting = testingQueue(data, app).filter((i) => !i.change.marked).length, low = useLowReviews(app), ratings = ratingsFor(reviews, app.id)
  const customers = useCustomers(app.id, fullAccess).data?.customers
  const paying = customers?.filter(isPaying).length
  const risk = useMemo(() => (customers?.length ? overview(customers) : undefined), [customers])
  const hasSource = app.repos.length > 0 || app.ascId || app.playPackage || app.appcast
  const hasHistory = data.changes.some((change) => change.appId === app.id) || data.releases.some((release) => release.appId === app.id)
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
      {fullAccess && session.manualImports && hasSource && !hasHistory && (
        <Alert className="mb-4"><FolderGit2 /><AlertDescription>
          <span>Run <code>python3 scripts/maintenance.py sync-apps</code> on the Docker host to import commits and releases.</span>
          <a className="underline underline-offset-4" href="https://github.com/TarasOsiris/smashy-control#import-app-data" target="_blank" rel="noopener noreferrer">App import setup</a>
        </AlertDescription></Alert>
      )}
      <KpiStrip app={app} data={data} analytics={analytics} ratings={ratings} extras={{ reviews: reviews?.reviews?.filter((r) => r.appId === app.id), risk, website }} />
      <Tabs value={tab} onValueChange={(t) => navigate(href("apps", { app: app.slug, tab: t === "log" ? undefined : t }))} className="gap-4">
        <TabsList variant="line" aria-label={`${app.name} sections`}>
          <TabsTrigger value="log"><ScrollText />Log</TabsTrigger>
          {fullAccess && <TabsTrigger value="analytics"><ChartColumn />Analytics</TabsTrigger>}
          <TabsTrigger value="versions"><Package />Versions</TabsTrigger>
          <TabsTrigger value="testing"><FlaskConical />Testing{waiting > 0 && <span className="text-xs tabular-nums text-muted-foreground">{waiting}</span>}</TabsTrigger>
          <TabsTrigger value="reviews"><Star />Reviews{low > 0 && <span className="text-xs tabular-nums text-destructive" title="1–2 star reviews in the last 30 days">{low}</span>}</TabsTrigger>
          <TabsTrigger value="website"><Globe />Website</TabsTrigger>
          <TabsTrigger value="aso"><TrendingUp />ASO{!!advice && <span className="text-xs tabular-nums text-muted-foreground" title="Recommendations in the latest Pumf.it report">{advice}</span>}</TabsTrigger>
          {fullAccess && <TabsTrigger value="customers"><Users />Customers{paying !== undefined && <span className="text-xs tabular-nums text-muted-foreground">{paying}</span>}</TabsTrigger>}
          {fullAccess && <TabsTrigger value="usage"><CalendarDays />Paid usage</TabsTrigger>}
          {fullAccess && hasAds && <TabsTrigger value="ads"><Megaphone />Apple Ads{!!runningAds && <span className="text-xs tabular-nums text-muted-foreground" title="Campaigns running now">{runningAds}</span>}</TabsTrigger>}
        </TabsList>
        <TabsContent value="log">{log}</TabsContent>
        {fullAccess && <TabsContent value="analytics"><AnalyticsTab key={app.id} app={app} /></TabsContent>}
        <TabsContent value="versions"><VersionsTab app={app} data={data} analytics={analytics} /></TabsContent>
        <TabsContent value="testing"><TestingTab app={app} data={data} /></TabsContent>
        <TabsContent value="reviews"><ReviewsTab app={app} /></TabsContent>
        <TabsContent value="website"><WebsiteTab app={app} /></TabsContent>
        <TabsContent value="aso"><AsoTab app={app} /></TabsContent>
        {fullAccess && <TabsContent value="customers"><CustomersTab app={app} /></TabsContent>}
        {fullAccess && <TabsContent value="usage"><CustomersTab key={app.id} app={app} /></TabsContent>}
        {fullAccess && <TabsContent value="ads"><AdsTab key={app.id} app={app} /></TabsContent>}
      </Tabs>
    </>
  )
}

export function AppsPage() {
  const { params } = useRoute(), query = useAppsData()
  const slug = params.get("app")
  if (!query.data) {
    if (query.error) return <><PageHeader title="Apps" /><Alert variant="destructive"><CircleAlert /><AlertDescription>{query.error.message}</AlertDescription></Alert></>
    return (
      <div aria-busy="true"><Skeleton className="mb-6 h-8 w-40" /><div className="mb-6 flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-56 rounded-lg" />)}</div><Skeleton className="h-64 rounded-xl" /></div>
    )
  }
  const app = slug ? query.data.apps.find((a) => a.slug === slug) : undefined
  return (
    <>
      <StaleWarning data={query.data} error={query.error} />
      {slug && !app ? <PageHeader title="App not found" actions={<Button asChild variant="outline"><a href="#apps">All apps</a></Button>} /> : app ? <AppDetail app={app} data={query.data} /> : query.data.apps.length ? <Dashboard data={query.data} /> : <EmptyPortfolio />}
    </>
  )
}
