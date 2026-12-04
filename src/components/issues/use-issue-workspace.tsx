"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";
import type { Annotations } from "@shared/package-schema";
import { NameGate } from "@/components/app/name-gate";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiRequestError, getJson } from "@/lib/api-client";
import { belongsTo, elementSuggestions, geometryCenter, isActive, matchesFilter, type CanvasFilter, type ListFilter } from "@/lib/issues/rules";
import { issueLink, issuePath, type IssueDto, type IssueGeometry, type IssueWithReplies } from "@/lib/issues/types";
import type { Point } from "@/lib/step/coords";
import type { StepBuildShot, StepScreen } from "@/lib/step/types";
import type { CanvasCoords, CanvasTarget, CanvasTool } from "@/components/step/canvas-coords";
import { DraftPopover, EMPTY_DRAFT, isDirty, type DraftValues } from "./draft-popover";
import { IssueLayer } from "./issue-layer";
import { IssueList } from "./issue-list";
import { ThreadPopover } from "./thread-popover";
import { useNameRequired } from "./use-name-required";
import { useScreenIssues } from "./use-screen-issues";

interface Draft {
  screenKey: string;
  target: CanvasTarget;
  buildShotId: string | null;
  geometry: IssueGeometry;
  /** Normalised point used for element suggestions. */
  at: Point;
  values: DraftValues;
  /** Remounts the popover (e.g. reopening after a failed save). */
  nonce: number;
}

let draftNonce = 0;

/**
 * Everything about issues on the step view (B05): the screen's issues, the Comment/Hand tool, the
 * unsaved draft, the open thread (mirrored in `?issue=`), the side-panel list and the dialogs.
 */
export function useIssueWorkspace({
  slug,
  screen,
  shownShot,
  initial,
  annotations,
  canvasFilter,
  listFilter,
  setPrefs,
  readOnly,
  coordsRef,
  onViewShot,
  go,
}: {
  slug: string;
  /** Null when the URL's screen doesn't exist (nothing to show). */
  screen: StepScreen | null;
  /** The build shot on screen (current or an older one being viewed). */
  shownShot: StepBuildShot | null;
  /** Server-rendered issues of the first screen + the `?issue=` to open. */
  initial: { screenKey: string; issues: IssueDto[]; open: number | null };
  annotations: Annotations | undefined;
  canvasFilter: CanvasFilter;
  listFilter: ListFilter;
  setPrefs: (change: { canvasFilter?: CanvasFilter; listFilter?: ListFilter }) => void;
  readOnly: boolean;
  coordsRef: RefObject<CanvasCoords | null>;
  onViewShot: (shot: StepBuildShot | null) => void;
  go: (key: string) => void;
}) {
  const screenKey = screen?.key ?? null;
  const actions = useScreenIssues(slug, screenKey, screenKey === initial.screenKey ? initial.issues : undefined);
  const { issues, loaded } = actions;
  const { name: me, withName, gate } = useNameRequired();
  const [tool, setTool] = useState<CanvasTool>("comment");
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftValues = useRef<DraftValues>(EMPTY_DRAFT);
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const [discard, setDiscard] = useState<{ then: () => void; what: "comment" | "changes" } | null>(null);
  /** The open thread has unsaved edit/reply text. */
  const threadDirty = useRef(false);
  /** Element to give focus back to when a keyboard-opened thread closes. */
  const returnFocus = useRef<HTMLElement | null>(null);
  const [focusThread, setFocusThread] = useState(false);
  /** Issue to scroll into the middle once it is on screen. */
  const centerOn = useRef<number | null>(null);
  const pendingOpen = useRef<number | null>(initial.open);
  const [openTick, setOpenTick] = useState(0);
  const resolving = useRef(false);
  const effectiveTool: CanvasTool = readOnly ? "hand" : tool;
  const currentShotId = screen?.buildShot?.id ?? null;
  const shownShotId = shownShot?.id ?? null;

  const openIssue = useMemo(() => issues.find((i) => i.number === openNumber) ?? null, [issues, openNumber]);

  // ---------- leaving with an unsaved draft ----------
  const confirmLeave = useCallback((then: () => void) => {
    if (isDirty(draftValues.current)) setDiscard({ then, what: "comment" });
    else if (threadDirty.current) setDiscard({ then, what: "changes" });
    else then();
  }, []);
  const onThreadDirty = useCallback((dirty: boolean) => {
    threadDirty.current = dirty;
  }, []);

  /** Closes the thread; a keyboard user gets focus back on the pin or list row they came from. */
  const closeThread = useCallback(() => {
    threadDirty.current = false;
    setOpenNumber(null);
    const back = returnFocus.current;
    returnFocus.current = null;
    if (!back) return;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (back.isConnected && (!active || active === document.body)) back.focus({ preventScroll: true });
    });
  }, []);

  const clearDraft = useCallback(() => {
    draftValues.current = EMPTY_DRAFT;
    setDraft(null);
  }, []);

  // A new screen starts with no draft or thread (unless a `?issue=` is waiting to open there).
  const shownKey = useRef(screenKey);
  useEffect(() => {
    if (shownKey.current === screenKey) return;
    shownKey.current = screenKey;
    clearDraft();
    setOpenNumber(null);
  }, [clearDraft, screenKey]);

  // ---------- open / centre an issue ----------
  const open = useCallback(
    async (issue: IssueDto, center: boolean) => {
      if (issue.target === "build" && issue.buildShotId !== shownShotId) {
        if (issue.buildShotId !== null && issue.buildShotId === currentShotId) {
          onViewShot(null);
        } else {
          const shots = await getJson<{ buildShots: StepBuildShot[] }>(`/api/p/${slug}/s/${issue.screenKey}/build-shots`).catch(() => null);
          const shot = shots?.buildShots.find((s) => s.id === issue.buildShotId);
          if (!shot) {
            toast.error("That build shot is no longer available.");
            return;
          }
          onViewShot(shot);
        }
      }
      centerOn.current = center ? issue.number : null;
      // Opened with the keyboard (a focused pin or list row): focus goes into the thread and back after.
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const byKeyboard = active !== null && active !== document.body && active.matches(":focus-visible");
      returnFocus.current = byKeyboard ? active : null;
      setFocusThread(byKeyboard);
      setOpenNumber(issue.number);
    },
    [currentShotId, onViewShot, shownShotId, slug],
  );

  useEffect(() => {
    const issue = openIssue;
    if (centerOn.current === null || !issue || centerOn.current !== issue.number || !belongsTo(issue, issue.target, shownShotId)) return;
    centerOn.current = null;
    // After layout (a switched build shot has just mounted).
    requestAnimationFrame(() => coordsRef.current?.scrollToCenter(issue.target, geometryCenter(issue)));
  }, [coordsRef, openIssue, shownShotId]);

  // `?issue=12`: open it here, or find its screen and go there.
  useEffect(() => {
    const want = pendingOpen.current;
    if (want === null || !loaded || resolving.current) return;
    const here = issues.find((i) => i.number === want);
    if (here) {
      pendingOpen.current = null;
      void open(here, true);
      return;
    }
    resolving.current = true;
    getJson<IssueWithReplies>(issuePath(slug, want))
      .then(({ issue }) => {
        if (issue.screenKey !== screenKey) go(issue.screenKey);
        else pendingOpen.current = null;
      })
      .catch((err: unknown) => {
        pendingOpen.current = null;
        toast.error(err instanceof ApiRequestError && err.message ? err.message : `Couldn't open issue #${want}.`);
        setOpenNumber(null);
      })
      .finally(() => {
        resolving.current = false;
      });
  }, [go, issues, loaded, open, openTick, screenKey, slug]);

  // The URL always reflects the open issue (SPEC §6).
  useEffect(() => {
    if (pendingOpen.current !== null) return;
    const url = new URL(window.location.href);
    const want = openNumber ? String(openNumber) : null;
    if (url.searchParams.get("issue") === want) return;
    if (want) url.searchParams.set("issue", want);
    else url.searchParams.delete("issue");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  }, [openNumber, screenKey]);

  // A thread whose issue disappeared (deleted elsewhere) closes.
  useEffect(() => {
    if (openNumber !== null && loaded && !openIssue && pendingOpen.current === null) setOpenNumber(null);
  }, [loaded, openIssue, openNumber]);

  // ---------- create ----------
  const onPress = useCallback(() => {
    if (openNumber !== null) {
      confirmLeave(closeThread);
      return false;
    }
    if (draft && isDirty(draftValues.current)) {
      setDiscard({ then: clearDraft, what: "comment" });
      return false;
    }
    return true;
  }, [clearDraft, closeThread, confirmLeave, draft, openNumber]);

  const onCreate = useCallback(
    (target: CanvasTarget, geometry: IssueGeometry, at: Point) => {
      if (!screenKey || (target === "build" && !shownShotId)) return;
      draftValues.current = EMPTY_DRAFT;
      setDraft({
        screenKey: screenKey,
        target,
        buildShotId: target === "build" ? shownShotId : null,
        geometry,
        at,
        values: EMPTY_DRAFT,
        nonce: ++draftNonce,
      });
    },
    [screenKey, shownShotId],
  );

  const saveDraft = useCallback(
    (values: DraftValues) => {
      const d = draft;
      if (!d) return;
      withName((author) => {
        clearDraft();
        const { geometry } = d;
        actions
          .create(
            {
              screenKey: d.screenKey,
              target: d.target,
              buildShotId: d.buildShotId,
              shape: geometry.w === null ? "pin" : "box",
              x: geometry.x,
              y: geometry.y,
              w: geometry.w,
              h: geometry.h,
              ...values,
            },
            author,
          )
          .catch(() => {
            // Keep what was typed: reopen the draft (the hook already showed the error).
            draftValues.current = values;
            setDraft((cur) => cur ?? { ...d, values, nonce: ++draftNonce });
          });
      });
    },
    [actions, clearDraft, draft, withName],
  );

  const suggestions = useMemo(() => {
    if (!draft || !annotations) return [];
    return elementSuggestions(annotations, { x: draft.at.x * annotations.frame.width, y: draft.at.y * annotations.frame.height });
  }, [annotations, draft]);

  const copyLink = useCallback(
    (issue: IssueDto) => {
      const url = `${window.location.origin}${issueLink(slug, issue.screenKey, issue.number)}`;
      navigator.clipboard
        .writeText(url)
        .then(() => toast.success(`Link to #${issue.number} copied`))
        .catch(() => toast.error("Couldn't copy. The link is in the address bar."));
    },
    [slug],
  );

  const select = useCallback(
    (issue: IssueDto) => (issue.number === openNumber ? void open(issue, true) : confirmLeave(() => void open(issue, true))),
    [confirmLeave, open, openNumber],
  );
  /** Opens issue `#n` wherever it is (this screen, or another one: the screen changes first). */
  const requestOpen = useCallback((n: number) => {
    pendingOpen.current = n;
    setOpenTick((t) => t + 1);
  }, []);
  const onMarkerOpen = useCallback(
    (issue: IssueDto) => (issue.number === openNumber ? void open(issue, false) : confirmLeave(() => void open(issue, false))),
    [confirmLeave, open, openNumber],
  );
  const onMove = useCallback((issue: IssueDto, g: IssueGeometry) => void actions.move(issue, g).catch(() => undefined), [actions]);

  // ---------- render pieces ----------
  const renderLayer = (target: CanvasTarget): ReactNode => {
    const visible = issues.filter(
      (i) => belongsTo(i, target, shownShotId) && (i.number === openNumber || matchesFilter(i, canvasFilter, me)),
    );
    const draftHere =
      draft && draft.screenKey === screenKey && draft.target === target && (target === "design" || draft.buildShotId === shownShotId)
        ? draft
        : null;
    const threadHere = openIssue && belongsTo(openIssue, target, shownShotId) ? openIssue : null;
    return (
      <IssueLayer
        target={target}
        issues={visible}
        openNumber={openNumber}
        draft={draftHere?.geometry ?? null}
        canCreate={!readOnly && effectiveTool === "comment"}
        movable={!readOnly && effectiveTool === "comment"}
        onPress={onPress}
        onCreate={onCreate}
        onOpen={onMarkerOpen}
        onMove={onMove}
      >
        {draftHere ? (
          <DraftPopover
            key={draftHere.nonce}
            geometry={draftHere.geometry}
            target={draftHere.target}
            suggestions={suggestions}
            initial={draftHere.values}
            onChange={(v) => {
              draftValues.current = v;
            }}
            onSave={saveDraft}
            onCancel={() => confirmLeave(clearDraft)}
          />
        ) : null}
        {threadHere ? (
          <ThreadPopover
            key={threadHere.id}
            slug={slug}
            issue={threadHere}
            actions={actions}
            readOnly={readOnly}
            withName={withName}
            onClose={() => confirmLeave(closeThread)}
            onCopyLink={copyLink}
            autoFocus={focusThread}
            onDirtyChange={onThreadDirty}
          />
        ) : null}
      </IssueLayer>
    );
  };

  const list = (
    <IssueList
      issues={issues}
      filter={listFilter}
      onFilter={(f) => setPrefs({ listFilter: f })}
      me={me}
      currentShotId={currentShotId}
      openNumber={openNumber}
      onSelect={select}
      readOnly={readOnly}
    />
  );

  const toolbarFilter = (
    <Segmented
      label="Pins on canvas"
      value={canvasFilter}
      onChange={(f) => setPrefs({ canvasFilter: f })}
      options={[
        { value: "all", label: "All" },
        { value: "open", label: "Open only" },
        { value: "mine", label: "Mine" },
      ]}
    />
  );

  const dialogs = (
    <>
      <NameGate open={gate.open} onOpenChange={gate.onOpenChange} onDone={gate.onDone} />
      <Dialog open={discard !== null} onOpenChange={(o) => !o && setDiscard(null)}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{discard?.what === "changes" ? "Discard your changes?" : "Discard this comment?"}</DialogTitle>
            <DialogDescription>What you typed will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscard(null)} autoFocus>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const then = discard?.then;
                setDiscard(null);
                clearDraft();
                threadDirty.current = false;
                then?.();
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return {
    tool: effectiveTool,
    setTool,
    renderLayer,
    list,
    toolbarFilter,
    dialogs,
    /** Same rule as the list's "Open" filter: open + suggested (still need a decision). */
    openCount: issues.filter(isActive).length,
    confirmLeave,
    /** This screen's issues and the write actions (re-check uses them). */
    screenIssues: actions,
    openNumber,
    select,
    requestOpen,
  };
}
