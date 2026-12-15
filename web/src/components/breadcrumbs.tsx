import { Fragment, useEffect, type ReactNode } from "react"
import {
  Activity, CalendarDays, ChevronRight, DatabaseBackup, FlaskConical, LayoutGrid, Layers, MessageSquare, Package, ScrollText, Server, Settings, Star, User, UserCheck, Users, Workflow, type LucideIcon,
} from "lucide-react"
import { customerName } from "@/lib/applog"
import { contact } from "@/lib/customers"
import { display, useAppsData, useCustomers, useProjects } from "@/lib/queries"
import { href, hrefWith, useRoute } from "@/lib/router"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { AppIcon } from "./app-icon"
import { PaddleIcon } from "./paddle-icon"

type Crumb = { label: string; href: string; icon: ReactNode }
const icon = (Icon: LucideIcon) => <Icon className="size-4 shrink-0" aria-hidden />

const APP_TABS: Record<string, [string, LucideIcon]> = {
  log: ["Log", ScrollText], versions: ["Versions", Package], testing: ["Testing", FlaskConical], reviews: ["Reviews", Star], customers: ["Customers", Users], usage: ["Paid usage", CalendarDays],
}
const INFRA: Record<string, [string, LucideIcon]> = {
  overview: ["Overview", Server], projects: ["All projects", Layers], operations: ["Operations", Workflow], monitoring: ["Monitoring", Activity], backups: ["Backups", DatabaseBackup],
}
const BOT_TABS: Record<string, [string, LucideIcon]> = { claims: ["Claims", UserCheck], profiles: ["Profiles", Users], feedback: ["Feedback", MessageSquare] }

/** Where the page sits, from the section down to the open app, tab, customer or project; each step links back to its view. */
function useCrumbs(): Crumb[] {
  const route = useRoute(), { page, params } = route, { fullAccess } = useSession(), apps = useAppsData().data
  const app = page === "apps" ? apps?.apps.find((a) => a.slug === params.get("app")) : undefined
  const tab = params.get("tab") ?? "", customer = params.get("customer"), open = params.get("open")
  // Both lists are already loaded by the page that shows them; the trail only reads the cache.
  const customers = useCustomers(app?.id ?? 0, !!app && !!customer && fullAccess).data?.customers
  const projects = useProjects(false, !!open).data?.resources

  if (page in INFRA) {
    const crumbs: Crumb[] = [{ label: "Overview", href: "#overview", icon: icon(Server) }]
    if (page !== "overview") crumbs.push({ label: INFRA[page][0], href: `#${page}`, icon: icon(INFRA[page][1]) })
    const project = open ? projects?.find((r) => r.uuid === open) : undefined
    if (project) crumbs.push({ label: display(project), href: href(page, { open: project.uuid }), icon: icon(Layers) })
    return crumbs
  }
  if (page === "tennis") {
    const crumbs: Crumb[] = [{ label: "Table Tennis Bot", href: "#tennis", icon: <PaddleIcon className="size-4 shrink-0" /> }]
    if (BOT_TABS[tab]) crumbs.push({ label: BOT_TABS[tab][0], href: href("tennis", { tab }), icon: icon(BOT_TABS[tab][1]) })
    return crumbs
  }
  if (page === "settings") return [{ label: "Settings", href: "#settings", icon: icon(Settings) }]

  const crumbs: Crumb[] = [{ label: "All apps", href: "#apps", icon: icon(LayoutGrid) }]
  if (!app) return crumbs
  crumbs.push({ label: app.name, href: href("apps", { app: app.slug }), icon: <AppIcon app={app} className="size-4 shrink-0 rounded text-[7px]" /> })
  const customerTab = tab === "customers" || tab === "usage"
  if (customerTab && !fullAccess) return crumbs
  if (APP_TABS[tab] && tab !== "log") {
    const link = customerTab ? hrefWith({ customer: null, range: null }, route) : href("apps", { app: app.slug, tab })
    crumbs.push({ label: APP_TABS[tab][0], href: link, icon: icon(APP_TABS[tab][1]) })
  }
  if (customerTab && customer) {
    const c = customers?.find((x) => x.id === customer)
    crumbs.push({ label: (c && contact(c).name) || customerName(customer), href: hrefWith({}, route), icon: icon(User) })
  }
  return crumbs
}

export function Breadcrumbs() {
  const crumbs = useCrumbs()
  // The tab title reads from the deepest step: "Customers · Captions Bro — Smashy Control".
  const title = crumbs.slice(-2).reverse().map((c) => c.label).join(" · ")
  useEffect(() => { document.title = `${title} — Smashy Control` }, [title])
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-0.5 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          // Phones keep the last two steps; the rest are a tap away in the sidebar.
          const hidden = i < crumbs.length - 2 && "hidden sm:flex"
          return (
            <Fragment key={c.href}>
              {i > 0 && <li aria-hidden className={cn("flex text-muted-foreground/60", hidden)}><ChevronRight className="size-3.5" /></li>}
              <li className={cn("min-w-0", hidden, !last && "shrink-0")}>
                <a href={c.href} id={last ? "crumb" : undefined} aria-current={last ? "page" : undefined}
                  className={cn("flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    last ? "font-medium text-foreground" : "text-muted-foreground")}>
                  <span className={cn("flex", !last && "opacity-80")}>{c.icon}</span><span className="truncate">{c.label}</span>
                </a>
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
