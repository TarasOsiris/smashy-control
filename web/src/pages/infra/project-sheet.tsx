import { useEffect, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Copy, ExternalLink, History, LayoutDashboard, Layers, NotebookPen, Play, RefreshCw, Rocket, RotateCcw, SlidersHorizontal, Square, Terminal, Workflow, Wrench } from "lucide-react"
import { api } from "@/lib/api"
import { useParam } from "@/lib/router"
import { number, time } from "@/lib/format"
import { attention, display, running, statusLabel, type Projects, type Resource } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { RefreshButton } from "@/components/refresh-button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useConfirm } from "@/components/confirm"
import { useToast } from "@/components/toaster"
import { PaddleIcon } from "@/components/paddle-icon"

export function StatusBadge({ r }: { r: Resource }) {
  const tone = attention(r) ? "bg-destructive/10 text-destructive ring-destructive/25" : running(r) ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300" : "bg-muted text-muted-foreground ring-border"
  return <span title={r.status} className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tone)}><span className="size-1.5 rounded-full bg-current" />{statusLabel(r)}</span>
}

export function ProjectMark({ r }: { r: Resource }) {
  if (r.bot) return <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted"><PaddleIcon className="size-4" /></span>
  const n = display(r), initials = n.split(/[-\s]+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase()
  const tint = /caption/i.test(n) ? "bg-violet-500/15 text-violet-700 dark:text-violet-300" : /tennis|tracker/i.test(n) ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : /screenshot/i.test(n) ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-foreground"
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-xs font-semibold", tint)}>{initials}</span>
}

type Operation = { id: string; uuid: string; action: string; status: string; detail: string; at: number }
export function OperationsTable({ items, names }: { items?: Operation[]; names: (uuid: string) => string }) {
  if (!items?.length) return <p className="py-6 text-center text-sm text-muted-foreground">No operations yet.</p>
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Project / action</TableHead><TableHead>Result</TableHead><TableHead>Detail</TableHead><TableHead>Requested</TableHead></TableRow></TableHeader>
      <TableBody>{items.map((o) => (
        <TableRow key={o.id}>
          <TableCell><div className="font-medium">{names(o.uuid)}</div><div className="text-xs text-muted-foreground">{o.action}</div></TableCell>
          <TableCell><Badge variant={["failed", "unconfirmed"].includes(o.status) ? "destructive" : "secondary"}>{o.status}</Badge></TableCell>
          <TableCell className="max-w-xs whitespace-normal text-sm">{o.detail}</TableCell>
          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{time(o.at)}</TableCell>
        </TableRow>
      ))}</TableBody>
    </Table>
  )
}

function Controls({ r }: { r: Resource }) {
  const confirm = useConfirm(), toast = useToast(), client = useQueryClient()
  if (!r.canControl) return <p className="text-sm text-muted-foreground">Manage this admin panel directly in Coolify to keep this workspace available.</p>
  const act = (action: "start" | "restart" | "deploy" | "stop") => {
    const label = action === "deploy" ? "Redeploy" : action[0].toUpperCase() + action.slice(1)
    confirm({
      title: `${label} ${display(r)}?`, action: label, destructive: action === "stop",
      description: action === "stop" ? "This takes the project offline until you start it again. Its persistent data is kept." : action === "deploy" ? "Deploys the application from its configured source. It may briefly be unavailable." : "The project may briefly be unavailable. Persistent data is kept.",
      run: async () => { const result = await api<{ message: string }>(`/api/projects/${r.uuid}/actions/${action}`, { method: "POST" }); toast(result.message); void client.invalidateQueries({ queryKey: ["projects"] }) },
    })
  }
  return (
    <div className="flex flex-wrap gap-2">
      {!running(r) ? <Button data-control="start" onClick={() => act("start")}><Play /> Start</Button> : <Button data-control="restart" variant="outline" onClick={() => act("restart")}><RefreshCw /> Restart</Button>}
      {r.type === "application" && <Button data-control="deploy" variant="outline" onClick={() => act("deploy")}><Layers /> Redeploy</Button>}
      {running(r) && <Button data-control="stop" variant="destructive" onClick={() => act("stop")}><Square /> Stop</Button>}
    </div>
  )
}

function Details({ r, onDirty }: { r: Resource; onDirty: (dirty: boolean) => void }) {
  const client = useQueryClient(), toast = useToast()
  const [name, setName] = useState(r.meta?.display_name ?? ""), [note, setNote] = useState(r.meta?.note ?? ""), [busy, setBusy] = useState(false), [error, setError] = useState("")
  const dirty = name !== (r.meta?.display_name ?? "") || note !== (r.meta?.note ?? "")
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("")
    const meta = { display_name: name.trim(), note: note.trim(), favorite: !!r.meta?.favorite }
    try {
      await api(`/api/projects/${r.uuid}/metadata`, { method: "POST", body: meta })
      client.setQueryData<Projects>(["projects"], (p) => p && { ...p, resources: p.resources.map((x) => (x.uuid === r.uuid ? { ...x, meta: { ...meta, favorite: meta.favorite ? 1 : 0 } } : x)) })
      setName(meta.display_name); setNote(meta.note); toast("Project details saved.")
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form id="meta-form" className="grid gap-3" onSubmit={save}>
      <Label className="grid gap-2">Display name<Input name="display_name" maxLength={80} value={name} placeholder={r.name} onChange={(e) => setName(e.target.value)} readOnly={busy} /></Label>
      <Label className="grid gap-2">Notes<Textarea name="note" maxLength={2000} rows={4} value={note} placeholder="Useful links, reminders and context…" onChange={(e) => setNote(e.target.value)} readOnly={busy} /></Label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3"><Button type="submit" disabled={!dirty || busy}>{busy ? "Saving…" : "Save changes"}</Button><span id="save-status" className="text-sm text-muted-foreground">{dirty ? "Unsaved changes" : "All changes saved"}</span></div>
    </form>
  )
}

function Logs({ r }: { r: Resource }) {
  const toast = useToast()
  // The container and the line filter are in the address, so a link opens the same log view.
  const [container, setContainer] = useParam<string>("container", r.containers[0]?.uuid ?? "", r.containers.map((c) => c.uuid)), [filter, setFilter] = useParam<string>("grep", "")
  const logs = useQuery({ queryKey: ["logs", r.uuid, container], queryFn: () => api<{ logs: string }>(`/api/projects/${r.uuid}/logs?container=${encodeURIComponent(container)}`) })
  const all = logs.data?.logs ? logs.data.logs.split("\n") : [], q = filter.trim().toLowerCase(), visible = q ? all.filter((l) => l.toLowerCase().includes(q)) : all
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {r.containers.length > 1 && (
          <Select value={container} onValueChange={setContainer}><SelectTrigger className="w-48" aria-label="Container"><SelectValue /></SelectTrigger>
            <SelectContent>{r.containers.map((c) => <SelectItem key={c.uuid} value={c.uuid}>{c.name}</SelectItem>)}</SelectContent></Select>
        )}
        <Input id="log-search" type="search" placeholder="Filter log lines…" className="max-w-xs flex-1" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <Button variant="outline" size="sm" disabled={logs.isFetching} onClick={() => logs.refetch()}><RefreshCw className={cn(logs.isFetching && "animate-spin")} /> Refresh</Button>
        <Button variant="outline" size="sm" disabled={!visible.length} onClick={async () => { try { await navigator.clipboard.writeText(visible.join("\n")); toast("Visible log lines copied.") } catch { toast("Copy is unavailable. Select the log text to copy it.", true) } }}><Copy /> Copy</Button>
      </div>
      {logs.error && <p role="alert" className="text-sm text-destructive">{logs.error.message}</p>}
      <pre id="logs" tabIndex={0} aria-label="Container log output" className="max-h-[55dvh] overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {logs.isPending ? "Loading recent log lines…" : visible.length ? visible.join("\n") : q ? "No log lines match your filter." : "This container has no log output yet."}
      </pre>
      <p className="text-xs text-muted-foreground">{visible.length} of {all.length} lines · latest 150</p>
    </div>
  )
}

type Module = { modules: { id: string; title: string }[]; module?: { id: string; businessAdmin?: string }; uptime: number | null; samples: number; errors: number; operations: Operation[] }
type History = { history: { commit?: string; status: string; created: string }[]; rollbacks: { commit: string }[] }
function HistoryTab({ r }: { r: Resource }) {
  const confirm = useConfirm(), toast = useToast(), client = useQueryClient()
  const module = useQuery({ queryKey: ["module", r.uuid], queryFn: () => api<Module>(`/api/projects/${r.uuid}/module`), refetchInterval: 10000 })
  const history = useQuery({ queryKey: ["deployments", r.uuid], queryFn: () => api<History>(`/api/projects/${r.uuid}/deployments`) })
  return (
    <div className="grid gap-5">
      <section><h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Workflow className="size-4 text-muted-foreground" />Operations</h3><OperationsTable items={module.data?.operations} names={() => display(r)} /></section>
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Rocket className="size-4 text-muted-foreground" />Coolify deployments</h3>
        {history.data?.history?.length ? (
          <Table><TableHeader><TableRow><TableHead>Commit</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
            <TableBody>{history.data.history.map((d, i) => <TableRow key={i}><TableCell><code>{d.commit?.slice(0, 12)}</code></TableCell><TableCell>{d.status}</TableCell><TableCell>{d.created}</TableCell></TableRow>)}</TableBody></Table>
        ) : <p className="text-sm text-muted-foreground">{history.error?.message ?? "Compose services expose runtime status rather than application deployments."}</p>}
      </section>
      {!!history.data?.rollbacks?.length && (
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><RotateCcw className="size-4 text-muted-foreground" />Rollback images</h3>
          <div className="grid gap-2">{history.data.rollbacks.map((b) => (
            <div key={b.commit} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"><code className="text-xs">{b.commit}</code>
              <Button size="sm" variant="destructive" onClick={() => confirm({ title: "Roll back this application?", description: `Deploy the retained image for ${b.commit}. Current runtime configuration still applies.`, action: "Roll back", destructive: true,
                run: async () => { await api(`/api/projects/${r.uuid}/rollback`, { method: "POST", body: { commit: b.commit } }); toast("Rollback queued."); void client.invalidateQueries({ queryKey: ["module", r.uuid] }) } })}><RotateCcw /> Roll back</Button>
            </div>
          ))}</div>
        </section>
      )}
    </div>
  )
}

function ModuleSection({ r }: { r: Resource }) {
  const toast = useToast()
  const module = useQuery({ queryKey: ["module", r.uuid], queryFn: () => api<Module>(`/api/projects/${r.uuid}/module`) })
  const [type, setType] = useState<string>()
  if (!module.data) return null
  const value = type ?? module.data.module?.id ?? ""
  return (
    <section className="grid gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Wrench className="size-4 text-muted-foreground" />Administration</h3>
      <p className="text-sm text-muted-foreground">{module.data.uptime == null ? "Collecting runtime health history" : `${Number(module.data.uptime).toFixed(1)}% running over 24 hours (${number(module.data.samples)} samples)`} · {number(module.data.errors)} new error lines</p>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={value} onValueChange={setType}><SelectTrigger className="w-48" aria-label="Admin module"><SelectValue placeholder="Module" /></SelectTrigger>
          <SelectContent>{module.data.modules.map((m) => <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>)}</SelectContent></Select>
        <Button size="sm" variant="outline" disabled={!type || type === module.data.module?.id} onClick={async () => { try { await api(`/api/projects/${r.uuid}/module`, { method: "POST", body: { type } }); toast("Project module saved."); void module.refetch() } catch (e) { toast((e as Error).message, true) } }}>Save module</Button>
        {module.data.module?.businessAdmin && <Button size="sm" asChild><a href="#tennis">Open bot administration</a></Button>}
      </div>
    </section>
  )
}

/** Project details in a side sheet; closing with unsaved notes asks first. */
export function ProjectSheet({ r, tab, onTab, onClose }: { r: Resource | undefined; tab: string; onTab: (tab: string) => void; onClose: () => void }) {
  const confirm = useConfirm()
  const [dirty, setDirty] = useState(false)
  useEffect(() => { setDirty(false) }, [r?.uuid])
  const close = () => dirty ? confirm({ title: "Discard unsaved changes?", description: "Your display name or project notes haven’t been saved.", action: "Discard changes", destructive: true, run: async () => { setDirty(false); onClose() } }) : onClose()
  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && close()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {r && (
          <>
            <SheetHeader className="gap-3">
              <SheetTitle className="flex items-center gap-3 text-xl"><ProjectMark r={r} />{display(r)}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap items-center gap-2"><StatusBadge r={r} /><Badge variant="outline">{r.type}</Badge><Badge variant="outline">{r.project} / {r.environment}</Badge></div>
              </SheetDescription>
              <div className="flex flex-wrap gap-2">
                {r.url && <Button asChild variant="outline" size="sm"><a href={r.url} target="_blank" rel="noopener noreferrer">Open site <ExternalLink /></a></Button>}
                {r.dashboard && <Button asChild variant="outline" size="sm"><a href={r.dashboard} target="_blank" rel="noopener noreferrer">Open in Coolify <ExternalLink /></a></Button>}
                {r.bot && <Button asChild size="sm"><a href="#tennis">Manage bot</a></Button>}
                {/* The panel covers the top bar, so it carries its own Refresh. */}
                <RefreshButton />
              </div>
            </SheetHeader>
            <Tabs value={["overview", "logs", "history"].includes(tab) ? tab : "overview"} onValueChange={onTab} className="px-4 pb-6">
              <TabsList><TabsTrigger value="overview"><LayoutDashboard /> Overview</TabsTrigger><TabsTrigger value="logs"><Terminal /> Logs</TabsTrigger><TabsTrigger value="history"><History /> History</TabsTrigger></TabsList>
              <TabsContent value="overview" className="grid gap-6 pt-4">
                {r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}
                <section className="grid gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold"><SlidersHorizontal className="size-4 text-muted-foreground" />Controls</h3><Controls r={r} /></section>
                <section className="grid gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold"><NotebookPen className="size-4 text-muted-foreground" />Details</h3><Details key={r.uuid} r={r} onDirty={setDirty} /></section>
                <ModuleSection r={r} />
              </TabsContent>
              <TabsContent value="logs" className="pt-4"><Logs r={r} /></TabsContent>
              <TabsContent value="history" className="pt-4"><HistoryTab r={r} /></TabsContent>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
