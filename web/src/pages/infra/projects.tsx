import { useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowRight, Bell, CircleAlert, CircleCheck, ExternalLink, Layers, LayoutGrid, List, Plus, Search, Star, Terminal, TriangleAlert, type LucideIcon } from "lucide-react"
import { api } from "@/lib/api"
import { number } from "@/lib/format"
import { attention, display, domain, running, useBot, useProjects, type Projects, type Resource } from "@/lib/queries"
import { useSession } from "@/lib/session"
import { href, navigate, setParams, useParam, useRoute } from "@/lib/router"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { ProjectMark, ProjectSheet, StatusBadge } from "./project-sheet"

function AddProject() {
  const { session } = useSession()
  if (!session.coolifyUrl) return null
  return <Button asChild><a href={`${session.coolifyUrl.replace(/\/+$/, "")}/projects`} target="_blank" rel="noopener noreferrer"><Plus /> Add project</a></Button>
}

function usePin() {
  const client = useQueryClient(), toast = useToast()
  return async (r: Resource) => {
    const favorite = !r.meta?.favorite
    try {
      await api(`/api/projects/${r.uuid}/metadata`, { method: "POST", body: { ...r.meta, favorite } })
      client.setQueryData<Projects>(["projects"], (p) => p && { ...p, resources: p.resources.map((x) => (x.uuid === r.uuid ? { ...x, meta: { ...x.meta, favorite: favorite ? 1 : 0 } } : x)) })
      toast(favorite ? "Project pinned." : "Project unpinned.")
    } catch (e) { toast((e as Error).message, true) }
  }
}

function IconLink({ label, children, ...props }: { label: string; children: React.ReactNode } & React.ComponentProps<typeof Button>) {
  return <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={label} {...props}>{children}</Button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
}

export function ProjectTable({ items, open }: { items: Resource[]; open: (uuid: string, tab?: string) => void }) {
  const pin = usePin()
  if (!items.length) return <Empty className="border"><EmptyHeader><EmptyTitle>No projects match</EmptyTitle><EmptyDescription>Try a different search or filter.</EmptyDescription></EmptyHeader></Empty>
  return (
    <Card className="py-0"><Table>
      <TableHeader><TableRow><TableHead>Project</TableHead><TableHead>Status</TableHead><TableHead className="hidden md:table-cell">Environment</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
      <TableBody>{items.map((r) => (
        <TableRow key={r.uuid} className="resource-row cursor-pointer" data-project={r.uuid} onClick={() => open(r.uuid)}>
          <TableCell><div className="flex items-center gap-3"><ProjectMark r={r} /><div className="min-w-0"><div className="truncate font-medium">{display(r)}</div><div className="truncate text-xs text-muted-foreground">{domain(r)}</div></div></div></TableCell>
          <TableCell><StatusBadge r={r} /></TableCell>
          <TableCell className="hidden text-sm md:table-cell">{r.project} <span className="text-muted-foreground">/ {r.environment}</span></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end gap-0.5">
              <IconLink label={r.meta?.favorite ? `Unpin ${display(r)}` : `Pin ${display(r)}`} aria-pressed={!!r.meta?.favorite} onClick={() => pin(r)}><Star className={cn(r.meta?.favorite && "fill-amber-400 text-amber-500")} /></IconLink>
              <IconLink label={`Logs for ${display(r)}`} onClick={() => open(r.uuid, "logs")}><Terminal /></IconLink>
              {r.url && <IconLink label={`Open ${display(r)}`} asChild><a href={r.url} target="_blank" rel="noopener noreferrer"><ExternalLink /></a></IconLink>}
              <IconLink label={`Manage ${display(r)}`} onClick={() => open(r.uuid)}><ArrowRight /></IconLink>
            </div>
          </TableCell>
        </TableRow>
      ))}</TableBody>
    </Table></Card>
  )
}

function useSheet(page: string) {
  const { params } = useRoute()
  const openUuid = params.get("open"), tab = params.get("tab") ?? "overview"
  const set = (uuid: string | null, nextTab?: string) => {
    const p = new URLSearchParams(params)
    // A different project (or none) starts on its own log view.
    if (uuid !== openUuid) { p.delete("container"); p.delete("grep") }
    if (uuid) { p.set("open", uuid); if (nextTab && nextTab !== "overview") p.set("tab", nextTab); else p.delete("tab") } else { p.delete("open"); p.delete("tab") }
    navigate(`#${page}${p.size ? `?${p}` : ""}`, true)
  }
  return { openUuid, tab, set }
}

function Loading() { return <div aria-busy="true" className="grid gap-4"><Skeleton className="h-8 w-48" /><div className="grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div><Skeleton className="h-72 rounded-xl" /></div> }
function Unavailable({ title, error }: { title: string; error: Error }) {
  return <><PageHeader title={title} /><Alert variant="destructive"><CircleAlert /><AlertDescription>Coolify is unavailable. {error.message}</AlertDescription></Alert></>
}

function Stat({ label, value, foot, href: link, icon: Icon, tone }: { label: string; value: React.ReactNode; foot: string; href?: string; icon: LucideIcon; tone?: string }) {
  const body = <Card className="gap-1 p-4 transition-colors hover:border-foreground/20"><span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon className={cn("size-4 shrink-0", tone)} aria-hidden />{label}</span><span className="text-2xl font-semibold tabular-nums">{value}</span><span className="text-xs text-muted-foreground">{foot}</span></Card>
  return link ? <a href={link}>{body}</a> : body
}

export function Overview() {
  const projects = useProjects(30000), bot = useBot(), sheet = useSheet("overview")
  if (!projects.data) return projects.error ? <Unavailable title="Overview" error={projects.error} /> : <Loading />
  const all = projects.data.resources, needs = all.filter(attention), botResource = all.find((r) => r.bot), b = bot.data
  return (
    <>
      <PageHeader title="Overview" actions={<AddProject />} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Layers} label="Projects" value={all.length} foot={`${projects.data.groups.length} Coolify groups`} href="#projects" />
        <Stat icon={CircleCheck} tone="text-emerald-600 dark:text-emerald-400" label="Running" value={all.filter(running).length} foot="In Coolify" href={href("projects", { status: "running" })} />
        <Stat icon={TriangleAlert} tone={needs.length ? "text-amber-600 dark:text-amber-400" : undefined} label="Needs attention" value={needs.length} foot={needs.length ? "Stopped or unhealthy" : "All running"} href={href("projects", { status: "attention" })} />
        <Stat icon={Bell} label="Bot subscribers" value={b ? number(b.stats.subscribedChats) : "—"} foot={b ? `${number(b.stats.subscriptions)} player subscriptions` : "Bot unavailable"} href="#tennis" />
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Table Tennis Bot</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            {botResource ? <div className="flex items-center gap-3"><ProjectMark r={botResource} /><StatusBadge r={botResource} /></div> : <p className="text-sm text-muted-foreground">Bot not found in Coolify.</p>}
            <div className="grid grid-cols-3 gap-3 text-center">{[["Chats", b?.stats.chats], ["Active · 7 days", b?.stats.active7d], ["Pending claims", b?.stats.pendingClaims]].map(([l, v]) => <div key={l as string}><div className="text-xl font-semibold tabular-nums">{v == null ? "—" : number(v)}</div><div className="text-xs text-muted-foreground">{l}</div></div>)}</div>
            <Button asChild size="sm" className="justify-self-start"><a href="#tennis">Manage bot <ArrowRight /></a></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Needs attention</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            {needs.length ? needs.slice(0, 4).map((r) => (
              <button key={r.uuid} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-left hover:bg-muted/50" onClick={() => sheet.set(r.uuid)}>
                <CircleAlert className="size-4 text-destructive" /><span className="min-w-0"><span className="block truncate font-medium">{display(r)}</span><span className="text-xs text-muted-foreground">{r.status} · {r.project}</span></span>
              </button>
            )) : <p className="text-sm text-muted-foreground">Looking good: nothing stopped or unhealthy.</p>}
          </CardContent>
        </Card>
      </div>
      <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Projects</h2><a href="#projects" className="text-sm text-muted-foreground hover:text-foreground">View all</a></div>
      <ProjectTable items={[...all].sort((a, c) => (c.meta?.favorite || 0) - (a.meta?.favorite || 0)).slice(0, 5)} open={sheet.set} />
      <ProjectSheet r={all.find((r) => r.uuid === sheet.openUuid)} tab={sheet.tab} onTab={(t) => sheet.set(sheet.openUuid, t)} onClose={() => sheet.set(null)} />
    </>
  )
}

function storedView() { try { return localStorage.getItem("project-view") === "grid" ? "grid" : "list" } catch { return "list" } }

export function ProjectsPage() {
  const projects = useProjects(), { params } = useRoute(), sheet = useSheet("projects"), pin = usePin()
  // Without a view in the address this browser's last choice applies; choosing one always writes it, so a link shows the same view.
  const [view] = useParam<"list" | "grid">("view", storedView(), ["list", "grid"]), setView = (v: "list" | "grid") => setParams({ view: v })
  const query = params.get("q") ?? "", group = params.get("group") ?? "all", status = ["running", "attention"].includes(params.get("status") ?? "") ? params.get("status")! : "all"
  const pinned = params.get("pinned") === "1", sort = ["name", "status"].includes(params.get("sort") ?? "") ? params.get("sort")! : "pinned"
  const setFilter = (key: string, value: string | null) => {
    const p = new URLSearchParams(params)
    if (!value || value === "all" || (key === "sort" && value === "pinned")) p.delete(key); else p.set(key, value)
    navigate(`#projects${p.size ? `?${p}` : ""}`, true)
  }
  const items = useMemo(() => {
    const all = projects.data?.resources ?? [], q = query.trim().toLowerCase()
    return all.filter((r) => (!q || [display(r), r.name, r.url, r.description, r.project, r.meta?.note].join(" ").toLowerCase().includes(q)) && (group === "all" || r.project === group) && (status === "all" || (status === "running" ? running(r) : attention(r))) && (!pinned || r.meta?.favorite))
      .sort((a, b) => {
        if (sort === "pinned") { const d = (b.meta?.favorite || 0) - (a.meta?.favorite || 0); if (d) return d }
        if (sort === "status") { const d = Number(attention(b)) - Number(attention(a)); if (d) return d }
        return display(a).localeCompare(display(b), undefined, { sensitivity: "base", numeric: true })
      })
  }, [projects.data, query, group, status, pinned, sort])
  if (!projects.data) return projects.error ? <Unavailable title="All projects" error={projects.error} /> : <Loading />
  if (projects.data.configured === false) return <>
    <PageHeader title="All projects" />
    <Empty className="border"><EmptyHeader><EmptyTitle>Connect Coolify</EmptyTitle><EmptyDescription>
      Set <code>COOLIFY_API_URL</code> and <code>COOLIFY_API_TOKEN</code> on the server to see your projects. <a href="https://github.com/TarasOsiris/smashy-control#optional-connections" target="_blank" rel="noopener noreferrer">Connection settings</a>
    </EmptyDescription></EmptyHeader></Empty>
  </>
  const active = !!query || group !== "all" || status !== "all" || pinned
  return (
    <>
      <PageHeader title="All projects" actions={<AddProject />} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="search" type="search" aria-label="Search projects" placeholder="Name, domain or notes…" className="pl-8" value={query} onChange={(e) => setFilter("q", e.target.value)} />
        </div>
        <Select value={group} onValueChange={(v) => setFilter("group", v)}><SelectTrigger className="w-40" aria-label="Group"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All groups</SelectItem>{projects.data.groups.map((g) => <SelectItem key={g.uuid} value={g.name}>{g.name}</SelectItem>)}</SelectContent></Select>
        <Select value={status} onValueChange={(v) => setFilter("status", v)}><SelectTrigger id="status-filter" className="w-40" aria-label="Status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="running">Running</SelectItem><SelectItem value="attention">Needs attention</SelectItem></SelectContent></Select>
        <Select value={sort} onValueChange={(v) => setFilter("sort", v)}><SelectTrigger className="w-40" aria-label="Sort by"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pinned">Pinned first</SelectItem><SelectItem value="name">Name A–Z</SelectItem><SelectItem value="status">Needs attention</SelectItem></SelectContent></Select>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-3"><span role="status" className="text-muted-foreground">{items.length} of {projects.data.resources.length} projects</span>{active && <Button variant="link" size="sm" className="h-auto p-0" onClick={() => navigate("#projects", true)}>Clear filters</Button>}</div>
        <div className="flex items-center gap-2">
          <Button variant={pinned ? "default" : "outline"} size="sm" aria-pressed={pinned} onClick={() => setFilter("pinned", pinned ? null : "1")}><Star /> Pinned</Button>
          <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => { if (!v) return; setView(v as "list" | "grid"); try { localStorage.setItem("project-view", v) } catch { /* storage unavailable */ } }} aria-label="Project view">
            <ToggleGroupItem value="list" aria-label="List"><List /></ToggleGroupItem><ToggleGroupItem value="grid" aria-label="Grid"><LayoutGrid /></ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
      {view === "grid" && items.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((r) => (
          <Card key={r.uuid} className="resource-card cursor-pointer gap-3 p-4 hover:border-foreground/20" onClick={() => sheet.set(r.uuid)}>
            <div className="flex items-start justify-between"><ProjectMark r={r} /><Button variant="ghost" size="icon-sm" aria-label={r.meta?.favorite ? "Unpin" : "Pin"} onClick={(e) => { e.stopPropagation(); void pin(r) }}><Star className={cn(r.meta?.favorite && "fill-amber-400 text-amber-500")} /></Button></div>
            <div><div className="font-medium">{display(r)}</div><div className="text-xs text-muted-foreground">{domain(r)}</div></div>
            <div className="flex items-center justify-between"><StatusBadge r={r} /><span className="text-xs text-muted-foreground">{r.project} / {r.environment}</span></div>
          </Card>
        ))}</div>
      ) : <ProjectTable items={items} open={sheet.set} />}
      <ProjectSheet r={projects.data.resources.find((r) => r.uuid === sheet.openUuid)} tab={sheet.tab} onTab={(t) => sheet.set(sheet.openUuid, t)} onClose={() => sheet.set(null)} />
    </>
  )
}
