"use client";

import { cn } from "cn";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CopyIcon, KeyboardIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { isProjectSlug } from "@shared/slug";
import { ShortcutsDialog } from "@/components/step/shortcuts-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyText } from "@/lib/clipboard";
import { checkFigmaLink, FIGMA_LINK_HINT, ROUND_QUESTION, use01Prompt, USE04_PROMPT } from "@/lib/guide/prompts";
import {
  FIGMA_TOKEN_SCOPES,
  GUIDE_STEPS,
  GUIDE_STEP_IDS,
  GUIDE_STORAGE_KEY,
  initialStep,
  neighbour,
  parseDone,
  slugFromLink,
  stepIndex,
  toggleDone,
  type GuideStepId,
} from "@/lib/guide/steps";

// ---------- done marks in localStorage (per browser) ----------

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function readRaw(): string | null {
  try {
    return window.localStorage.getItem(GUIDE_STORAGE_KEY);
  } catch {
    return null;
  }
}
function writeDone(done: readonly GuideStepId[]) {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(done));
  } catch {
    // Private mode: the marks just don't stick.
  }
  listeners.forEach((l) => l());
}

function useGuideDone(): GuideStepId[] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  return useMemo(() => parseDone(raw), [raw]);
}

// ---------- pieces ----------

function CopyRow({ text, label, testId, block = false }: { text: string; label: string; testId: string; block?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      {block ? (
        <pre className="bg-muted/40 max-h-48 min-w-0 flex-1 overflow-auto rounded-md border p-2 text-xs whitespace-pre-wrap" data-testid={`${testId}-text`}>
          {text}
        </pre>
      ) : (
        <code className="bg-muted/40 min-w-0 flex-1 rounded-md border px-2 py-1.5 text-sm break-all" data-testid={`${testId}-text`}>
          {text}
        </code>
      )}
      <Button variant="outline" size="sm" onClick={() => void copyText(text, `${label} copied`)} data-testid={testId}>
        <CopyIcon /> Copy
      </Button>
    </div>
  );
}

function PackageStep() {
  const [link, setLink] = useState("");
  const check = checkFigmaLink(link);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="guide-figma-link">Figma page link</Label>
      <Input id="guide-figma-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.figma.com/design/…?node-id=…" data-testid="guide-figma-link" />
      {check === "no-node" || check === "not-figma" ? (
        <p className="text-xs text-amber-800" data-testid="guide-figma-warning">
          {FIGMA_LINK_HINT[check]}
        </p>
      ) : null}
      <CopyRow text={use01Prompt(link)} label="Prompt" testId="guide-copy-use01" />
    </div>
  );
}

function ClaudeStep({ isTeam, projects }: { isTeam: boolean; projects: { slug: string; name: string }[] }) {
  const [picked, setPicked] = useState(projects[0]?.slug ?? "");
  const [pasted, setPasted] = useState("");
  const slug = isTeam && projects.length > 0 ? picked : slugFromLink(pasted, isProjectSlug);
  return (
    <div className="flex flex-wrap items-end gap-2">
      {isTeam && projects.length > 0 ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="guide-project">Project</Label>
          <select id="guide-project" value={picked} onChange={(e) => setPicked(e.target.value)} className="border-input h-8 rounded-md border bg-transparent px-2 text-sm" data-testid="guide-project">
            {projects.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <Label htmlFor="guide-project-link">Your project link</Label>
          <Input id="guide-project-link" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://…/p/…" data-testid="guide-project-link" />
        </div>
      )}
      {slug ? (
        <Button asChild>
          <Link href={`/p/${slug}/dashboard?setup=claude`} data-testid="guide-open-setup">
            Open Set up Claude project
          </Link>
        </Button>
      ) : (
        <Button disabled>Open Set up Claude project</Button>
      )}
    </div>
  );
}

function StepActions({ id, isTeam, projects, onShortcuts }: { id: GuideStepId; isTeam: boolean; projects: { slug: string; name: string }[]; onShortcuts: () => void }) {
  switch (id) {
    case "prepare":
      return (
        <div className="flex flex-col gap-2">
          <CopyRow text={FIGMA_TOKEN_SCOPES} label="Scopes" testId="guide-copy-scopes" />
          <CopyRow text="FIGMA_TOKEN" label="Variable name" testId="guide-copy-token-name" />
        </div>
      );
    case "integrations":
      return (
        <div className="flex flex-col gap-2">
          <CopyRow text={USE04_PROMPT} label="Prompt" testId="guide-copy-use04" block />
          {isTeam ? (
            <Button asChild variant="outline" size="sm" className="self-start">
              <Link href="/catalogue">Open the feature catalogue</Link>
            </Button>
          ) : (
            <p className="text-muted-foreground text-xs">Importing into the catalogue needs the team passcode.</p>
          )}
        </div>
      );
    case "package":
      return <PackageStep />;
    case "import":
      return isTeam ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/import">Open import</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/import?demo=1" data-testid="guide-demo">
              Try it with the demo package
            </Link>
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">Importing needs the team passcode: unlock below, or ask your team for the project link.</p>
      );
    case "snag":
      return (
        <Button variant="outline" size="sm" className="self-start" onClick={onShortcuts} data-testid="guide-shortcuts">
          <KeyboardIcon /> Tools &amp; shortcuts
        </Button>
      );
    case "claude":
      return <ClaudeStep isTeam={isTeam} projects={projects} />;
    case "rounds":
      return <CopyRow text={ROUND_QUESTION} label="Question" testId="guide-copy-round" />;
  }
}

/**
 * Getting started guide (SPEC §8.6): one step per screen, Back / Next, dots, Mark done per browser, `?guide=<id>`.
 * `collapsible` (team home): a header that folds it away; open until every step is done.
 */
export function GettingStarted({
  isTeam,
  projects = [],
  initial = null,
  collapsible = false,
}: {
  isTeam: boolean;
  projects?: { slug: string; name: string }[];
  /** `?guide=` from the URL. */
  initial?: string | null;
  collapsible?: boolean;
}) {
  const done = useGuideDone();
  const [picked, setPicked] = useState<GuideStepId | null>(null);
  const [expanded, setExpanded] = useState<boolean | null>(initial ? true : null);
  const [shortcuts, setShortcuts] = useState(false);
  const id = picked ?? initialStep(initial, done);
  const step = GUIDE_STEPS[stepIndex(id)]!;
  const allDone = done.length === GUIDE_STEP_IDS.length;
  const open = !collapsible || (expanded ?? !allDone);

  const go = useCallback((next: GuideStepId) => {
    setPicked(next);
    const url = new URL(window.location.href);
    url.searchParams.set("guide", next);
    window.history.replaceState(null, "", url);
  }, []);

  const prev = neighbour(id, -1);
  const next = neighbour(id, 1);
  const isDone = done.includes(id);

  return (
    <section aria-labelledby="guide-heading" className="flex flex-col gap-4 rounded-xl border bg-white p-4" data-testid="getting-started">
      <div className="flex items-center gap-2">
        {collapsible ? (
          <button type="button" onClick={() => setExpanded(!open)} aria-expanded={open} className="flex items-center gap-1 font-medium" data-testid="guide-toggle">
            {open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
            <span id="guide-heading">Getting started</span>
          </button>
        ) : (
          <h2 id="guide-heading" className="font-medium">
            Getting started
          </h2>
        )}
        <span className="text-muted-foreground text-sm">
          {allDone ? "All steps done ✓" : `${done.length} of ${GUIDE_STEP_IDS.length} done`} · from a Figma link to Claude
        </span>
      </div>

      {open ? (
        <>
          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Guide steps">
            {GUIDE_STEPS.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => go(s.id)}
                  aria-label={`Step ${i + 1}: ${s.title}${done.includes(s.id) ? " (done)" : ""}`}
                  aria-current={s.id === id ? "step" : undefined}
                  data-testid={`guide-dot-${s.id}`}
                  data-done={done.includes(s.id) ? "true" : "false"}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full border text-xs font-medium focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none",
                    s.id === id ? "border-indigo-600 bg-indigo-600 text-white" : done.includes(s.id) ? "border-green-600 bg-green-50 text-green-800" : "hover:bg-neutral-50",
                  )}
                >
                  {done.includes(s.id) && s.id !== id ? <CheckIcon className="size-3.5" /> : i + 1}
                </button>
              </li>
            ))}
          </ol>

          <div className="flex flex-col gap-3" data-testid={`guide-step-${id}`}>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-muted-foreground text-xs">
                Step {stepIndex(id) + 1} of {GUIDE_STEP_IDS.length}
              </span>
              <h3 className="text-lg font-semibold" data-testid="guide-title">
                {step.title}
              </h3>
              <span className="flex gap-1">
                {step.where.map((w) => (
                  <span key={w} className="rounded-full border bg-neutral-50 px-2 py-0.5 text-xs">
                    {w}
                  </span>
                ))}
              </span>
            </div>
            <p className="text-sm">
              {step.what[0]}
              <br />
              <span className="text-muted-foreground">{step.what[1]}</span>
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {step.how.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
            <StepActions id={id} isTeam={isTeam} projects={projects} onShortcuts={() => setShortcuts(true)} />
            <p className="text-sm">
              <span className="font-medium">Done when </span>
              {step.doneWhen}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button variant="ghost" disabled={!prev} onClick={() => prev && go(prev)} data-testid="guide-back">
              Back
            </Button>
            <Button variant={isDone ? "outline" : "secondary"} onClick={() => writeDone(toggleDone(done, id))} data-testid="guide-mark-done" aria-pressed={isDone}>
              {isDone ? (
                <>
                  <CheckIcon /> Done · Undo
                </>
              ) : (
                "Mark done"
              )}
            </Button>
            <Button className="ml-auto" disabled={!next} onClick={() => next && go(next)} data-testid="guide-next">
              Next
            </Button>
          </div>
        </>
      ) : null}
      <ShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />
    </section>
  );
}
