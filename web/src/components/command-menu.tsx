import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Layers } from "lucide-react"
import { useSession } from "@/lib/session"
import { display, useAppsData, useProjects } from "@/lib/queries"
import { href, navigate } from "@/lib/router"
import { AppIcon } from "./app-icon"
import { PAGE_NAMES } from "./app-shell"

/** Ctrl+K or "/": jump to any app, Coolify project or page. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { fullAccess } = useSession(), { data } = useAppsData(), projects = useProjects(false, open)
  const go = (target: string) => { onOpenChange(false); navigate(target) }
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Jump to an app, project or page">
      <Command>
      <CommandInput placeholder="Search apps, projects and pages…" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Apps">
          {data?.apps.map((a) => <CommandItem key={a.id} value={`app ${a.name}`} onSelect={() => go(href("apps", { app: a.slug }))}><AppIcon app={a} className="size-5 rounded-md text-[9px]" />{a.name}</CommandItem>)}
        </CommandGroup>
        {fullAccess && (
          <>
            <CommandGroup heading="Projects">
              {projects.data?.resources.map((r) => <CommandItem key={r.uuid} value={`project ${display(r)} ${r.url ?? ""}`} onSelect={() => go(href("projects", { open: r.uuid }))}><Layers />{display(r)}</CommandItem>)}
            </CommandGroup>
            <CommandGroup heading="Pages">
              {Object.entries(PAGE_NAMES).map(([page, name]) => <CommandItem key={page} value={`page ${name}`} onSelect={() => go(`#${page}`)}>{name}</CommandItem>)}
            </CommandGroup>
          </>
        )}
      </CommandList>
      </Command>
    </CommandDialog>
  )
}
