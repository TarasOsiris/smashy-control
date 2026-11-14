import { useState, type FormEvent, type ReactNode } from "react"
import { ArrowRight } from "lucide-react"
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid gap-2"><Label>{label}{children}</Label></div>
}
const fieldInput = "mt-2 font-normal"

function useSubmit(action: (data: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | Error | null>(null)
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return
    setBusy(true); setError(null)
    try { await action(new FormData(e.currentTarget)) } catch (err) { setError(err as Error) } finally { setBusy(false) }
  }
  return { busy, error, onSubmit }
}

export function SignIn({ onDone }: { onDone: () => void }) {
  const [recovering, setRecovering] = useState(false)
  const [needsCode, setNeedsCode] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    try {
      await api("/api/login", { method: "POST", body: { username: d.get("username"), password: d.get("password"), code: d.get("code") || "" } })
      onDone()
    } catch (err) { if (err instanceof ApiError && err.twoFactorRequired) setNeedsCode(true); throw err }
  })
  if (recovering) return <Recover onBack={() => setRecovering(false)} onDone={onDone} />
  return (
    <Shell title="Sign in">
      <form id="auth-form" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} name="username" autoComplete="username" required minLength={3} maxLength={80} /></Field>
        <Field label="Password"><Input className={fieldInput} name="password" type="password" autoComplete="current-password" required maxLength={256} /></Field>
        {needsCode && <Field label="Authenticator or recovery code"><Input className={fieldInput} name="code" autoComplete="one-time-code" required maxLength={80} autoFocus /></Field>}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Signing in…" : <>Sign in <ArrowRight /></>}</Button>
        <Button type="button" variant="link" className="h-auto p-0 text-muted-foreground" onClick={() => setRecovering(true)}>Forgot your password?</Button>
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
      <form id="recover-form" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} name="username" autoComplete="username" required maxLength={80} /></Field>
        <Field label="Unused recovery code"><Input className={fieldInput} name="code" autoComplete="off" required maxLength={80} /></Field>
        <Field label="New password"><Input className={fieldInput} name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        <Field label="Confirm new password"><Input className={fieldInput} name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Recovering…" : "Recover account"}</Button>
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
  if (!token) return <Shell title="Owner setup required" description="Open the single-use owner setup link provided with your deployment to create your account."><span /></Shell>
  return (
    <Shell title="Create your owner account" description="This setup link works once.">
      <form id="auth-form" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Username"><Input className={fieldInput} name="username" autoComplete="username" required minLength={3} maxLength={80} pattern="[A-Za-z0-9._@\-]+" /></Field>
        <Field label="Password"><Input className={fieldInput} name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required placeholder="At least 14 characters" /></Field>
        <Field label="Confirm password"><Input className={fieldInput} name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Creating account…" : "Create owner account"}</Button>
      </form>
    </Shell>
  )
}

export function AcceptInvite({ token, onDone }: { token: string; onDone: () => void }) {
  const { busy, error, onSubmit } = useSubmit(async (d) => {
    if (d.get("password") !== d.get("confirm")) throw new Error("Passwords do not match.")
    await api("/api/invite", { method: "POST", body: { token, password: d.get("password") } })
    forgetToken("member-invite"); onDone()
  })
  return (
    <Shell title="Choose your password" description="This invite works once. You'll sign in with your email address.">
      <form id="invite-form" className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Password"><Input className={fieldInput} name="password" type="password" autoComplete="new-password" minLength={14} maxLength={256} required placeholder="At least 14 characters" /></Field>
        <Field label="Confirm password"><Input className={fieldInput} name="confirm" type="password" autoComplete="new-password" minLength={14} maxLength={256} required /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Creating account…" : "Create account"}</Button>
      </form>
    </Shell>
  )
}
