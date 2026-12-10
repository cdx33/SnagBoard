"use client";

import { cn } from "cn";
import { CopyIcon, DownloadIcon, LinkIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getJson, postJson } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { plural } from "@/lib/format";
import { chunks, sendApiPath, sendDownloadPath, sendLinkPath, type SendScope } from "@/lib/send/scope";
import { expectsText, isFeatureData, type SendTemplateId, type SendTemplateInfo } from "@/lib/send/types";

interface Prepared {
  key: string;
  text: string;
  numbers: number[];
}

function scopeLine(scope: SendScope): string {
  if (scope.kind === "issue") return `Issue #${scope.number}`;
  if (scope.kind === "selection") return `${plural(scope.numbers.length, "selected issue")}`;
  if (scope.kind === "screen") return "The open issues on this screen";
  return "The issues that match the current filters";
}

let templatesCache: Promise<SendTemplateInfo[]> | null = null;
function loadTemplates(slug: string): Promise<SendTemplateInfo[]> {
  templatesCache ??= getJson<{ templates: SendTemplateInfo[] }>(`/api/p/${slug}/send/templates`)
    .then((r) => r.templates)
    .catch((err: unknown) => {
      templatesCache = null;
      throw err;
    });
  return templatesCache;
}

/**
 * Send to… (SPEC §9.1): pick a task template, then Copy (instructions + data), Copy link (filtered export URL) or
 * Download. The text is fetched while the dialog is open so Copy writes the clipboard inside the click.
 * Handoff templates record the send afterwards (not for archived projects).
 */
export function SendDialog({
  slug,
  scope,
  open,
  onOpenChange,
  readOnly = false,
  initialTemplate,
}: {
  slug: string;
  scope: SendScope;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  readOnly?: boolean;
  initialTemplate?: SendTemplateId;
}) {
  const [templates, setTemplates] = useState<SendTemplateInfo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState<SendTemplateId | null>(initialTemplate ?? null);
  const [onlyNewChoice, setOnlyNewChoice] = useState<Record<string, boolean>>({});
  const [groupByFeature, setGroupByFeature] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    if (!open || templates) return;
    let live = true;
    loadTemplates(slug)
      .then((list) => {
        if (!live) return;
        setTemplates(list);
        setTemplateId((id) => id ?? list[0]?.id ?? null);
      })
      .catch((err: unknown) => live && setLoadError(err instanceof Error ? err.message : "Couldn't load the templates."));
    return () => {
      live = false;
    };
  }, [open, slug, templates]);

  const template = templates?.find((t) => t.id === templateId) ?? null;
  const onlyNew = template ? template.track && (onlyNewChoice[template.id] ?? template.onlyNew) : false;
  const featureData = template ? isFeatureData(template) : false;
  const grouped = Boolean(template?.groupByFeature && groupByFeature);
  const path = template ? sendApiPath(slug, scope, template.id, onlyNew, grouped) : null;
  const ready = prepared !== null && prepared.key === path ? prepared : null;
  const prepError = failed !== null && failed.key === path ? failed.message : null;

  useEffect(() => {
    if (!open || !path) return;
    const ctrl = new AbortController();
    getJson<{ text: string; numbers: number[] }>(path, { signal: ctrl.signal })
      .then((r) => setPrepared({ key: path, text: r.text, numbers: r.numbers }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setFailed({ key: path, message: err instanceof Error && err.message ? err.message : "Couldn't prepare the text. Try again." });
      });
    return () => ctrl.abort();
  }, [open, path]);

  const record = async (how: string) => {
    if (!template || !ready) return;
    const n = ready.numbers.length;
    const what = featureData ? `the ${template.title.toLowerCase()}` : `${plural(n, "issue")} for ${template.title}`;
    if (!template.track || readOnly || n === 0) {
      toast.success(`${how} ${what}`);
      return;
    }
    try {
      for (const part of chunks(ready.numbers)) await postJson(`/api/p/${slug}/sends`, { template: template.id, numbers: part });
      toast.success(`${how} ${what}`, { description: "Marked as sent." });
    } catch {
      toast.warning(`${how} ${what}`, { description: "Couldn't mark them as sent, so they'll show as new next time." });
    }
  };

  const onCopy = () => {
    if (!ready) return;
    void copyText(ready.text, null).then(async (ok) => {
      if (ok) await record("Copied");
    });
  };
  const onCopyLink = () => {
    if (!template || !ready) return;
    const url = `${window.location.origin}${sendLinkPath(slug, scope, template.data, onlyNew, ready.numbers)}`;
    void copyText(url, null).then(async (ok) => {
      if (ok) await record("Copied a link to");
    });
  };
  const onDownloadMd = () => {
    if (!template || !ready) return;
    const blob = new Blob([ready.text], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `snag-${template.id}-${slug}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    void record("Downloaded");
  };

  const count = ready?.numbers.length ?? null;
  const preview = useMemo(() => (ready ? ready.text.split("\n").slice(0, 40).join("\n") : ""), [ready]);
  const empty = count === 0 && !featureData;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Send to…</DialogTitle>
          <DialogDescription data-testid="send-scope">
            {featureData ? (
              "Covers all features of the project (the issue scope doesn't apply)."
            ) : (
              <>
                {scopeLine(scope)}
                {count !== null ? ` · ${plural(count, "issue")} to send` : ""}. Suggestions are never sent.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {loadError ? <p className="text-destructive text-sm">{loadError}</p> : null}
        {templates ? (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">Task</legend>
            <div role="radiogroup" aria-label="Task template" className="grid gap-1.5 sm:grid-cols-2">
              {templates.map((t) => (
                <label
                  key={t.id}
                  className={cn(
                    "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-400",
                    t.id === templateId ? "border-indigo-400 bg-indigo-50/60" : "hover:bg-neutral-50",
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <input type="radio" name="send-template" value={t.id} checked={t.id === templateId} onChange={() => setTemplateId(t.id)} className="accent-indigo-600" />
                    {t.title}
                  </span>
                  <span className="text-muted-foreground text-xs">{t.description}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : !loadError ? (
          <p className="text-muted-foreground text-sm">Loading templates…</p>
        ) : null}

        {template ? (
          <p className="text-muted-foreground text-xs" data-testid="send-expects">
            Works with {expectsText(template)}.
          </p>
        ) : null}

        {template?.track ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={onlyNew} onCheckedChange={(v) => setOnlyNewChoice((c) => ({ ...c, [template.id]: v === true }))} aria-label="Only new or changed since last send" />
            Only new or changed since last send
          </label>
        ) : null}

        {template?.groupByFeature ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={groupByFeature} onCheckedChange={(v) => setGroupByFeature(v === true)} aria-label="Group by feature" />
            Group by feature
          </label>
        ) : null}

        {template ? (
          <div className="flex flex-col gap-1">
            <p className="text-muted-foreground text-xs" aria-live="polite">
              {prepError ?? (ready ? (empty ? (onlyNew ? "Nothing new: every issue here was already sent with this task and hasn't changed." : "No issues to send. Change the filters or the selection.") : "Preview — the first lines of what Copy gives you:") : "Preparing…")}
            </p>
            {ready && !empty ? (
              <pre data-testid="send-preview" className="max-h-56 overflow-auto rounded-lg border bg-neutral-50 p-3 text-xs whitespace-pre-wrap">
                {preview}
              </pre>
            ) : null}
          </div>
        ) : null}

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!ready || empty} onClick={onDownloadMd}>
              <DownloadIcon /> .md
            </Button>
            {(featureData ? [] : (["csv", "json"] as const)).map((f) => (
              <Button key={f} variant="outline" size="sm" disabled={!ready || empty} asChild={Boolean(ready && !empty && template)}>
                {ready && !empty && template ? (
                  <a href={sendDownloadPath(slug, scope, f, onlyNew, ready.numbers)} download onClick={() => void record("Downloaded")}>
                    <DownloadIcon /> .{f}
                  </a>
                ) : (
                  <span>
                    <DownloadIcon /> .{f}
                  </span>
                )}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!ready || empty} onClick={onCopyLink}>
              <LinkIcon /> Copy link
            </Button>
            <Button disabled={!ready || empty} onClick={onCopy}>
              <CopyIcon /> Copy
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
