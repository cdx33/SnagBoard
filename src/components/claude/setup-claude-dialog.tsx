"use client";

import { CheckIcon, CopyIcon, DownloadIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { getJson, postJson } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { claudeProjectName, customInstructions, firstQuestion } from "@/lib/claude-setup/instructions";
import { SETUP_STEPS, SETUP_STEP_TITLE, setupDoneCount, staleText, type ClaudeHubState, type SetupStep } from "@/lib/claude-setup/types";
import { BASELINE_PRESET_LABEL } from "@/lib/claude/options";
import { cn } from "@/lib/utils";

export const claudeHubKey = (slug: string) => `/api/p/${slug}/claude-hub`;

export function useClaudeHub(slug: string, enabled = true) {
  return useSWR(enabled ? claudeHubKey(slug) : null, (url: string) => getJson<ClaudeHubState>(url), { revalidateOnFocus: false });
}

interface BaselineEstimate {
  text: string;
  tokens: number;
  issues: number;
  files?: string[];
}

interface HubTest {
  ok: boolean;
  message: string;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function CopyBox({ text, label, testId, rows = 1 }: { text: string; label: string; testId: string; rows?: number }) {
  return (
    <div className="flex items-start gap-2">
      {rows > 1 ? (
        <textarea readOnly value={text} rows={rows} className="bg-muted/40 min-w-0 flex-1 rounded-md border p-2 font-mono text-xs" data-testid={`${testId}-text`} />
      ) : (
        <code className="bg-muted/40 min-w-0 flex-1 truncate rounded-md border px-2 py-1.5 text-sm" data-testid={`${testId}-text`}>
          {text}
        </code>
      )}
      <Button variant="outline" size="sm" onClick={() => void copyText(text, `${label} copied`)} data-testid={testId}>
        <CopyIcon /> Copy
      </Button>
    </div>
  );
}

/**
 * Set up Claude project (SPEC §8.7): five steps, each with a tick stored per project. Link holders can do everything
 * but enable / rotate the hub key and see its URL.
 */
export function SetupClaudeDialog({ open, onOpenChange, slug }: { open: boolean; onOpenChange: (open: boolean) => void; slug: string }) {
  const { data, mutate } = useClaudeHub(slug, open);
  const [picked, setStep] = useState<SetupStep | null>(null);
  // Until a step is picked: the first one not done yet.
  const step: SetupStep = picked ?? (data ? (SETUP_STEPS.find((x) => !data.steps[x]) ?? "project") : "project");
  const [estimate, setEstimate] = useState<BaselineEstimate | null>(null);
  const [test, setTest] = useState<HubTest | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || step !== "baseline") return;
    const ctrl = new AbortController();
    getJson<BaselineEstimate>(`/api/p/${slug}/claude/estimate?preset=baseline`, { signal: ctrl.signal }).then(setEstimate, () => undefined);
    return () => ctrl.abort();
  }, [open, step, slug]);

  const tick = async (s: SetupStep, done: boolean) => {
    setStep(s); // stay on this step once it is ticked
    try {
      await mutate(await postJson<ClaudeHubState>(`${claudeHubKey(slug)}/steps`, { step: s, done }), { revalidate: false });
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't save that. Try again.");
    }
  };

  const hubAction = async (action: "enable" | "disable" | "rotate") => {
    if (action === "rotate" && !window.confirm("Make a new hub link? The old link stops working at once; update the Claude Project's instructions.")) return;
    setBusy(true);
    try {
      await mutate(await postJson<ClaudeHubState>(claudeHubKey(slug), { action }), { revalidate: false });
      setTest(null);
      toast.success(action === "enable" ? "Live hub on" : action === "disable" ? "Live hub off" : "New hub link made — copy the instructions again");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't change the hub. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const testHub = async () => {
    setTest(null);
    try {
      setTest(await postJson<HubTest>(`${claudeHubKey(slug)}/test`, {}));
    } catch {
      setTest({ ok: false, message: "Couldn't run the test. Check your connection and try again." });
    }
  };

  const at = SETUP_STEPS.indexOf(step);
  const done = data ? setupDoneCount(data.steps) : 0;
  const stale = data ? staleText(data, data.project.round) : null;
  const name = data?.project.name ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto sm:max-w-2xl" data-testid="setup-claude">
        <DialogHeader>
          <DialogTitle>Set up Claude project</DialogTitle>
          <DialogDescription>
            A Claude Project with a baseline in its Knowledge and the live hub for current numbers. {done} of {SETUP_STEPS.length} done.
          </DialogDescription>
        </DialogHeader>

        <ol className="flex flex-wrap gap-1" aria-label="Steps">
          {SETUP_STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => setStep(s)}
                aria-current={s === step ? "step" : undefined}
                data-testid={`setup-step-${s}`}
                data-done={data?.steps[s] ? "true" : "false"}
                className={cn(
                  "flex items-center gap-1 rounded-md border px-2 py-1 text-xs",
                  s === step ? "border-indigo-600 bg-indigo-50" : "border-transparent hover:bg-neutral-50",
                )}
              >
                {data?.steps[s] ? <CheckIcon className="size-3.5 text-green-700" aria-label="done" /> : <span className="text-muted-foreground">{i + 1}.</span>}
                {SETUP_STEP_TITLE[s]}
              </button>
            </li>
          ))}
        </ol>

        {!data ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : (
          <section className="flex flex-col gap-3 text-sm" data-testid={`setup-panel-${step}`}>
            <h3 className="font-medium">
              {at + 1}. {SETUP_STEP_TITLE[step]}
            </h3>

            {step === "project" ? (
              <>
                <p>
                  In Claude (claude.ai), open <b>Projects</b> → <b>Create project</b> and give it this name:
                </p>
                <CopyBox text={claudeProjectName(name)} label="Name" testId="copy-project-name" />
                <p className="text-muted-foreground text-xs">Done when: the empty project is open in Claude.</p>
              </>
            ) : null}

            {step === "instructions" ? (
              <>
                <p>
                  In the Claude Project, open <b>Instructions</b> (Set project instructions) and paste this:
                </p>
                <CopyBox text={customInstructions({ name, slug, platforms: data.project.platforms, hubUrl: data.enabled ? data.url : null })} label="Instructions" testId="copy-instructions" rows={10} />
                {!data.enabled || !data.url ? (
                  <p className="text-amber-800" data-testid="instructions-no-hub">
                    {data.isTeam ? "The hub link is still a placeholder: turn on the live hub in step 4, then copy again." : "The hub link is a placeholder: ask your team to enable the live hub, then copy again."}
                  </p>
                ) : null}
                <p className="text-muted-foreground text-xs">Done when: the instructions are saved in the Claude Project.</p>
              </>
            ) : null}

            {step === "baseline" ? (
              <>
                <p>
                  Download the <b>{BASELINE_PRESET_LABEL}</b> ZIP (open issues, full text, a card per issue), unzip it and upload <b>every file</b> to the
                  Project&apos;s Knowledge.
                </p>
                <p className="text-muted-foreground" data-testid="baseline-estimate">
                  {estimate ? estimate.text : "Estimating…"}
                </p>
                {data.baseline ? (
                  <p data-testid="baseline-last">
                    Last baseline: {when(data.baseline.at)}
                    {data.baseline.by ? ` by ${data.baseline.by}` : ""} (round {data.baseline.round}). <b>Delete the old baseline files from Knowledge first.</b>
                  </p>
                ) : null}
                {stale ? (
                  <p className="text-amber-800" data-testid="baseline-stale">
                    {stale}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <a href={`/api/p/${slug}/claude.zip?preset=baseline`} download data-testid="baseline-download" onClick={() => window.setTimeout(() => void mutate(), 2500)}>
                      <DownloadIcon /> Download baseline ZIP
                    </a>
                  </Button>
                </div>
                {estimate?.files ? (
                  <details open={estimate.files.length <= 12}>
                    <summary className="cursor-pointer">Upload these {estimate.files.length} files (flat — no folders)</summary>
                    <ul className="mt-1 columns-2 font-mono text-xs sm:columns-3" data-testid="baseline-files">
                      {estimate.files.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                <p className="text-muted-foreground text-xs">Done when: Knowledge lists README.md, overview.md, issues.md, tasks.md, activity.md, data.json and the SNAG-n.png cards.</p>
              </>
            ) : null}

            {step === "hub" ? (
              <>
                <p>The live hub gives Claude current numbers, status and history at a private link. Only the team can turn it on.</p>
                {data.isTeam ? (
                  <>
                    {data.enabled && data.url ? (
                      <>
                        <CopyBox text={data.url} label="Hub link" testId="copy-hub-url" />
                        <p className="text-muted-foreground text-xs" data-testid="hub-last-used">
                          {data.lastUsedAt ? `Last used ${when(data.lastUsedAt)}` : "Not used yet"}
                          {data.keyCreatedAt ? ` · link made ${when(data.keyCreatedAt)}` : ""}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" onClick={() => void testHub()} data-testid="hub-test">
                            Test hub
                          </Button>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => void hubAction("rotate")} data-testid="hub-rotate">
                            <RefreshCwIcon /> New link
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void hubAction("disable")} data-testid="hub-disable">
                            Turn off
                          </Button>
                        </div>
                        {test ? (
                          <p className={test.ok ? "text-green-800" : "text-red-700"} data-testid="hub-test-result">
                            {test.message}
                          </p>
                        ) : null}
                        <p className="text-muted-foreground text-xs">
                          Claude must reach this link from the internet: use the production address, not a protected preview.
                        </p>
                        <details className="text-xs" data-testid="hub-troubleshoot">
                          <summary className="cursor-pointer">Claude says it can&apos;t fetch the link?</summary>
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            <li>Test hub must say Reachable. It checks robots.txt for Claude-User and loads the page like Claude does.</li>
                            <li>Paste the link into the chat as a plain URL, and turn on web search / &quot;Allow Claude to fetch pages&quot; if it asks.</li>
                            <li>In Vercel → Firewall, no bot protection or &quot;Attack Challenge Mode&quot; may cover /c/*.</li>
                            <li>Still blocked? Upload the baseline ZIP to Knowledge: it works without the link.</li>
                          </ul>
                        </details>
                      </>
                    ) : (
                      <Button size="sm" disabled={busy} onClick={() => void hubAction("enable")} data-testid="hub-enable">
                        Turn on live hub
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-amber-800" data-testid="hub-ask-team">
                    Ask your team to enable the live hub{data.enabled ? " and send you the instructions" : ""}.
                  </p>
                )}
                <p className="text-muted-foreground text-xs">Done when: Test hub says Reachable and the instructions contain the hub link.</p>
              </>
            ) : null}

            {step === "question" ? (
              <>
                <p>Start a chat in the Claude Project and ask:</p>
                <CopyBox text={firstQuestion(name)} label="Question" testId="copy-first-question" rows={3} />
                <p className="text-muted-foreground text-xs">Done when: Claude answers with the numbers per platform and names SNAG-n issues.</p>
              </>
            ) : null}

            <div className="flex items-center gap-2 border-t pt-3">
              <Checkbox id={`setup-done-${step}`} checked={Boolean(data.steps[step])} onCheckedChange={(v) => void tick(step, v === true)} data-testid="setup-done" />
              <Label htmlFor={`setup-done-${step}`}>Done</Label>
              {data.steps[step] ? <span className="text-muted-foreground text-xs">by {data.steps[step]!.by}</span> : null}
            </div>
          </section>
        )}

        <DialogFooter className="flex-row justify-between gap-2">
          <Button variant="ghost" disabled={at === 0} onClick={() => setStep(SETUP_STEPS[at - 1]!)}>
            Back
          </Button>
          {at < SETUP_STEPS.length - 1 ? (
            <Button onClick={() => setStep(SETUP_STEPS[at + 1]!)} data-testid="setup-next">
              Next
            </Button>
          ) : (
            <Button onClick={() => onOpenChange(false)}>Close</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
