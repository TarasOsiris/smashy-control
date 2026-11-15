import { useEffect, useState, type ReactNode } from "react"
import { Activity, DatabaseBackup, ExternalLink, LayoutGrid, Layers, LogOut, Search, Server, Settings, Workflow } from "lucide-react"
import { SidebarInset, SidebarProvider, SidebarTrigger, Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { useSession } from "@/lib/session"
import { useAppsData } from "@/lib/queries"
import { href, useRoute } from "@/lib/router"
import { AppIcon } from "./app-icon"
import { BrandMark } from "./brand"
import { PaddleIcon } from "./paddle-icon"
import { ThemeToggle } from "./theme-toggle"
import { CommandMenu } from "./command-menu"
import { useToast } from "./toaster"

export const PAGE_NAMES: Record<string, string> = {
  apps: "All apps", overview: "Overview", projects: "All projects", operations: "Operations", monitoring: "Monitoring", backups: "Backups", tennis: "Table Tennis Bot", settings: "Settings",
}
const SECTIONS: Record<string, string> = { apps: "Apps", overview: "Infrastructure", projects: "Infrastructure", operations: "Infrastructure", monitoring: "Infrastructure", backups: "Infrastructure", tennis: "Bots", settings: "Account" }
const infra = [
  { page: "overview", label: "Overview", icon: Server }, { page: "projects", label: "All projects", icon: Layers }, { page: "operations", label: "Operations", icon: Workflow },
  { page: "monitoring", label: "Monitoring", icon: Activity }, { page: "backups", label: "Backups", icon: DatabaseBackup },
]

function AppSidebar() {
  const { page, params } = useRoute(), { fullAccess, session, signOut } = useSession(), toast = useToast()
  const { data } = useAppsData(), appSlug = page === "apps" ? params.get("app") : null
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader><a href="#apps" className="flex items-center gap-2 px-1 py-1.5"><BrandMark /></a></SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem><SidebarMenuButton asChild isActive={page === "apps" && !appSlug} tooltip="All apps"><a href="#apps"><LayoutGrid /><span>All apps</span></a></SidebarMenuButton></SidebarMenuItem>
              {data?.apps.map((a) => (
                <SidebarMenuItem key={a.id}>
                  <SidebarMenuButton asChild isActive={appSlug === a.slug} tooltip={a.name}>
                    <a href={href("apps", { app: a.slug })}><AppIcon app={a} className="size-4 rounded-[5px] text-[8px]" /><span>{a.name}</span></a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {fullAccess && (
          <>
            <SidebarGroup>
              <SidebarGroupLabel>Infrastructure</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {infra.map((i) => (
                    <SidebarMenuItem key={i.page}><SidebarMenuButton asChild isActive={page === i.page} tooltip={i.label}><a href={`#${i.page}`}><i.icon /><span>{i.label}</span></a></SidebarMenuButton></SidebarMenuItem>
                  ))}
                  <SidebarMenuItem><SidebarMenuButton asChild tooltip="Coolify"><a href="https://coolify.tleskiv.xyz" target="_blank" rel="noopener noreferrer"><ExternalLink /><span>Coolify</span></a></SidebarMenuButton></SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Bots</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem><SidebarMenuButton asChild isActive={page === "tennis"} tooltip="Table Tennis Bot"><a href="#tennis"><PaddleIcon /><span>Table Tennis Bot</span></a></SidebarMenuButton></SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {fullAccess && <SidebarMenuItem><SidebarMenuButton asChild isActive={page === "settings"} tooltip="Settings"><a href="#settings"><Settings /><span>Settings</span></a></SidebarMenuButton></SidebarMenuItem>}
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={`Sign out ${session.owner ?? ""}`} onClick={() => signOut().catch((e) => toast(e.message, true))}><LogOut /><span className="truncate">Sign out</span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { page, params } = useRoute(), { data } = useAppsData()
  const [commandOpen, setCommandOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) { e.preventDefault(); setCommandOpen(true) }
    }
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey)
  }, [])
  const app = page === "apps" && params.get("app") ? data?.apps.find((a) => a.slug === params.get("app")) : undefined
  const crumb = app?.name ?? PAGE_NAMES[page] ?? "All apps"
  useEffect(() => { document.title = `${crumb} — Smashy Control` }, [crumb])
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            <span id="crumb-root" className="text-muted-foreground">{SECTIONS[page] ?? "Apps"}</span>
            <span className="text-muted-foreground">/</span>
            <span id="crumb" className="truncate font-medium">{crumb}</span>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="outline" size="sm" className="hidden w-56 justify-start gap-2 text-muted-foreground sm:flex" onClick={() => setCommandOpen(true)}>
              <Search /> Search… <Kbd className="ml-auto">Ctrl K</Kbd>
            </Button>
            <Button variant="ghost" size="icon-sm" className="sm:hidden" aria-label="Search" onClick={() => setCommandOpen(true)}><Search /></Button>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-6xl flex-1 p-4 outline-none md:p-6">{children}</main>
      </SidebarInset>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </SidebarProvider>
  )
}
