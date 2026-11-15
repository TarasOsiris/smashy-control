import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { navigate, takeToken, useRoute } from "@/lib/router"
import { SessionProvider, useSessionQuery, useSession } from "@/lib/session"
import { Skeleton } from "@/components/ui/skeleton"
import { AppShell } from "@/components/app-shell"
import { AcceptInvite, OwnerSetup, SignIn } from "@/pages/auth"
import { AppsPage } from "@/pages/apps/apps-page"
import { Overview, ProjectsPage } from "@/pages/infra/projects"
import { BackupsPage, MonitoringPage, OperationsPage } from "@/pages/infra/feature-pages"
import { BotPage } from "@/pages/bot"
import { rememberRecoveryCodes, SettingsPage } from "@/pages/settings"
import { AuthorizeClaude } from "@/pages/authorize"

const OWNER_PAGES: Record<string, () => React.ReactElement> = {
  overview: Overview, projects: ProjectsPage, operations: OperationsPage, monitoring: MonitoringPage, backups: BackupsPage, tennis: BotPage, settings: SettingsPage,
}

function Pages() {
  const { page } = useRoute(), { fullAccess } = useSession()
  // App-log members only have the app log; any other page falls back to it.
  const Page = fullAccess ? OWNER_PAGES[page] : undefined
  useEffect(() => { if (!fullAccess && page !== "apps") navigate("#apps", true) }, [fullAccess, page])
  useEffect(() => { document.getElementById("main")?.focus({ preventScroll: true }) }, [page])
  return <AppShell>{Page ? <Page /> : <AppsPage />}</AppShell>
}

export function App() {
  const session = useSessionQuery(), client = useQueryClient()
  // Single-use links leave the address bar as soon as the app starts.
  const [setupToken] = useState(() => takeToken("setup", "owner-setup"))
  const [inviteToken] = useState(() => takeToken("invite", "member-invite"))
  // A Claude connection waiting for consent (from /oauth/authorize) survives signing in first.
  const [authorizeId, setAuthorizeId] = useState(() => takeToken("authorize", "claude-authorize"))
  const reload = () => { void client.invalidateQueries({ queryKey: ["session"] }) }
  if (!session.data) {
    if (session.error) return <SignIn onDone={reload} />
    return <div className="grid min-h-dvh place-items-center"><Skeleton className="h-64 w-80 rounded-xl" /></div>
  }
  const s = session.data
  if (!s.authenticated) {
    if (s.setupRequired) return <OwnerSetup token={setupToken} onDone={(codes) => { rememberRecoveryCodes(codes); navigate("#settings"); reload() }} />
    if (inviteToken) return <AcceptInvite token={inviteToken} onDone={reload} />
    return <SignIn onDone={reload} />
  }
  if (authorizeId) return <SessionProvider session={s}><AuthorizeClaude id={authorizeId} onDone={() => { setAuthorizeId(null); navigate("#apps", true) }} /></SessionProvider>
  return <SessionProvider session={s}><Pages /></SessionProvider>
}
