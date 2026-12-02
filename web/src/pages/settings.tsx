import { useEffect, useRef, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Copy, Download, ExternalLink, KeyRound, Link2, Plug, ShieldCheck, Smartphone, Sparkles } from "lucide-react"
import { api, ApiError, download } from "@/lib/api"
import { useBot, useProjects } from "@/lib/queries"
import { useSession } from "@/lib/session"
import { useRoute } from "@/lib/router"
import { relative, time } from "@/lib/format"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useConfirm } from "@/components/confirm"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"

type Security = { twoFactor: boolean; retryAfter: number; enrollmentExpiresAt: number; recoveryCodes: number }
type Enrollment = { secret: string; expiresAt: number; uri: string }

async function copyText(text: string, toast: (message: string) => void, done = "Copied.") {
  try { await navigator.clipboard.writeText(text); toast(done) } catch { toast("Select the text and copy it.") }
}

/** Codes shown once after setup or rotation: kept for this session only, never fetched again. */
let pendingCodes: string[] | null = null
export function rememberRecoveryCodes(codes: string[]) { pendingCodes = codes.length ? codes : null }

/** The password form; /.well-known/change-password (1Password's "Change password" button) lands here with ?section=password. */
function PasswordCard() {
  const { session, refresh } = useSession(), toast = useToast(), { params } = useRoute()
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const current = useRef<HTMLInputElement>(null)
  const focused = params.get("section") === "password"
  useEffect(() => {
    if (!focused) return
    current.current?.scrollIntoView({ block: "center" }); current.current?.focus({ preventScroll: true })
  }, [focused])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget, d = new FormData(f)
    setBusy(true); setError("")
    try {
      if (d.get("password") !== d.get("confirm")) throw new Error("Passwords do not match.")
      await api("/api/password", { method: "POST", body: { current: d.get("current"), password: d.get("password"), code: d.get("code") || "" } })
      f.reset(); await refresh(); toast("Password updated. Other sessions were signed out.")
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5" /> Password</CardTitle><CardDescription>Signed in as {session.owner}. Changing it signs out every other session.</CardDescription></CardHeader>
      <CardContent>
        <form id="password-form" method="post" className="grid gap-3" onSubmit={submit}>
          {/* Tells 1Password which login this new password replaces. */}
          <input type="text" name="username" autoComplete="username" value={session.owner ?? ""} readOnly hidden />
          <Label className="grid gap-2">Current password<Input ref={current} id="current-password" name="current" type="password" autoComplete="current-password" maxLength={256} required /></Label>
          <Label className="grid gap-2">New password<Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required placeholder="At least 14 characters" /></Label>
          <Label className="grid gap-2">Confirm new password<Input id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Label>
          <Label className="grid gap-2">Authenticator or recovery code <span className="text-xs font-normal text-muted-foreground">when two-factor is on</span><Input id="password-code" name="code" autoComplete="one-time-code" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={80} /></Label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="justify-self-start">{busy ? "Updating…" : "Update password"}</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function SecurityCard() {
  const client = useQueryClient(), toast = useToast(), confirm = useConfirm(), { refresh } = useSession()
  const status = useQuery({ queryKey: ["security"], queryFn: () => api<Security>("/api/security") })
  const [password, setPassword] = useState(""), [code, setCode] = useState(""), [error, setError] = useState("")
  const [busy, setBusy] = useState(false), [enrollment, setEnrollment] = useState<Enrollment | null>(null), [codes, setCodes] = useState<string[] | null>(pendingCodes)
  const [retryUntil, setRetryUntil] = useState(0), [now, setNow] = useState(Date.now())
  useEffect(() => { if (status.data?.retryAfter) setRetryUntil(Date.now() + status.data.retryAfter * 1000) }, [status.data?.retryAfter])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { if (enrollment && enrollment.expiresAt <= now) { setEnrollment(null); setError("Enrollment expired. Set up your authenticator again to get a new key.") } }, [enrollment, now])
  const wait = Math.max(0, Math.ceil((retryUntil - now) / 1000)), enabled = !!status.data?.twoFactor

  async function run(action: "enroll" | "confirm" | "disable" | "codes" | "key") {
    const clean = code.replace(/\s/g, "")
    if (action !== "confirm" && !password) { setError("Enter your current password first."); return }
    if (action === "confirm" && !/^[0-9]{6}$/.test(clean)) { setError("Enter the current six-digit code from your authenticator."); return }
    if (!["enroll", "confirm"].includes(action) && enabled && !clean) { setError("Enter a fresh authenticator or unused recovery code."); return }
    setBusy(true); setError("")
    try {
      const result = await api<Partial<Enrollment> & { codes?: string[]; key?: string }>(`/api/security/${action}`, { method: "POST", body: { password, code: clean } })
      if (action === "enroll") setEnrollment({ secret: result.secret!, uri: result.uri!, expiresAt: Number(result.expiresAt) || Date.now() + 600000 })
      if (result.codes) { setCodes(result.codes); setEnrollment(null) }
      if (action === "disable") setEnrollment(null)
      if (action === "key") download("smashy-control-backup-key.json", JSON.stringify(result, null, 2))
      setPassword(""); setCode(""); await refresh(); void client.invalidateQueries({ queryKey: ["security"] })
      toast(action === "enroll" ? "Save the key in your password manager, then confirm its current code." : "Security settings updated.")
    } catch (err) {
      if (err instanceof ApiError && err.retryAfter) setRetryUntil(Date.now() + err.retryAfter * 1000)
      setError((err as Error).message)
    } finally { setBusy(false) }
  }
  const locked = busy || wait > 0
  return (
    <Card id="security-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5" /> Two-factor sign-in & recovery</CardTitle>
        <CardDescription id="security-status">{status.data ? `Two-factor ${enabled ? "on" : enrollment ? "awaiting confirmation" : "off"} · ${status.data.recoveryCodes} recovery codes left` : "Loading…"}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {wait > 0 && <Alert role="status"><AlertDescription>Too many verification attempts. Try again in {Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}.</AlertDescription></Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Label className="grid gap-2">Current password<Input type="password" autoComplete="current-password" maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} /></Label>
          {(enabled || enrollment) && <Label className="grid gap-2">{enrollment ? "Six-digit code" : "Authenticator or recovery code"}<Input id="security-code" autoComplete="one-time-code" inputMode={enrollment ? "numeric" : "text"} maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} /></Label>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!enabled && <Button disabled={locked} variant={enrollment ? "outline" : "default"} onClick={() => enrollment ? confirm({ title: "Replace the authenticator key?", description: "The current setup key stops working. Save the new key before confirming its code.", action: "Generate new key", run: () => run("enroll") }) : run("enroll")}>{enrollment ? "Start over" : "Set up authenticator"}</Button>}
          {enrollment && !enabled && <Button disabled={locked} onClick={() => run("confirm")}>Confirm enrollment</Button>}
          {enabled && <Button disabled={locked} variant="destructive" onClick={() => run("disable")}>Turn off two-factor</Button>}
          <Button disabled={locked} variant="outline" onClick={() => run("codes")}>New recovery codes</Button>
          <Button disabled={locked} variant="outline" onClick={() => run("key")}><KeyRound /> Backup recovery key</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {enrollment && <EnrollmentKey enrollment={enrollment} />}
        {codes && (
          <Alert><AlertDescription className="grid gap-2">
            <strong>Save these one-use recovery codes now. Generating another set invalidates them.</strong>
            <pre className="rounded bg-muted px-3 py-2 font-mono text-sm select-all">{codes.join("\n")}</pre>
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => { download("smashy-control-recovery-codes.txt", "Smashy Control - one-use recovery codes\n\n" + codes.join("\n")); pendingCodes = null }}><Download /> Download codes</Button>
          </AlertDescription></Alert>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * The new authenticator key three ways: a QR code that 1Password's browser extension or another phone can scan,
 * an otpauth:// link that opens the phone's password manager directly (iOS asks which app sets up codes),
 * and the key itself to paste into a one-time password field.
 */
function EnrollmentKey({ enrollment }: { enrollment: Enrollment }) {
  const toast = useToast()
  // The QR encoder loads only here, once per account, rather than with every page.
  const [qr, setQr] = useState("")
  useEffect(() => {
    let live = true
    void import("uqr").then(({ renderSVG }) => { if (live) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderSVG(enrollment.uri, { border: 2 }))}`) })
    return () => { live = false }
  }, [enrollment.uri])
  const grouped = enrollment.secret.replace(/(.{4})(?=.)/g, "$1 ")
  return (
    <Alert><AlertDescription className="grid gap-3">
      <span>Add this key to your password manager as a one-time password, then enter its current code below and confirm within ten minutes. In 1Password, edit the Smashy Control login, add a One-Time Password field and scan the QR code; on a phone, tap Add to password manager.</span>
      <div className="flex flex-wrap items-start gap-4">
        {qr ? <img src={qr} alt="QR code of the authenticator key" width={176} height={176} className="size-44 rounded-md border bg-white" /> : <div className="size-44 rounded-md border bg-muted" />}
        <div className="grid min-w-0 flex-1 gap-2">
          <Button asChild className="justify-self-start"><a href={enrollment.uri}><Smartphone /> Add to password manager</a></Button>
          <div className="flex items-center gap-2">
            <code aria-label="Authenticator key" className="min-w-0 flex-1 rounded bg-muted px-2 py-1 font-mono text-sm break-all select-all">{grouped}</code>
            <Button variant="outline" size="sm" onClick={() => copyText(enrollment.secret, toast, "Key copied.")}><Copy /> Copy key</Button>
          </div>
          <span className="text-xs text-muted-foreground">TOTP · SHA-1 · 6 digits · 30 seconds</span>
        </div>
      </div>
    </AlertDescription></Alert>
  )
}

function ConnectionsCard() {
  const projects = useProjects(), bot = useBot()
  const { session } = useSession()
  const row = (label: string, ok: boolean, bad: string) => <div className="flex items-center justify-between text-sm"><span>{label}</span>{ok ? <Badge variant="secondary">Connected</Badge> : <Badge variant="destructive">{bad}</Badge>}</div>
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Plug className="size-5" /> Connections</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        {projects.data?.configured === false ? <div className="flex items-center justify-between text-sm"><span>Coolify</span><Badge variant="outline">Not configured</Badge></div> : row("Coolify", !!projects.data && !projects.error, "Sync failed")}
        {row("Table Tennis Bot", !!bot.data && !bot.error, "Unavailable")}
        {session.coolifyUrl && <Button asChild variant="outline" size="sm" className="justify-self-start"><a href={session.coolifyUrl} target="_blank" rel="noopener noreferrer">Open Coolify <ExternalLink /></a></Button>}
      </CardContent>
    </Card>
  )
}

type Connection = { id: number; client: string; scopes: string[]; created: number; used: number; member: string | null; expires: number }
const SCOPE_NAMES: Record<string, string> = { apps: "App log", customers: "Customers", infra: "Server and bot", actions: "Actions" }

/** The MCP connector: its URL for Claude and Claude Code, and every connection approved so far, each one revocable. */
function ClaudeCard() {
  const client = useQueryClient(), toast = useToast(), confirm = useConfirm()
  const data = useQuery({ queryKey: ["claude-connections"], queryFn: () => api<{ connections: Connection[]; mcp: string }>("/api/oauth/grants") })
  const url = data.data?.mcp ?? `${location.origin}/mcp`, connections = data.data?.connections ?? []
  const copy = (text: string) => copyText(text, toast)
  const end = (c: Connection) => confirm({
    title: `End the ${c.client} connection?`, description: "Claude loses access at once and has to be connected and approved again.", action: "End connection", destructive: true,
    run: async () => { await api(`/api/oauth/grants/${c.id}/revoke`, { method: "POST" }); await client.invalidateQueries({ queryKey: ["claude-connections"] }); toast("Connection ended.") },
  })
  const command = `claude mcp add --transport http smashy-control ${url}`
  return (
    <Card id="claude-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="size-5" /> Claude</CardTitle>
        <CardDescription>Ask Claude about the apps, customers and server. In Claude, open Settings › Connectors › Add custom connector and paste the URL; in Claude Code, run the command. Each connection is approved here and lasts until it goes unused for 30 days.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex gap-2">
          <Input readOnly value={url} aria-label="Connector URL" className="font-mono" onFocus={(e) => e.currentTarget.select()} />
          <Button variant="outline" onClick={() => copy(url)}><Copy /> Copy</Button>
        </div>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 rounded bg-muted px-2 py-1.5 font-mono text-xs break-all select-all">{command}</code>
          <Button variant="ghost" size="icon" aria-label="Copy the Claude Code command" onClick={() => copy(command)}><Copy /></Button>
        </div>
        <div className="grid gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-medium"><Link2 className="size-4 text-muted-foreground" />Connections</h3>
          {data.error && <p role="alert" className="text-sm text-destructive">{(data.error as Error).message}</p>}
          {!data.error && !connections.length && <p className="text-sm text-muted-foreground">{data.isLoading ? "Loading…" : "None yet."}</p>}
          {connections.map((c) => (
            <div key={c.id} className="claude-connection flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
              <div className="grid min-w-0 gap-1">
                <span className="font-medium">{c.client}{c.member ? ` · ${c.member}` : ""}</span>
                <span className="text-xs text-muted-foreground">Connected {time(c.created)} · last used {relative(c.used)}</span>
                <div className="flex flex-wrap gap-1">{c.scopes.map((s) => <Badge key={s} variant="secondary">{SCOPE_NAMES[s] ?? s}</Badge>)}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => end(c)}>End</Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function SettingsPage() {
  // The password and two-factor cards change the owner's own account; admins see the rest.
  const { isOwner } = useSession()
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">{isOwner && <PasswordCard />}<ConnectionsCard /></div>
      <div className="mt-4"><ClaudeCard /></div>
      {isOwner && <div className="mt-4"><SecurityCard /></div>}
    </>
  )
}
