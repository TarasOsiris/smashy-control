import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { TriangleAlert } from "lucide-react"
import { api } from "@/lib/api"
import { forgetToken } from "@/lib/router"
import { useSession } from "@/lib/session"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Shell } from "@/pages/auth"

type Pending = { client: string; redirect: string; host: string; loopback: boolean; expires: number; scopes: { id: string; description: string }[] }
const NAMES: Record<string, string> = { apps: "App log", customers: "Customers", infra: "Server and bot", actions: "Actions" }
/** Permissions that let Claude change things are never pre-selected. */
const OPT_IN = new Set(["actions"])

/** Leaves the panel for the client's redirect: the code (or the refusal) goes back to Claude. Replaceable in tests. */
export const navigation = { leave: (url: string) => window.location.assign(url) }

/**
 * The consent screen of a Claude connection (#authorize=…, from /oauth/authorize): who asks, where access goes, and what
 * the signed-in account lets it read. App-log members can only share the app log; admins can share everything.
 */
export function AuthorizeClaude({ id, onDone }: { id: string; onDone: () => void }) {
  const { session } = useSession()
  const request = useQuery({ queryKey: ["oauth-request", id], queryFn: () => api<Pending>(`/api/oauth/request?id=${encodeURIComponent(id)}`), retry: false, staleTime: Infinity })
  const [chosen, setChosen] = useState<string[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("")
  useEffect(() => { if (request.data && chosen === null) setChosen(request.data.scopes.map((s) => s.id).filter((id) => !OPT_IN.has(id))) }, [request.data, chosen])
  const close = () => { forgetToken("claude-authorize"); onDone() }

  async function answer(approve: boolean) {
    setBusy(true); setError("")
    try {
      const { redirect } = await api<{ redirect: string }>(`/api/oauth/${approve ? "approve" : "deny"}`, { method: "POST", body: approve ? { id, scopes: chosen } : { id } })
      forgetToken("claude-authorize"); navigation.leave(redirect)
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  if (request.error) return (
    <Shell title="Connection request expired" description="It was answered already or is more than ten minutes old.">
      <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">Start connecting again from Claude to get a new request.</p>
        <Button onClick={close}>Open Smashy Control</Button>
      </div>
    </Shell>
  )
  const r = request.data
  if (!r || chosen === null) return <Shell title="Connect Claude"><p className="text-sm text-muted-foreground">Loading the request…</p></Shell>
  return (
    <Shell title={`Connect ${r.client}`} description={`It will read Smashy Control as ${session.owner}. You can end the connection in Settings at any time.`}>
      <div className="grid gap-4">
        <fieldset className="grid gap-3">
          <legend className="mb-1 text-sm font-medium">What it may read</legend>
          {r.scopes.map((s) => (
            <Label key={s.id} className="flex items-start gap-3 font-normal">
              <Checkbox className="mt-0.5" checked={chosen.includes(s.id)} onCheckedChange={(on) => setChosen(on ? [...chosen, s.id] : chosen.filter((x) => x !== s.id))} aria-label={NAMES[s.id] ?? s.id} />
              <span className="grid gap-0.5"><span className="font-medium">{NAMES[s.id] ?? s.id}</span><span className="text-xs text-muted-foreground">{s.description}</span></span>
            </Label>
          ))}
        </fieldset>
        <p className="text-sm text-muted-foreground">Afterwards you go back to <strong className="text-foreground">{r.host}</strong>. {chosen.includes("actions")
          ? "With Actions it can also request customer AI analyses, manage projects and answer bot users. Claude asks before taking an action."
          : "The only thing it can change is the checked mark on changes."}</p>
        {r.loopback && (
          <Alert><TriangleAlert /><AlertDescription>Access goes to a program on this computer ({r.host}), such as Claude Code. Allow it only if you just started connecting from there.</AlertDescription></Alert>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button disabled={busy || chosen.length === 0} onClick={() => answer(true)}>{busy ? "Connecting…" : "Allow"}</Button>
          <Button variant="outline" disabled={busy} onClick={() => answer(false)}>Cancel</Button>
        </div>
      </div>
    </Shell>
  )
}
