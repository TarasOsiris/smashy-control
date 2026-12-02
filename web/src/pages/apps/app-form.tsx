import { useState, type FormEvent, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Trash2 } from "lucide-react"
import { api } from "@/lib/api"
import type { App } from "@/lib/applog"
import { href, navigate } from "@/lib/router"
import { useAppsData } from "@/lib/queries"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useConfirm } from "@/components/confirm"
import { useToast } from "@/components/toaster"

const DEVICES = ["iPhone", "iPad", "Watch", "Mac", "Android", "Windows", "Linux", "Web"]

/** Owner-only: add an app or change where its commits, releases and purchases come from. */
export function AppFormDialog({ app, trigger }: { app?: App; trigger: ReactNode }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("")
  const client = useQueryClient(), toast = useToast(), confirm = useConfirm(), devices = useAppsData().data?.platforms ?? DEVICES
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget)
    const body = {
      name: String(d.get("name")).trim(), platforms: d.getAll("platforms"),
      repos: String(d.get("repos")).split(/[\s,]+/).map((r) => r.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "")).filter(Boolean),
      ascId: String(d.get("ascId")).trim(), playPackage: String(d.get("playPackage")).trim(),
      website: String(d.get("website")).trim(), appStore: String(d.get("appStore")).trim(), playStore: String(d.get("playStore")).trim(), appcast: String(d.get("appcast")).trim(),
      sentryProjects: String(d.get("sentryProjects")).split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean),
      gaPropertyId: String(d.get("gaPropertyId")).trim(),
    }
    if (!body.platforms.length) { setError("Choose at least one platform."); return }
    setBusy(true); setError("")
    try {
      const saved = await api<App>(app ? `/api/apps/${app.id}` : "/api/apps", { method: "POST", body })
      await client.invalidateQueries({ queryKey: ["apps"] }); setOpen(false)
      toast(app ? "App saved." : `${saved.name} added.`)
      if (!app) navigate(href("apps", { app: saved.slug }))
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  const remove = () => app && confirm({
    title: `Delete ${app.name}?`, description: "Its whole log, including release and purchase history, is deleted with it. This can’t be undone.", action: "Delete app", destructive: true,
    run: async () => { await api(`/api/apps/${app.id}/delete`, { method: "POST" }); setOpen(false); navigate("#apps"); await client.invalidateQueries({ queryKey: ["apps"] }); toast("App deleted.") },
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{app ? `Edit ${app.name}` : "Add app"}</DialogTitle>
          <DialogDescription>A name and at least one platform are required. You can add data sources later.</DialogDescription>
        </DialogHeader>
        <form id="app-form" className="grid gap-4" onSubmit={submit}>
          <Label className="grid gap-2">Name<Input name="name" required maxLength={60} defaultValue={app?.name} autoComplete="off" /></Label>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Platforms</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {devices.map((p) => <Label key={p} className="flex items-center gap-2 font-normal"><Checkbox name="platforms" value={p} defaultChecked={app?.platforms.includes(p)} />{p}</Label>)}
            </div>
          </fieldset>
          <Label className="grid gap-2">GitHub repositories<Textarea name="repos" rows={2} spellCheck={false} placeholder="owner/repository, one per line" defaultValue={app?.repos.join("\n")} /></Label>
          <details open={app ? true : undefined} className="rounded-md border px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-medium">Stores, analytics and links</summary>
            <div className="mt-4 grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Label className="grid gap-2">App Store app ID<Input name="ascId" inputMode="numeric" maxLength={15} defaultValue={app?.ascId} placeholder="123456789" /></Label>
                <Label className="grid gap-2">Google Play package<Input name="playPackage" maxLength={150} spellCheck={false} defaultValue={app?.playPackage} placeholder="com.example.app" /></Label>
              </div>
              <Label className="grid gap-2">Direct-download appcast <span className="text-xs font-normal text-muted-foreground">Sparkle feed of releases outside the stores</span><Input name="appcast" type="url" placeholder="https://example.com/appcast.xml" defaultValue={app?.appcast} /></Label>
              <Label className="grid gap-2">Sentry projects <span className="text-xs font-normal text-muted-foreground">Project slugs that report this app’s crashes, such as my-app-android</span><Input name="sentryProjects" spellCheck={false} autoComplete="off" placeholder="my-app-ios, my-app-android" defaultValue={app?.sentryProjects?.join(", ")} /></Label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Label className="grid gap-2">Website<Input name="website" type="url" placeholder="https://" defaultValue={app?.website} /></Label>
                <Label className="grid gap-2">GA4 property ID <span className="text-xs font-normal text-muted-foreground">Optional if matched by URL</span><Input name="gaPropertyId" inputMode="numeric" maxLength={20} spellCheck={false} placeholder="123456789" defaultValue={app?.gaPropertyId} /></Label>
              </div>
              <Label className="grid gap-2">App Store link<Input name="appStore" type="url" placeholder="https://apps.apple.com/…" defaultValue={app?.appStore} /></Label>
              <Label className="grid gap-2">Google Play link<Input name="playStore" type="url" placeholder="https://play.google.com/…" defaultValue={app?.playStore} /></Label>
            </div>
          </details>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2 sm:justify-between">
            {app ? <Button type="button" variant="destructive" onClick={remove}><Trash2 /> Delete app</Button> : <span />}
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : app ? "Save app" : "Add app"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
