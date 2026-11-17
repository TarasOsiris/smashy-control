import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Copy, ExternalLink, LoaderCircle, OctagonAlert, RefreshCw, Sparkles, TriangleAlert, X } from "lucide-react"
import { api } from "@/lib/api"
import type { App } from "@/lib/applog"
import { relative } from "@/lib/format"
import type { Review } from "@/lib/insights"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/toaster"

/** Google Play refuses longer replies; App Store Connect takes up to 5,970 characters. */
export const REPLY_LIMIT: Record<Review["store"], number> = { play: 350, app_store: 5970 }
export type ReplyResult = { reply: string; language: string; check: string[] }
export type ReplyJob = {
  status: "none" | "queued" | "running" | "done" | "failed"
  job: { id: number; requested: number; started: number; finished: number; error: string } | null
  analysis: { id: number; generated: number; model: string; result: ReplyResult | null } | null
  runnerOnline: boolean
}
export const reviewKey = (r: Review) => `${r.store}:${r.id}`
const path = (app: App, r: Review) => `/api/review/reply?app=${app.id}&id=${encodeURIComponent(reviewKey(r))}`

/** Where the owner posts the reply: the app's ratings and reviews in App Store Connect, or the Play Console. */
export function consoleLink(app: App, r: Review) {
  return r.store === "app_store" ? (app.ascId ? `https://appstoreconnect.apple.com/apps/${app.ascId}/distribution/activity/ios/ratingsResponses` : "https://appstoreconnect.apple.com/apps") : "https://play.google.com/console"
}

/**
 * A reply to one review, drafted by Codex on the host from the review and the app's recent fixes and release notes. The
 * owner edits it, copies it and posts it in the store's console: the panel holds no store credentials, so it never posts.
 */
export function ReplyDraft({ app, review, onClose }: { app: App; review: Review; onClose: () => void }) {
  const client = useQueryClient(), toast = useToast(), key = ["reply", app.id, reviewKey(review)]
  const query = useQuery({ queryKey: key, queryFn: () => api<ReplyJob>(path(app, review)), refetchInterval: (q) => (q.state.data?.status === "queued" || q.state.data?.status === "running" ? 3000 : false) })
  const [asking, setAsking] = useState(false), [text, setText] = useState<string | null>(null), asked = useRef(false)
  const draft = async () => {
    setAsking(true)
    try { client.setQueryData(key, await api<ReplyJob>(path(app, review), { method: "POST" })); setText(null) }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn’t ask for a draft.", true) }
    finally { setAsking(false) }
  }
  // Opening the panel asks for a draft unless one was written (or is being written) before.
  useEffect(() => { if (query.data?.status === "none" && !asked.current) { asked.current = true; void draft() } })
  const a = query.data, working = a?.status === "queued" || a?.status === "running", written = a?.analysis?.result ?? null
  const reply = text ?? written?.reply ?? "", limit = REPLY_LIMIT[review.store], over = reply.length > limit
  const copy = async () => { try { await navigator.clipboard.writeText(reply); toast("Reply copied. Paste it in the store’s console.") } catch { toast("Couldn’t copy the reply.", true) } }
  return (
    <div className="reply-draft mt-3 rounded-md border bg-muted/30 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Sparkles className="size-3.5" aria-hidden /><span className="font-medium text-foreground">Reply draft</span>
        {written && a?.analysis && <span>by Codex{a.analysis.model ? ` ${a.analysis.model}` : ""}, {relative(a.analysis.generated)}{written.language ? ` · ${written.language}` : ""}</span>}
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close the draft" onClick={onClose}><X /></Button>
      </div>
      {!a && !query.error && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading…</p>}
      {query.error && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
      {working && (
        <p role="status" className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 shrink-0 animate-spin" />
          {a?.status === "running" ? "Codex is writing the reply. This takes a minute or two." : a?.runnerOnline ? "Waiting for Codex…" : "Waiting for the host’s AI runner, which hasn’t checked in lately."}
        </p>
      )}
      {a?.status === "failed" && (
        <Alert variant="destructive" className="mb-2"><OctagonAlert /><AlertDescription className="flex flex-wrap items-center gap-2">{a.job?.error || "The draft failed."}<Button variant="outline" size="sm" onClick={draft} disabled={asking}>Try again</Button></AlertDescription></Alert>
      )}
      {written && (
        <>
          <Textarea value={reply} onChange={(e) => setText(e.target.value)} aria-label="Reply" rows={Math.min(8, Math.max(3, Math.ceil(reply.length / 90)))} className="bg-background" />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={cn("text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>{reply.length} / {limit}{over && review.store === "play" ? " — Google Play refuses longer replies" : ""}</span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={draft} disabled={asking || working}>{working ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Redraft</Button>
              <Button variant="outline" size="sm" onClick={copy} disabled={!reply}><Copy />Copy</Button>
              <Button asChild size="sm"><a href={consoleLink(app, review)} target="_blank" rel="noopener noreferrer"><ExternalLink />{review.store === "play" ? "Open Play Console" : "Open App Store Connect"}</a></Button>
            </div>
          </div>
          {written.check?.length > 0 && (
            <ul className="mt-2 grid gap-1 text-xs text-amber-700 dark:text-amber-300">
              {written.check.map((c) => <li key={c} className="flex items-start gap-1.5"><TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />Check before posting: {c}</li>)}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
