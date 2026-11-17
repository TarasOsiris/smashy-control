import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Copy, ExternalLink, LoaderCircle, OctagonAlert, RefreshCw, Sparkles, TriangleAlert, X } from "lucide-react"
import { api } from "@/lib/api"
import type { AiJob } from "@/lib/customers"
import { useAiJob } from "@/lib/queries"
import { relative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/toaster"

/**
 * Asks Codex for a new job at `path` (a POST) and puts the answer in the job's query; a failure becomes a toast.
 * `ask` resolves to whether the request went through.
 */
export function useAskCodex(queryKey: unknown[], path: string) {
  const client = useQueryClient(), toast = useToast(), [asking, setAsking] = useState(false)
  const ask = async () => {
    setAsking(true)
    try { client.setQueryData(queryKey, await api<AiJob<unknown>>(path, { method: "POST" })); return true }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn’t ask Codex.", true); return false }
    finally { setAsking(false) }
  }
  return { ask, asking }
}
/** Whether Codex has the job queued or is writing it. */
export const isWorking = (a?: AiJob<unknown>) => a?.status === "queued" || a?.status === "running"
/** What a waiting job is doing: Codex writing it ("writing", "ranking the changes"), waiting for Codex, or for a runner that seems gone. */
export const waitingText = (a: AiJob<unknown>, doing: string) =>
  a.status === "running" ? `Codex is ${doing}. This takes a minute or two.` : a.runnerOnline ? "Waiting for Codex…" : "Waiting for the host’s AI runner, which hasn’t checked in lately."

/** Text Codex drafts for the owner to paste into a store's console, with what to check first. */
type DraftResult = { check: string[] }
type Props<R extends DraftResult> = {
  title: string; label: string
  /** The job's query key and path: a GET loads the newest draft, a POST asks for a new one. */
  queryKey: unknown[]; path: string
  /** The draft's text, and a short fact shown with who wrote it (its language). */
  text: (r: R) => string; meta?: (r: R) => string | undefined
  /** The store's limit in characters, and what to say past it. */
  limit: number; overNote?: string
  copied: string; link?: { href: string; label: string }
  onClose: () => void
}

/**
 * A draft Codex writes on the host: opening it asks for one unless one was written (or is being written) before. The
 * owner edits it, copies it and posts it in the store's console; the panel holds no store credentials, so it never posts.
 */
export function AiDraft<R extends DraftResult>({ title, label, queryKey, path, text: textOf, meta, limit, overNote, copied, link, onClose }: Props<R>) {
  const toast = useToast(), query = useAiJob<R>(queryKey, path), { ask, asking } = useAskCodex(queryKey, path)
  const [text, setText] = useState<string | null>(null), asked = useRef(false)
  const draft = async () => { if (await ask()) setText(null) }
  useEffect(() => { if (query.data?.status === "none" && !asked.current) { asked.current = true; void draft() } })
  const a = query.data, working = isWorking(a), written = a?.analysis?.result ?? null
  const value = text ?? (written ? textOf(written) : ""), length = [...value].length, over = length > limit, fact = written && meta?.(written)
  const copy = async () => { try { await navigator.clipboard.writeText(value); toast(copied) } catch { toast("Couldn’t copy it.", true) } }
  return (
    <div className="ai-draft mt-3 rounded-md border bg-muted/30 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Sparkles className="size-3.5" aria-hidden /><span className="font-medium text-foreground">{title}</span>
        {written && a?.analysis && <span>by Codex{a.analysis.model ? ` ${a.analysis.model}` : ""}, {relative(a.analysis.generated)}{fact ? ` · ${fact}` : ""}</span>}
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close the draft" onClick={onClose}><X /></Button>
      </div>
      {!a && !query.error && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading…</p>}
      {query.error && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
      {working && (
        <p role="status" className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 shrink-0 animate-spin" />
          {waitingText(a!, "writing")}
        </p>
      )}
      {a?.status === "none" && asked.current && !asking && <Button variant="outline" size="sm" onClick={draft}><RefreshCw />Ask Codex again</Button>}
      {a?.status === "failed" && (
        <Alert variant="destructive" className="mb-2"><OctagonAlert /><AlertDescription className="flex flex-wrap items-center gap-2">{a.job?.error || "The draft failed."}<Button variant="outline" size="sm" onClick={draft} disabled={asking}>Try again</Button></AlertDescription></Alert>
      )}
      {written && (
        <>
          <Textarea value={value} onChange={(e) => setText(e.target.value)} aria-label={label} rows={Math.min(10, Math.max(3, value.split("\n").length, Math.ceil(length / 90)))} className="bg-background" />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={cn("text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>{length} / {limit}{over && overNote ? ` — ${overNote}` : ""}</span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={draft} disabled={asking || working}>{working ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Redraft</Button>
              <Button variant="outline" size="sm" onClick={copy} disabled={!value}><Copy />Copy</Button>
              {link && <Button asChild size="sm"><a href={link.href} target="_blank" rel="noopener noreferrer"><ExternalLink />{link.label}</a></Button>}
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
