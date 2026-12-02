import { useRef, useState, type FormEvent, type ReactNode } from "react"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { api, ApiError } from "@/lib/api"
import { forgetToken } from "@/lib/router"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BrandMark } from "@/components/brand"

export function Shell({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><BrandMark /></div>
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{title}</CardTitle>
            {description && <CardDescription>{description}</CardDescription>}
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </main>
  )
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="grid gap-2"><Label>{label}{children}</Label></div>
}
/** Taller fields on the sign-in screens: easier to tap, and room for password managers' inline icons. */
const fieldInput = "mt-2 h-10 font-normal"
/**
 * Usernames are emails or handles: no capitals, corrections or spell check on phones, and an email keyboard.
 * The field ids and autocomplete tokens are what 1Password and the browsers' own managers match on.
 */
const noAutocorrect = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const
const usernameProps = { ...noAutocorrect, inputMode: "email" } as const
/** Recovery codes are typed or pasted, never saved or suggested. */
const recoveryCodeProps = { ...noAutocorrect, autoComplete: "off" } as const
/** Buttons as tall as the fields. */
const authButton = { size: "lg", className: "h-10" } as const

function useSubmit(action: (data: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | Error | null>(null)
  // A filled code that submits itself and 1Password's own submit can land in the same tick: send once.
  const running = useRef(false)
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (running.current) return
    running.current = true; setBusy(true); setError(null)
    try { await action(new FormData(e.currentTarget)) } catch (err) { setError(err as Error) } finally { running.current = false; setBusy(false) }
  }
  return { busy, error, setError, onSubmit }
}

type Credentials = { username: string; password: string }
const digitsOnly = (code: string) => code.replace(/\s/g, "")
const login = (c: Credentials, code = "") => api("/api/login", { method: "POST", body: { username: c.username, password: c.password, code } })

/**
 * Two steps, like the big sites: username and password, then the authenticator code on its own screen.
 * 1Password fills the first step, then offers the one-time code for the same login on the second
 * (the username stays in the form as a hidden field so it knows which item the code belongs to).
 */
export function SignIn({ onDone }: { onDone: () => void }) {
  const [recovering, setRecovering] = useState(false)
  const [pending, setPending] = useState<Credentials | null>(null)
  const [username, setUsername] = useState("")
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    const credentials = { username: String(d.get("username") ?? ""), password: String(d.get("password") ?? "") }
    try { await login(credentials); onDone() }
    catch (err) {
      if (err instanceof ApiError && err.twoFactorRequired) { setUsername(credentials.username); setPending(credentials); return }
      throw err
    }
  })
  if (recovering) return <Recover onBack={() => setRecovering(false)} onDone={onDone} />
  if (pending) return <SecondFactor credentials={pending} onBack={() => setPending(null)} onDone={onDone} />
  return (
    <Shell title="Sign in">
      <form id="auth-form" method="post" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} id="username" name="username" autoComplete="username" required minLength={3} maxLength={80} defaultValue={username} autoFocus={!username} {...usernameProps} /></Field>
        <Field label="Password"><Input className={fieldInput} id="password" name="password" type="password" autoComplete="current-password" required maxLength={256} autoFocus={!!username} /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" {...authButton} disabled={busy}>{busy ? "Signing in…" : <>Sign in <ArrowRight /></>}</Button>
        <Button type="button" variant="link" className="h-auto p-0 text-muted-foreground" onClick={() => setRecovering(true)}>Forgot your password?</Button>
      </form>
    </Shell>
  )
}

function SecondFactor({ credentials, onBack, onDone }: { credentials: Credentials; onBack: () => void; onDone: () => void }) {
  const [recovery, setRecovery] = useState(false)
  const [code, setCode] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const { busy, error, setError, onSubmit } = useSubmit(async (d) => {
    try { await login(credentials, digitsOnly(String(d.get("code") ?? ""))); onDone() }
    catch (err) { setCode(""); input.current?.focus(); throw err }
  })
  function change(value: string) {
    setCode(value)
    // A filled or typed six-digit code signs in at once: no extra tap on a phone after 1Password fills it.
    if (!recovery && /^[0-9]{6}$/.test(digitsOnly(value))) queueMicrotask(() => input.current?.form?.requestSubmit())
  }
  function switchMode() { setRecovery(!recovery); setCode(""); setError(null); queueMicrotask(() => input.current?.focus()) }
  return (
    <Shell title="Two-step verification" description={recovery
      ? `Enter one of your unused recovery codes for ${credentials.username}. Each code works once.`
      : `Enter the 6-digit code from your authenticator for ${credentials.username}.`}>
      <form id="code-form" method="post" className="grid gap-4" onSubmit={onSubmit}>
        <input type="text" name="username" autoComplete="username" value={credentials.username} readOnly hidden />
        {recovery
          ? <Field label="Recovery code"><Input ref={input} className={`${fieldInput} font-mono`} id="recovery-code" name="code" {...recoveryCodeProps} required maxLength={80} autoFocus value={code} onChange={(e) => change(e.target.value)} /></Field>
          : <Field label="Authenticator code"><Input ref={input} className={`${fieldInput} font-mono tracking-widest`} id="one-time-code" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 ]*" required maxLength={8} autoFocus placeholder="123456" value={code} onChange={(e) => change(e.target.value)} /></Field>}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" {...authButton} disabled={busy}>{busy ? "Verifying…" : <>Verify <ArrowRight /></>}</Button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="link" className="h-auto p-0 text-muted-foreground" onClick={onBack}><ArrowLeft /> Back</Button>
          <Button type="button" variant="link" className="h-auto p-0 text-muted-foreground" onClick={switchMode}>{recovery ? "Use your authenticator" : "Use a recovery code"}</Button>
        </div>
      </form>
    </Shell>
  )
}

function Recover({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    if (d.get("password") !== d.get("confirm")) throw new Error("Passwords do not match.")
    await api("/api/recover", { method: "POST", body: { username: d.get("username"), code: d.get("code"), password: d.get("password") } })
    onDone()
  })
  return (
    <Shell title="Recover your account" description="An unused recovery code resets your password. All sessions sign out, two-factor sign-in turns off and the remaining codes stop working.">
      <form id="recover-form" method="post" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} id="username" name="username" autoComplete="username" required maxLength={80} autoFocus {...usernameProps} /></Field>
        <Field label="Unused recovery code"><Input className={`${fieldInput} font-mono`} id="recovery-code" name="code" {...recoveryCodeProps} required maxLength={80} /></Field>
        <Field label="New password"><Input className={fieldInput} id="new-password" name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        <Field label="Confirm new password"><Input className={fieldInput} id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" {...authButton} disabled={busy}>{busy ? "Recovering…" : "Recover account"}</Button>
        <Button type="button" variant="ghost" onClick={onBack}>Back to sign in</Button>
      </form>
    </Shell>
  )
}

export function OwnerSetup({ token, onDone }: { token: string | null; onDone: (codes: string[]) => void }) {
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    if (d.get("password") !== d.get("confirm")) throw new Error("Passwords do not match.")
    const result = await api<{ codes?: string[] }>("/api/setup", { method: "POST", body: { token, username: d.get("username"), password: d.get("password") } })
    forgetToken("owner-setup"); onDone(result.codes ?? [])
  })
  if (!token) return (
    <Shell title="Owner setup required" description="Open your single-use setup link to create the owner account.">
      <div className="grid gap-3 text-sm text-muted-foreground">
        <p>From the checkout where you started Docker Compose, run</p>
        <code className="rounded-md bg-muted p-2.5 text-xs break-words text-foreground">docker compose exec -T app cat /data/owner-setup.url</code>
        <p>Open the URL privately. It expires after 24 hours.</p>
        <a className="underline underline-offset-4" href="https://github.com/TarasOsiris/smashy-control#owner-setup" target="_blank" rel="noopener noreferrer">Owner setup and expired links</a>
      </div>
    </Shell>
  )
  return (
    <Shell title="Create your owner account" description="This setup link works once.">
      <form id="auth-form" method="post" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} id="username" name="username" autoComplete="username" required minLength={3} maxLength={80} pattern="[A-Za-z0-9._@\-]+" autoFocus {...usernameProps} /></Field>
        <Field label="Password"><Input className={fieldInput} id="new-password" name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required placeholder="At least 14 characters" /></Field>
        <Field label="Confirm password"><Input className={fieldInput} id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" {...authButton} disabled={busy}>{busy ? "Creating account…" : "Create owner account"}</Button>
      </form>
    </Shell>
  )
}

/**
 * The invited email sits in the form as the read-only username, so 1Password saves the new password under
 * the address the member signs in with, instead of a login without a username.
 */
export function AcceptInvite({ token, onDone, onLeave }: { token: string; onDone: () => void; onLeave: () => void }) {
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => api<{ email: string }>("/api/invite/check", { method: "POST", body: { token } }), retry: false, staleTime: Infinity })
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    if (d.get("password") !== d.get("confirm")) throw new Error("Passwords do not match.")
    await api("/api/invite", { method: "POST", body: { token, password: d.get("password") } })
    onDone()
  })
  if (invite.error instanceof ApiError && invite.error.status === 403) return (
    <Shell title="This invite no longer works" description={`${invite.error.message} Ask the owner for a new invite, or sign in if you already chose a password.`}>
      <Button {...authButton} className="h-10 w-full" onClick={onLeave}>Go to sign in <ArrowRight /></Button>
    </Shell>
  )
  if (invite.error) return (
    <Shell title="Couldn't open your invite" description={invite.error.message}>
      <Button {...authButton} className="h-10 w-full" disabled={invite.isFetching} onClick={() => void invite.refetch()}>Try again</Button>
    </Shell>
  )
  return (
    <Shell title="Choose your password" description="This invite works once. You'll sign in with this email address.">
      <form id="invite-form" method="post" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Email"><Input className={`${fieldInput} bg-muted/50`} id="username" name="username" type="email" autoComplete="username" value={invite.data?.email ?? ""} placeholder={invite.data ? undefined : "Checking invite…"} readOnly /></Field>
        <Field label="Password"><Input className={fieldInput} id="new-password" name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required placeholder="At least 14 characters" autoFocus /></Field>
        <Field label="Confirm password"><Input className={fieldInput} id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" {...authButton} disabled={busy || !invite.data}>{busy ? "Creating account…" : "Create account"}</Button>
      </form>
    </Shell>
  )
}
