"use client";

import { CopyIcon, DownloadIcon, ImageIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LIMITS, PLATFORM_LABEL, type Platform } from "@shared/constants";
import { initialPlatform, platformsOf, STORE_KEY_PATTERN, type VennPlatform, type VennPlatformChoice } from "@shared/venn";
import { getJson, postJson, requestJson } from "@/lib/api-client";
import { copyImage, copyText } from "@/lib/clipboard";
import { plural } from "@/lib/format";
import { chunks, sendApiPath, vennZipPath, type SendScope } from "@/lib/send/scope";
import {
  readVennPrefs,
  readVennProjectPrefs,
  VENN_PREFS_KEY,
  vennProjectPrefsKey,
  vennSearch,
  type VennMeta,
  type VennPrefs,
  type VennProjectPrefs,
} from "@/lib/send/venn-options";

const TEMPLATE = "fix-with-venn-proposal" as const;

interface Prepared {
  key: string;
  text: string;
  numbers: number[];
  venn: VennMeta | null;
}

const cardPath = (slug: string, n: number, p: Platform | null) => `/api/p/${slug}/issues/${n}/card.png${p ? `?platform=${p}` : ""}`;

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function load<T>(key: string, read: (raw: string | null) => T): T {
  try {
    return read(typeof window === "undefined" ? null : window.localStorage.getItem(key));
  } catch {
    return read(null);
  }
}
function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode / full storage: the options just aren't remembered.
  }
}

/**
 * Fix with Venn proposal (SPEC §9.1, B19): the `snag-tasks@8` task(s) for one issue, a selection, a screen or a feature, with
 * the store, platform and output options, and Copy task · Copy image (one issue) · Download (.md + card(s), or a ZIP).
 * Copy task and Download mark the issues sent (`fix-with-venn-proposal`); Copy image doesn't.
 */
export function FixWithVennDialog({
  slug,
  scope,
  open,
  onOpenChange,
  title,
  readOnly = false,
  shownPlatform = null,
}: {
  slug: string;
  scope: SendScope;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the scope is, e.g. "SNAG-12", "3 selected issues", "Open issues on PDP". */
  title: string;
  readOnly?: boolean;
  /** Opened from the step view: the platform shown there (preselects a single issue's platform). */
  shownPlatform?: Platform | null;
}) {
  const [prefs, setPrefs] = useState<VennPrefs>(() => load(VENN_PREFS_KEY, readVennPrefs));
  const [projectPrefs, setProjectPrefs] = useState<VennProjectPrefs>(() => load(vennProjectPrefsKey(slug), readVennProjectPrefs));
  /** The platform the person picked; null = the preselection. Not remembered. */
  const [picked, setPicked] = useState<VennPlatformChoice | null>(null);
  const [storeDraft, setStoreDraft] = useState<string | null>(null);
  const [meta, setMeta] = useState<VennMeta | null>(null);
  const [savingStore, setSavingStore] = useState(false);

  const single = scope.kind === "issue";
  const preselected: VennPlatformChoice = useMemo(() => {
    if (!single) return "auto";
    const issue = meta?.issues[0];
    return issue && meta ? initialPlatform(issue, meta.platforms, shownPlatform) : "auto";
  }, [meta, shownPlatform, single]);
  const platform = picked ?? preselected;
  const store = projectPrefs.store ?? meta?.store ?? null;
  const compareList = meta?.compareStores ?? [];
  const compare = prefs.compareOn ? (projectPrefs.compare ?? compareList).filter((s) => compareList.includes(s)) : [];
  // Before the meta arrives a single issue's platform isn't known yet: ask the server for "as reported" (the same default).
  const venn = vennSearch({ platform, figmaLink: prefs.figmaLink, issueLink: prefs.issueLink, compare, submit: prefs.submit, store: projectPrefs.store });
  const path = sendApiPath(slug, scope, TEMPLATE, false, false, venn);

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const ready = prepared?.key === path ? prepared : null;
  const shown = ready ?? prepared; // keep the last preview while an option change loads
  const error = failed?.key === path ? failed.message : null;

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    getJson<{ text: string; numbers: number[]; venn?: VennMeta }>(path, { signal: ctrl.signal })
      .then((r) => {
        setPrepared({ key: path, text: r.text, numbers: r.numbers, venn: r.venn ?? null });
        if (r.venn) setMeta(r.venn);
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setFailed({ key: path, message: err instanceof Error && err.message ? err.message : "Couldn't prepare the task. Try again." });
      });
    return () => ctrl.abort();
  }, [open, path]);

  const setPref = (change: Partial<VennPrefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    save(VENN_PREFS_KEY, next);
  };
  const setProjectPref = (change: Partial<VennProjectPrefs>) => {
    const next = { ...projectPrefs, ...change };
    setProjectPrefs(next);
    save(vennProjectPrefsKey(slug), next);
  };

  const numbers = shown?.numbers ?? [];
  const singleNumber = numbers.length === 1 ? numbers[0]! : null;
  const tooMany = numbers.length > LIMITS.vennZipIssues;
  const twoPlatforms = (meta?.platforms.length ?? 0) > 1;
  const issuePlatforms = (n: number) => meta?.issues.find((i) => i.number === n)?.platforms ?? [];
  /** Card platform(s) of a single issue for the chosen platform: Both = each the issue is on. */
  const cardPlatforms = (n: number): (Platform | null)[] => {
    if (!twoPlatforms) return [null];
    const on = issuePlatforms(n);
    const chosen: VennPlatform = platform === "auto" ? initialPlatform({ platforms: on }, meta?.platforms ?? []) : platform;
    const list = platformsOf(chosen).filter((p) => on.some((x) => x.platform === p));
    if (list.length === 0) return [on[0]?.platform ?? null];
    // Copy image takes the first platform where it is still open.
    return [...list].sort((a, b) => Number(on.find((x) => x.platform === b)?.status === "open") - Number(on.find((x) => x.platform === a)?.status === "open"));
  };

  const record = async (how: string) => {
    const what = singleNumber !== null ? `SNAG-${singleNumber}` : plural(numbers.length, "task");
    if (readOnly || numbers.length === 0) {
      toast.success(`${how} ${what}`);
      return;
    }
    try {
      for (const part of chunks(numbers)) await postJson(`/api/p/${slug}/sends`, { template: TEMPLATE, numbers: part });
      toast.success(`${how} ${what}`, { description: "Marked as sent to Fix with Venn proposal." });
    } catch {
      toast.warning(`${how} ${what}`, { description: "Couldn't mark them as sent." });
    }
  };

  const onCopyTask = () => {
    if (!ready) return;
    void copyText(ready.text, null, "Couldn't copy. Use Download instead.").then(async (ok) => {
      if (ok) await record("Copied");
    });
  };
  const onCopyImage = () => {
    if (singleNumber === null) return;
    const p = cardPlatforms(singleNumber)[0] ?? null;
    void copyImage(cardPath(slug, singleNumber, p), `SNAG-${singleNumber}.png`, "Image", "Cursor");
  };
  const onDownload = () => {
    if (!ready || numbers.length === 0) return;
    if (singleNumber !== null) {
      const href = URL.createObjectURL(new Blob([ready.text], { type: "text/markdown;charset=utf-8" }));
      download(href, `SNAG-${singleNumber}.md`);
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
      const cards = cardPlatforms(singleNumber);
      for (const p of cards) download(cardPath(slug, singleNumber, p), cards.length > 1 && p ? `SNAG-${singleNumber}-${p}.png` : `SNAG-${singleNumber}.png`);
    } else {
      download(vennZipPath(slug, numbers, venn), "");
    }
    void record("Downloaded");
  };

  const draft = storeDraft ?? store ?? "";
  const draftValid = draft.trim() === "" || STORE_KEY_PATTERN.test(draft.trim().toLowerCase());
  const applyStore = () => {
    if (storeDraft === null || !draftValid) return;
    const v = storeDraft.trim().toLowerCase();
    setProjectPref({ store: v === "" || v === meta?.store ? null : v });
    setStoreDraft(null);
  };
  const saveStoreToProject = async () => {
    if (!meta || !draftValid) return;
    const v = draft.trim().toLowerCase() || null;
    setSavingStore(true);
    try {
      const r = await requestJson<{ project: { vennStoreKey: string | null; version: number } }>("PATCH", `/api/projects/${meta.projectId}`, { version: meta.version, vennStoreKey: v });
      setMeta({ ...meta, store: r.project.vennStoreKey, version: r.project.version });
      setProjectPref({ store: null });
      setStoreDraft(null);
      toast.success(v ? `Venn store saved: ${v}` : "Venn store cleared");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't save the store. Try again.");
    } finally {
      setSavingStore(false);
    }
  };

  const platformOptions: { value: VennPlatformChoice; label: string }[] = [
    ...(single ? [] : [{ value: "auto" as const, label: "As reported" }]),
    { value: "ios", label: "iOS" },
    { value: "android", label: "Android" },
    { value: "both", label: "Both" },
  ];
  const preview = shown ? shown.text.split("\n").slice(0, 60).join("\n") : "";
  const savedStoreDiffers = meta !== null && draft.trim().toLowerCase() !== (meta.store ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="venn-dialog">
        <DialogHeader>
          <DialogTitle>Fix with Venn proposal</DialogTitle>
          <DialogDescription>
            {title}
            {shown ? ` · ${plural(numbers.length, "task")}` : ""}. Paste the task into Cursor (with the Venn MCP): it checks the store config and drafts a UAT
            proposal. Duplicates are left out.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="venn-store" className="text-xs font-medium">
              Venn store (UAT)
            </label>
            <div className="flex gap-1.5">
              <Input
                id="venn-store"
                data-testid="venn-store"
                value={draft}
                placeholder="e.g. sculpted-uat"
                onChange={(e) => setStoreDraft(e.target.value)}
                onBlur={applyStore}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyStore();
                }}
                aria-invalid={!draftValid}
                className="h-8"
              />
              {meta?.team && savedStoreDiffers ? (
                <Button size="sm" variant="outline" disabled={!draftValid || savingStore} onClick={() => void saveStoreToProject()} data-testid="venn-store-save">
                  Save to project
                </Button>
              ) : null}
            </div>
            <p className="text-muted-foreground text-xs">
              {!draftValid
                ? "Use lowercase letters, digits, - and _."
                : store === null
                  ? "No store set — the task asks which one."
                  : projectPrefs.store
                    ? meta?.team
                      ? "Only in this browser until you save it to the project."
                      : "Kept in this browser for this project."
                    : "The project's store."}
            </p>
          </div>

          {twoPlatforms ? (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs font-medium">Platform</legend>
              <div role="radiogroup" aria-label="Platform" className="flex flex-wrap gap-1.5" data-testid="venn-platform">
                {platformOptions.map((o) => (
                  <label key={o.value} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50">
                    <input type="radio" name="venn-platform" value={o.value} checked={platform === o.value} onChange={() => setPicked(o.value)} className="accent-indigo-600" />
                    {o.label}
                  </label>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">
                {single ? "Preselected: where it's still open." : platform === "auto" ? "Each issue: the platforms where it's still open." : `All tasks: ${platform === "both" ? "iOS and Android" : PLATFORM_LABEL[platform]}.`}
              </p>
            </fieldset>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox checked={prefs.figmaLink} onCheckedChange={(v) => setPref({ figmaLink: v === true })} data-testid="venn-opt-figma" />
            Include Figma layer link
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={prefs.issueLink} onCheckedChange={(v) => setPref({ issueLink: v === true })} data-testid="venn-opt-issue" />
            Include Snagboard issue link
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={prefs.compareOn} onCheckedChange={(v) => setPref({ compareOn: v === true })} data-testid="venn-opt-compare" />
            Compare with other apps
          </label>
          {prefs.compareOn ? (
            <div className="ml-6 flex flex-wrap gap-x-3 gap-y-1 text-xs" data-testid="venn-compare-stores">
              {compareList.length === 0 ? (
                <span className="text-muted-foreground">No comparison stores yet — the team adds them in Dashboard → Outputs → Venn store.</span>
              ) : (
                compareList.map((s) => (
                  <label key={s} className="flex items-center gap-1.5">
                    <Checkbox
                      checked={compare.includes(s)}
                      onCheckedChange={(v) => setProjectPref({ compare: v === true ? [...compare, s] : compare.filter((x) => x !== s) })}
                    />
                    {s}
                  </label>
                ))
              )}
            </div>
          ) : null}
          <label className="flex items-center gap-2">
            <Checkbox checked={prefs.submit} onCheckedChange={(v) => setPref({ submit: v === true })} data-testid="venn-opt-submit" />
            Submit for review automatically
            <span className="text-muted-foreground text-xs">{prefs.submit ? "(submit_proposal, then the review URL)" : "(off: a draft, then waits for your OK)"}</span>
          </label>
        </div>

        <p className="text-muted-foreground text-xs" aria-live="polite">
          {error ?? (shown ? (numbers.length === 0 ? "No open issues to fix here." : ready ? "Preview:" : "Updating…") : "Preparing…")}
        </p>
        {shown && numbers.length > 0 ? (
          <pre data-testid="venn-preview" className="max-h-72 overflow-auto rounded-lg border bg-neutral-50 p-3 text-xs whitespace-pre-wrap">
            {preview}
          </pre>
        ) : null}
        {tooMany ? (
          <p className="text-xs text-amber-800">
            Download takes at most {LIMITS.vennZipIssues} issues; Copy task works for all {numbers.length}.
          </p>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Tip: add the{" "}
          <Link href={`/p/${slug}/cursor-rules`} className="underline underline-offset-2">
            Cursor rules
          </Link>{" "}
          once, so Cursor investigates first, drafts proposals and ends with lines to paste back (Paste from Claude).
        </p>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" disabled={!ready || numbers.length === 0 || tooMany} onClick={onDownload} data-testid="venn-download">
            <DownloadIcon /> {singleNumber !== null ? "Download" : "Download ZIP"}
          </Button>
          {singleNumber !== null ? (
            <Button variant="outline" onClick={onCopyImage} data-testid="venn-copy-image">
              <ImageIcon /> Copy image
            </Button>
          ) : null}
          <Button disabled={!ready || numbers.length === 0} onClick={onCopyTask} data-testid="venn-copy-task">
            <CopyIcon /> Copy task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
