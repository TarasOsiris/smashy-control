import type { Uptime } from "@/lib/insights"
import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Bell, CalendarClock, CircleAlert, Cpu, DatabaseBackup, Download, Globe, HardDrive, HeartPulse, MemoryStick, ShieldCheck, Siren } from "lucide-react"
import { api } from "@/lib/api"
import { number, relative, time } from "@/lib/format"
import { display, useFeature, useProjects } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { OperationsTable } from "./project-sheet"
import { InfraRefresh } from "./projects"

function useNames() {
  const projects = useProjects()
  return (uuid: string) => { const r = projects.data?.resources.find((x) => x.uuid === uuid); return r ? display(r) : uuid }
}
function State({ error }: { error: Error | null }) {
  return error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{error.message}</AlertDescription></Alert> : <Skeleton className="h-64 rounded-xl" />
}

type Operation = { id: string; uuid: string; action: string; status: string; detail: string; at: number }
export function OperationsPage() {
  const ops = useFeature<{ operations: Operation[] }>("operations", 10000), names = useNames()
  return (
    <>
      <PageHeader title="Operations" actions={<InfraRefresh />} />
      {ops.data ? <Card className="py-0"><OperationsTable items={ops.data.operations} names={names} /></Card> : <State error={ops.error} />}
    </>
  )
}

type Sample = { at: number; cpu: number; memory: number; disk: number }
type Monitoring = { uptime?: Uptime[]; metrics: Sample[]; incidents: { detail: string; at: number; resolved: number | null }[]; alerts: boolean; appAlerts: boolean; weeklyDigest: boolean; health: { uuid: string; healthy: number; samples: number }[]; errors: { uuid: string; count: number }[] }

const host = (url: string) => { try { return new URL(url).host } catch { return url } }

function Sparkline({ samples, metric }: { samples: Sample[]; metric: keyof Omit<Sample, "at"> }) {
  if (!samples.length) return <p className="text-sm text-muted-foreground">Waiting for the host collector.</p>
  const points = samples.map((s, i) => `${(i * 480) / Math.max(1, samples.length - 1)},${95 - Number(s[metric]) * 0.85}`).join(" ")
  return (
    <svg viewBox="0 0 480 100" className="h-24 w-full" role="img" aria-label={`${metric} over time, latest ${Number(samples.at(-1)![metric]).toFixed(1)} percent`}>
      <path d="M0 95H480M0 52H480M0 10H480" className="stroke-border" fill="none" />
      <polyline points={points} fill="none" strokeWidth={2} className="stroke-primary" />
    </svg>
  )
}

export function MonitoringPage() {
  const mon = useFeature<Monitoring>("monitoring", 10000), names = useNames(), toast = useToast(), client = useQueryClient()
  if (!mon.data) return <><PageHeader title="Monitoring" actions={<InfraRefresh />} /><State error={mon.error} /></>
  const d = mon.data, last = d.metrics.at(-1), open = d.incidents.filter((i) => !i.resolved).length
  const save = async (key: "alerts" | "appAlerts" | "weeklyDigest", on: boolean) => {
    try { await api("/api/monitoring/settings", { method: "POST", body: { [key]: on ? "on" : "off" } }); void client.invalidateQueries({ queryKey: ["monitoring"] }) } catch (e) { toast((e as Error).message, true) }
  }
  return (
    <>
      <PageHeader title="Monitoring" actions={<InfraRefresh />} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(["cpu", "memory", "disk"] as const).map((k) => (
          <Card key={k} className="gap-1 p-4"><span className="flex items-center gap-1.5 text-sm text-muted-foreground">{(() => { const Icon = { cpu: Cpu, memory: MemoryStick, disk: HardDrive }[k]; return <Icon className="size-4 shrink-0" aria-hidden /> })()}{k.toUpperCase()}</span><span className="text-2xl font-semibold tabular-nums">{last ? `${Number(last[k]).toFixed(1)}%` : "—"}</span><span className="text-xs text-muted-foreground">{last ? relative(last.at) : "Waiting for collector"}</span></Card>
        ))}
        <Card className="gap-1 p-4"><span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Siren className={cn("size-4 shrink-0", open > 0 && "text-destructive")} aria-hidden />Open incidents</span><span className="text-2xl font-semibold tabular-nums">{open}</span><span className="text-xs text-muted-foreground">After three failed samples</span></Card>
      </div>
      <div className="mb-6 grid gap-3 md:grid-cols-3">
        {(["cpu", "memory", "disk"] as const).map((k) => <Card key={k} className="gap-2 p-4"><span className="text-sm font-medium">{k.toUpperCase()} · last 7 days</span><Sparkline samples={d.metrics} metric={k} /></Card>)}
      </div>
      <Card className="mb-6">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><Bell className="size-4 shrink-0 text-muted-foreground" aria-hidden />Incidents and alerts</CardTitle>
            <CardDescription>The bot’s administrators get each alert on Telegram once: new incidents, and app alerts for new crashes, unusual failure days, store releases, imports that stop and refunds. The weekly digest of every app goes out on Mondays after 08:00 UTC.</CardDescription>
          </div>
          <div className="flex shrink-0 flex-wrap gap-x-5 gap-y-2">
            {([["alerts", "Incident alerts"], ["appAlerts", "App alerts"], ["weeklyDigest", "Weekly digest"]] as const).map(([key, label]) => (
              <Label key={key} className="flex items-center gap-2 font-normal">{label}<Switch checked={d[key] !== false} onCheckedChange={(on) => void save(key, on)} /></Label>
            ))}
          </div>
        </CardHeader>
        <CardContent className="grid gap-2">
          {d.incidents.length ? d.incidents.map((i, n) => <div key={n} className="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm last:border-0"><span>{i.detail}</span><span className="text-muted-foreground">{i.resolved ? `Recovered ${time(i.resolved)}` : `Open since ${time(i.at)}`}</span></div>) : <p className="text-sm text-muted-foreground">No incidents.</p>}
        </CardContent>
      </Card>
      <Card className="mb-6">
        <CardHeader><CardTitle className="flex items-center gap-2"><Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />Website uptime · 24 hours</CardTitle><CardDescription>Every public URL fetched from this server every two minutes: the answer, how fast, and when its certificate expires. Three failures in a row open an incident.</CardDescription></CardHeader>
        <CardContent className="grid gap-2">
          {d.uptime?.length ? [...d.uptime].sort((x, y) => Number(x.ok) - Number(y.ok) || x.successPct - y.successPct).map((u) => (
            <div key={u.uuid} data-uptime={u.uuid} className="uptime-row flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm last:border-0">
              <span className="min-w-0"><span className="font-medium">{names(u.uuid)}</span> <a href={u.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:underline">{host(u.url)}</a></span>
              <span className="flex flex-wrap items-center gap-x-3 text-muted-foreground tabular-nums">
                <span className={u.ok ? "text-emerald-700 dark:text-emerald-300" : "font-medium text-destructive"}>{u.ok ? `HTTP ${u.status}` : u.error || `HTTP ${u.status}`}</span>
                <span>{u.successPct.toFixed(u.successPct >= 99.95 ? 0 : 1)}% up</span>
                {u.medianMs !== null && <span>{number(u.medianMs)} ms</span>}
                {u.certDays !== null && <span className={u.certDays < 14 ? "font-medium text-destructive" : ""}>certificate {u.certDays} days</span>}
              </span>
            </div>
          )) : <p className="text-sm text-muted-foreground">Waiting for the host’s first uptime checks.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><HeartPulse className="size-4 shrink-0 text-muted-foreground" aria-hidden />Runtime health · 24 hours</CardTitle><CardDescription>Sampled from Coolify every minute: whether each container runs and is healthy.</CardDescription></CardHeader>
        <CardContent className="grid gap-2">
          {d.health.length ? d.health.map((h) => (
            <div key={h.uuid} className="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm last:border-0">
              <span>{names(h.uuid)}</span>
              <span className="text-muted-foreground">{((100 * Number(h.healthy)) / Math.max(1, Number(h.samples))).toFixed(1)}% running · {number(d.errors.find((e) => e.uuid === h.uuid)?.count)} error lines</span>
            </div>
          )) : <p className="text-sm text-muted-foreground">Collecting history.</p>}
        </CardContent>
      </Card>
    </>
  )
}

type Backups = { backups: { name: string; at: number; bytes: number; uploaded: number }[]; keep: string; hours: string; destination: string }
export function BackupsPage() {
  const backups = useFeature<Backups>("backups"), toast = useToast(), client = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key); try { await action(); toast(message); void client.invalidateQueries({ queryKey: ["backups"] }) } catch (e) { toast((e as Error).message, true) } finally { setBusy(null) }
  }
  function saveSchedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget)
    void run("schedule", () => api("/api/backups/settings", { method: "POST", body: { hours: Number(d.get("hours")), keep: Number(d.get("keep")) } }), "Backup schedule saved.")
  }
  if (!backups.data) return <><PageHeader title="Backups" actions={<InfraRefresh />} /><State error={backups.error} /></>
  const b = backups.data
  return (
    <>
      <PageHeader title="Backups" actions={<><InfraRefresh /><Button disabled={busy === "create"} onClick={() => run("create", () => api("/api/backups", { method: "POST" }), "Encrypted snapshot created and restore-verified.")}><DatabaseBackup />{busy === "create" ? "Backing up…" : "Back up now"}</Button></>} />
      <Alert className="mb-6"><ShieldCheck /><AlertDescription>Snapshots are encrypted (AES-256-GCM), restore-checked before they are kept, and copied off-server to {b.destination.replace(/^Encrypted /, "")}. Keep the recovery key from Settings separately.</AlertDescription></Alert>
      <Card className="mb-6">
        <CardHeader><CardTitle className="flex items-center gap-2"><CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />Schedule</CardTitle></CardHeader>
        <CardContent>
          <form id="backup-settings" className="flex flex-wrap items-end gap-3" onSubmit={saveSchedule}>
            <Label className="grid gap-2">Every (hours)<Input name="hours" type="number" min={1} max={168} defaultValue={Number(b.hours || 24)} required className="w-32" /></Label>
            <Label className="grid gap-2">Copies to keep<Input name="keep" type="number" min={3} max={90} defaultValue={Number(b.keep || 30)} required className="w-32" /></Label>
            <Button type="submit" variant="outline" disabled={busy === "schedule"}>Save schedule</Button>
          </form>
        </CardContent>
      </Card>
      <Card className="py-0"><Table>
        <TableHeader><TableRow><TableHead>Created</TableHead><TableHead>Size</TableHead><TableHead>Off-server copy</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>{b.backups.length ? b.backups.map((x) => (
          <TableRow key={x.name}>
            <TableCell>{time(x.at)}</TableCell><TableCell>{number(Math.round(x.bytes / 1024))} KB</TableCell>
            <TableCell>{x.uploaded ? <Badge variant="secondary">Uploaded {time(x.uploaded)}</Badge> : <Badge variant="outline">Waiting for uploader</Badge>}</TableCell>
            <TableCell><div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={busy === x.name} onClick={() => run(x.name, () => api(`/api/backups/${encodeURIComponent(x.name)}/verify`, { method: "POST" }), "Backup decrypted, restored in isolation and integrity-checked.")}>Verify restore</Button>
              <Button size="sm" variant="ghost" asChild><a href={`/api/backups/${encodeURIComponent(x.name)}/download`} aria-label="Download encrypted backup"><Download /></a></Button>
            </div></TableCell>
          </TableRow>
        )) : <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No snapshots yet.</TableCell></TableRow>}</TableBody>
      </Table></Card>
      <p className="mt-4 text-xs text-muted-foreground">Restoring the live database is an operator action: <code>scripts/restore.py --name BACKUP_NAME</code>.</p>
    </>
  )
}
