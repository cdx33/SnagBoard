"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { mutate } from "swr";
import type { Platform } from "@shared/constants";
import { NameGate } from "@/components/app/name-gate";
import { ExportClaudeDialog } from "@/components/claude/export-claude-dialog";
import { SetupClaudeDialog, claudeHubKey } from "@/components/claude/setup-claude-dialog";
import { FinishFirstPassDialog } from "@/components/dashboard/finish-first-pass";
import { StartRoundDialog } from "@/components/dashboard/start-round-button";
import { useNameRequired } from "@/components/issues/use-name-required";
import { SendDialog } from "@/components/send/send-dialog";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import { DEFAULT_FILTERS } from "@/lib/dashboard/filters";
import {
  journeyKey,
  type JourneyAction,
  type JourneyMarkKind,
  type StageId,
} from "@/lib/journey/types";
import { sendTemplateIdSchema } from "@/lib/send/types";
import { GuideDialog } from "./guide-dialog";

/**
 * Runs journey actions (SPEC §8.4) with the app's existing dialogs: Send to…, Export for Claude (round preset),
 * Start new round, Finish first pass, the guide, and journey marks (POST + Undo toast). One provider per page.
 */

type Open =
  | { kind: "send"; template?: string }
  | { kind: "export" }
  | { kind: "start-round" }
  | { kind: "finish" }
  | { kind: "guide" }
  | { kind: "claude-setup" }
  | null;

interface JourneyActionsValue {
  run: (action: JourneyAction) => void;
  openGuide: () => void;
  openClaudeSetup: () => void;
}

const Ctx = createContext<JourneyActionsValue | null>(null);

export function useJourneyActions(): JourneyActionsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useJourneyActions needs a JourneyActionsProvider");
  return v;
}

const MARK_DONE: Record<JourneyMarkKind, [string, string]> = {
  features_skipped: ["Features skipped", "Features no longer skipped"],
  features_done: ["Features marked done", "Features no longer marked done"],
  handed_off: [
    "Marked handed off for this round",
    "No longer marked handed off",
  ],
};

export function JourneyActionsProvider({
  slug,
  round,
  platforms,
  readOnly,
  current = null,
  openCount,
  unreviewed,
  categories = [],
  features = [],
  guideRef,
  setupRef,
  setupOpen = false,
  children,
}: {
  slug: string;
  round: number;
  platforms: Platform[];
  readOnly: boolean;
  current?: StageId | null;
  openCount?: number;
  unreviewed?: number;
  categories?: { key: string; name: string }[];
  features?: { key: string; name: string }[];
  /** Filled with "open the guide" for callers outside the provider (the step view's help, tour and menu). */
  guideRef?: MutableRefObject<(() => void) | null>;
  /** Filled with "open Set up Claude project" for callers outside the provider (the step ⋯ menu). */
  setupRef?: MutableRefObject<(() => void) | null>;
  /** Open Set up Claude project on load (`?setup=claude`). */
  setupOpen?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(setupOpen ? { kind: "claude-setup" } : null);
  const { withName, gate } = useNameRequired();
  const close = useCallback(
    (o: boolean) => (o ? undefined : setOpen(null)),
    [],
  );

  const refresh = useCallback(() => {
    router.refresh();
    void mutate(journeyKey(slug));
  }, [router, slug]);

  const mark = useCallback(
    (kind: JourneyMarkKind, undo: boolean) =>
      withName(async () => {
        try {
          await postJson(`/api/p/${slug}/journey`, { mark: kind, undo });
          refresh();
          toast.success(MARK_DONE[kind][undo ? 1 : 0], {
            action: {
              label: "Undo",
              onClick: () =>
                void postJson(`/api/p/${slug}/journey`, {
                  mark: kind,
                  undo: !undo,
                }).then(refresh, () =>
                  toast.error("Couldn't undo. Try again."),
                ),
            },
          });
        } catch (err) {
          toast.error(
            err instanceof Error && err.message
              ? err.message
              : "Couldn't save that. Try again.",
          );
        }
      }),
    [slug, withName, refresh],
  );

  const run = useCallback(
    (a: JourneyAction) => {
      if (a.kind === "href") return router.push(a.href);
      if (a.kind === "mark") return mark(a.mark, a.undo === true);
      switch (a.dialog) {
        case "send":
          return setOpen({ kind: "send", template: a.template });
        case "export-claude":
          return setOpen({ kind: "export" });
        case "start-round":
          return setOpen({ kind: "start-round" });
        case "finish-first-pass":
          return setOpen({ kind: "finish" });
        case "guide":
          return setOpen({ kind: "guide" });
        case "claude-setup":
          return setOpen({ kind: "claude-setup" });
      }
    },
    [router, mark],
  );

  const value = useMemo(
    () => ({ run, openGuide: () => setOpen({ kind: "guide" }), openClaudeSetup: () => setOpen({ kind: "claude-setup" }) }),
    [run],
  );
  useEffect(() => {
    if (!guideRef) return;
    guideRef.current = value.openGuide;
    return () => {
      guideRef.current = null;
    };
  }, [guideRef, value]);
  useEffect(() => {
    if (!setupRef) return;
    setupRef.current = value.openClaudeSetup;
    return () => {
      setupRef.current = null;
    };
  }, [setupRef, value]);
  const template =
    open?.kind === "send"
      ? sendTemplateIdSchema.safeParse(open.template)
      : null;

  return (
    <Ctx.Provider value={value}>
      {children}
      {open?.kind === "send" ? (
        <SendDialog
          slug={slug}
          // Hand-off covers every open issue; the client update reads everything.
          scope={{
            kind: "filters",
            filters: {
              ...DEFAULT_FILTERS,
              status: open.template === "client-summary" ? "all" : "open",
            },
          }}
          open
          onOpenChange={close}
          readOnly={readOnly}
          initialTemplate={template?.success ? template.data : undefined}
        />
      ) : null}
      {open?.kind === "export" ? (
        <ExportClaudeDialog
          open
          onOpenChange={close}
          slug={slug}
          round={round}
          platforms={platforms}
          categories={categories}
          features={features}
        />
      ) : null}
      <StartRoundDialog
        open={open?.kind === "start-round"}
        onOpenChange={close}
        slug={slug}
        round={round}
        openCount={openCount}
        onDone={refresh}
      />
      <FinishFirstPassDialog
        open={open?.kind === "finish"}
        onOpenChange={close}
        slug={slug}
        unreviewed={unreviewed}
        onDone={refresh}
      />
      {open?.kind === "claude-setup" ? (
        <SetupClaudeDialog
          open
          onOpenChange={(o) => {
            if (o) return;
            setOpen(null);
            void mutate(claudeHubKey(slug));
          }}
          slug={slug}
        />
      ) : null}
      <GuideDialog
        open={open?.kind === "guide"}
        onOpenChange={close}
        current={current}
        onExportClaude={() => setOpen({ kind: "export" })}
      />
      <NameGate {...gate} />
    </Ctx.Provider>
  );
}

/** A journey action as a button (or a link for `href`). */
export function JourneyButton({
  action,
  variant = "outline",
  size = "sm",
  className,
  testId,
}: {
  action: JourneyAction;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
  testId?: string;
}) {
  const { run } = useJourneyActions();
  if (action.kind === "href") {
    return (
      <Button
        asChild
        variant={variant}
        size={size}
        className={className}
        data-testid={testId}
      >
        <Link href={action.href}>{action.label}</Link>
      </Button>
    );
  }
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      data-testid={testId}
      onClick={() => run(action)}
    >
      {action.label}
    </Button>
  );
}
