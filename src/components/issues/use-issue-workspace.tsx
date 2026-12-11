"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";
import { SEVERITIES, type Platform } from "@shared/constants";
import { elementFromNode, type IssueElement } from "@shared/element";
import { hitTest, specsOf, type AnnotatedElement } from "@shared/expected-specs";
import { featureAt, type PlacedFeature } from "@shared/feature-match";
import type { Annotations } from "@shared/package-schema";
import { NameGate } from "@/components/app/name-gate";
import { FixWithVennDialog } from "@/components/venn/fix-with-venn-dialog";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiRequestError, getJson } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { isOnPlatform, placeOn, viewOn } from "@/lib/issues/platforms";
import { belongsTo, elementSuggestions, geometryCenter, isActive, matchesFilter, newestFirst, type CanvasFilter, type ListFilter } from "@/lib/issues/rules";
import { issueLink, issuePath, type IssueDto, type IssueGeometry, type IssueWithReplies } from "@/lib/issues/types";
import type { Point } from "@/lib/step/coords";
import { buildToFrame } from "@/lib/step/overlay";
import { isEditableTarget } from "@/hooks/use-shortcuts";
import type { StepBuildShot, StepScreen } from "@/lib/step/types";
import type { CanvasCoords, CanvasTarget, CanvasTool } from "@/components/step/canvas-coords";
import type { Targeting } from "@/components/step/use-targeting";
import type { FeatureChoice } from "./feature-select";
import { DraftPopover, EMPTY_DRAFT, isDirty, type DraftTargeting, type DraftValues } from "./draft-popover";
import { IssueLayer, type ClickMods, type SnapFn } from "./issue-layer";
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
  /** B16: a drawn box's alternatives and whether a build point could be mapped. */
  targeting: DraftTargeting;
  /** B17: the click point (box centre) in design frame px, for the feature suggestion; null when unknown. */
  featurePoint: Point | null;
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
  platform,
  platforms: projectPlatforms,
  onPlatform,
  assignees,
  features,
  onSend,
  targeting,
  figmaFileKey,
  isTeam = false,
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
  /** The platform shown (SPEC §6.1 toggle). */
  platform: Platform;
  /** B19: team browser (may remove proposal links). */
  isTeam?: boolean;
  /** The project's platforms (UI order). */
  platforms: readonly Platform[];
  /** Switches the shown platform (opening an issue that isn't on the shown one). */
  onPlatform: (p: Platform) => void;
  /** Assignee names used in the project (thread suggestions). */
  assignees: readonly string[];
  /**
   * This screen's feature boxes (frame px) for auto-linking a new issue, the picker's choices, and a callback after an
   * issue was linked (the checklist's Has issues changes on the server).
   */
  features: { placed: readonly PlacedFeature[]; choices: readonly FeatureChoice[]; onLinked: () => void };
  /** Opens Send to… for one issue. */
  onSend: (issue: IssueDto) => void;
  /** The screen's design tree (B16); null for packages made before B16. */
  targeting: Targeting | null;
  /** The project's Figma file (thread "Open in Figma"). */
  figmaFileKey: string;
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
  // B17/B19: Fix with Venn proposal for one issue (thread button).
  const [vennFor, setVennFor] = useState<number | null>(null);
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
  // Read-only layouts can't comment; the colour picker never writes, so it stays available.
  const effectiveTool: CanvasTool = readOnly && tool === "comment" ? "hand" : tool;
  const currentShotId = screen?.buildShots[platform]?.id ?? null;
  const shownShotId = shownShot?.id ?? null;

  /** Issues on the shown platform, as seen there: that platform's status and the pin's place on its build shot. */
  const shown = useMemo(
    () =>
      issues
        .filter((i) => isOnPlatform(i, platform))
        .map((i) => {
          const v = viewOn(i, platform);
          return i.target === "build" ? { ...v, ...placeOn(i, platform, currentShotId).geometry } : v;
        }),
    [currentShotId, issues, platform],
  );
  const openIssue = useMemo(() => shown.find((i) => i.number === openNumber) ?? null, [shown, openNumber]);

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
      if (!isOnPlatform(issue, platform)) {
        // Not on the shown platform: show its platform, then open it there.
        const other = issue.platforms[0]?.platform;
        if (!other) return;
        onPlatform(other);
        pendingOpen.current = issue.number;
        setOpenTick((t) => t + 1);
        return;
      }
      const shotId = placeOn(issue, platform, currentShotId).buildShotId;
      if (issue.target === "build" && shotId !== shownShotId) {
        if (shotId !== null && shotId === currentShotId) {
          onViewShot(null);
        } else {
          const shots = await getJson<{ buildShots: StepBuildShot[] }>(
            `/api/p/${slug}/s/${issue.screenKey}/build-shots?platform=${platform}`,
          ).catch(() => null);
          const shot = shots?.buildShots.find((s) => s.id === shotId);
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
    [currentShotId, onPlatform, onViewShot, platform, shownShotId, slug],
  );

  useEffect(() => {
    const issue = openIssue;
    if (
      centerOn.current === null ||
      !issue ||
      centerOn.current !== issue.number ||
      !belongsTo(issue, issue.target, platform, shownShotId, currentShotId)
    )
      return;
    centerOn.current = null;
    // After layout (a switched build shot has just mounted).
    requestAnimationFrame(() => coordsRef.current?.scrollToCenter(issue.target, geometryCenter(issue)));
  }, [coordsRef, currentShotId, openIssue, platform, shownShotId]);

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
    // `null` state so Next syncs the URL (its own state would make it skip that).
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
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

  /** A point on a target image in design frame px (build: through the shot's alignment or the 15 % rule), or null. */
  const framePoint = useCallback(
    (target: CanvasTarget, p: Point): Point | null => {
      if (!annotations) return null;
      if (target === "design") return { x: p.x * annotations.frame.width, y: p.y * annotations.frame.height };
      return shownShot ? buildToFrame(p, shownShot, annotations.frame) : null;
    },
    [annotations, shownShot],
  );

  const onCreate = useCallback(
    (target: CanvasTarget, geometry: IssueGeometry, at: Point, mods: ClickMods) => {
      if (!screenKey || (target === "build" && !shownShotId)) return;
      // B16: the tree node under the pin (Cmd/Ctrl deeper, Alt parent) or the smallest node containing the box.
      let element: IssueElement | null = null;
      let draftTargeting: DraftTargeting = { nodes: null, alternatives: [], unmapped: false };
      if (targeting) {
        const isBox = geometry.w !== null && geometry.h !== null;
        const r = isBox
          ? targeting.box(target, { x: geometry.x, y: geometry.y, w: geometry.w ?? 0, h: geometry.h ?? 0 })
          : { ...targeting.click(target, at, mods), alternatives: [] };
        if (r.index !== null) element = elementFromNode(targeting.nodes, r.index, target === "build" ? "alignment" : "hover", r.approx);
        draftTargeting = { nodes: targeting.nodes, alternatives: r.alternatives, unmapped: r.unmapped };
      }
      // B17 (SPEC §6.2): nothing is attached by itself; the draft only offers Expected and Feature suggestions.
      const centre = framePoint(target, geometryCenter(geometry));
      const featurePoint =
        centre ?? (target === "design" && screen ? { x: geometryCenter(geometry).x * screen.frameW, y: geometryCenter(geometry).y * screen.frameH } : null);
      // No node targeted (no tree, or nothing under the click): the annotated text / layer there names it.
      const hit = !element && annotations && centre ? hitTest(annotations, centre) : null;
      const values: DraftValues = {
        ...EMPTY_DRAFT,
        element,
        elementName: hit && annotations ? (hit.kind === "text" ? annotations.texts[hit.index]!.name : annotations.layers[hit.index]!.name).trim().slice(0, 60) : "",
        annotationExpected: hit && annotations ? specsOf(annotations, hit) : null,
      };
      draftValues.current = values;
      setDraft({
        screenKey: screenKey,
        target,
        buildShotId: target === "build" ? shownShotId : null,
        geometry,
        at,
        values,
        targeting: draftTargeting,
        featurePoint,
        nonce: ++draftNonce,
      });
    },
    [annotations, framePoint, screen, screenKey, shownShotId, targeting],
  );
  const snap = useMemo<SnapFn | undefined>(() => (targeting ? (target, box, width) => targeting.snap(target, box, width) : undefined), [targeting]);
  const resolveSpecs = useCallback((el: AnnotatedElement) => (annotations ? specsOf(annotations, el) : null), [annotations]);
  /** B17 feature suggestion: the feature box under the element's centre (else the click point), else a whole-screen feature. */
  const featurePointOfDraft = draft?.featurePoint ?? null;
  const suggestFeature = useCallback(
    (element: IssueElement | null) => {
      const b = element?.box;
      const p = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : featurePointOfDraft;
      const boxed = p ? featureAt(features.placed, p) : null;
      if (boxed) return boxed;
      const whole = features.placed.filter((f) => f.box === null).sort((a, b2) => a.name.localeCompare(b2.name));
      return whole[0]?.featureId ?? null;
    },
    [featurePointOfDraft, features.placed],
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
              platform,
              body: values.body,
              severity: values.severity,
              type: values.type,
              element: values.element,
              ...(values.element ? {} : values.elementName.trim().length >= 2 ? { elementName: values.elementName.trim() } : {}),
              expectedSpecs: values.expectedSpecs,
              featureId: values.featureId,
            },
            author,
          )
          .then((saved) => {
            if (saved.featureId) features.onLinked();
          })
          .catch(() => {
            // Keep what was typed: reopen the draft (the hook already showed the error).
            draftValues.current = values;
            setDraft((cur) => cur ?? { ...d, values, nonce: ++draftNonce });
          });
      });
    },
    [actions, clearDraft, draft, features, platform, withName],
  );

  const suggestions = useMemo(() => {
    if (!draft || !annotations) return [];
    return elementSuggestions(annotations, framePoint(draft.target, draft.at));
  }, [annotations, draft, framePoint]);

  const copyLink = useCallback(
    (issue: IssueDto) => {
      const url = `${window.location.origin}${issueLink(slug, issue.screenKey, issue.number, projectPlatforms.length > 1 ? platform : null)}`;
      void copyText(url, `Link to #${issue.number} copied`, "Couldn't copy. The link is in the address bar.");
    },
    [platform, projectPlatforms.length, slug],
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
  const onMove = useCallback(
    (issue: IssueDto, g: IssueGeometry) =>
      void actions
        .move(issue, g, { platform, buildShotId: shownShotId, from: { x: issue.x, y: issue.y, w: issue.w, h: issue.h } })
        .catch(() => undefined),
    [actions, platform, shownShotId],
  );

  /** The thread's actions; linking a feature also refreshes the checklist. */
  const { onLinked } = features;
  const threadActions = useMemo(
    () => ({
      ...actions,
      setFeature: async (issue: IssueDto, featureId: string | null) => {
        const r = await actions.setFeature(issue, featureId);
        onLinked();
        return r;
      },
    }),
    [actions, onLinked],
  );

  // ---------- thread keyboard (SPEC §6.2): 1/2/3 severity, E resolve/reopen, ↑/↓ previous/next issue ----------
  const listOrder = useMemo(() => newestFirst(shown.filter((i) => matchesFilter(i, listFilter, me))), [listFilter, me, shown]);
  useEffect(() => {
    if (!openIssue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
      const el = e.target instanceof Element ? e.target : null;
      // Inside another dialog or menu (not the thread itself): leave the keys alone.
      if (el?.closest("[role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox']") && !el.closest("[data-thread]")) return;
      const issue = openIssue;
      const sev = SEVERITIES[Number(e.key) - 1];
      if (sev && /^[123]$/.test(e.key)) {
        e.preventDefault();
        if (!readOnly && !e.repeat && sev !== issue.severity) void actions.setSeverity(issue, sev).catch(() => undefined);
        return;
      }
      if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        if (readOnly || e.repeat) return;
        if (issue.status === "open") void actions.setStatus(issue, "resolved", platform).catch(() => undefined);
        else if (issue.status === "resolved" || issue.status === "wont_fix") void actions.setStatus(issue, "open", platform).catch(() => undefined);
        else toast("Accept or reject this suggestion first.");
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (el?.closest("[role='radiogroup']")) return; // arrows move within a segmented control
        e.preventDefault();
        const order = listOrder.some((i) => i.number === issue.number) ? listOrder : newestFirst(shown);
        const at = order.findIndex((i) => i.number === issue.number);
        const next = order[at + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) select(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, listOrder, openIssue, platform, readOnly, select, shown]);

  // ---------- render pieces ----------
  const renderLayer = (target: CanvasTarget): ReactNode => {
    const visible = shown.filter(
      (i) => belongsTo(i, target, platform, shownShotId, currentShotId) && (i.number === openNumber || matchesFilter(i, canvasFilter, me)),
    );
    const draftHere =
      draft && draft.screenKey === screenKey && draft.target === target && (target === "design" || draft.buildShotId === shownShotId)
        ? draft
        : null;
    const threadHere = openIssue && belongsTo(openIssue, target, platform, shownShotId, currentShotId) ? openIssue : null;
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
        snap={snap}
      >
        {draftHere ? (
          <DraftPopover
            key={draftHere.nonce}
            geometry={draftHere.geometry}
            target={draftHere.target}
            suggestions={suggestions}
            resolveSpecs={resolveSpecs}
            initial={draftHere.values}
            features={features.choices}
            suggestFeature={suggestFeature}
            targeting={draftHere.targeting}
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
            actions={threadActions}
            readOnly={readOnly}
            withName={withName}
            onClose={() => confirmLeave(closeThread)}
            onCopyLink={copyLink}
            platform={platform}
            platforms={projectPlatforms}
            assignees={assignees}
            features={features.choices}
            onSend={onSend}
            onFixWithVenn={(i) => setVennFor(i.number)}
            canRemoveProposal={isTeam}
            nodes={targeting?.nodes ?? null}
            figma={{ fileKey: figmaFileKey, frameNodeId: screen?.figmaNodeId ?? null }}
            autoFocus={focusThread}
            onDirtyChange={onThreadDirty}
          />
        ) : null}
      </IssueLayer>
    );
  };

  const list = (
    <IssueList
      issues={shown}
      all={issues}
      platform={platform}
      platforms={projectPlatforms}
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
        { value: "all", label: "All", hint: "Show every pin (resolved ones in green)" },
        { value: "open", label: "Open", hint: "Show only pins still open" },
        { value: "mine", label: "Mine", hint: "Show pins assigned to you, or yours when unassigned" },
      ]}
    />
  );

  const dialogs = (
    <>
      <NameGate open={gate.open} onOpenChange={gate.onOpenChange} onDone={gate.onDone} />
      {vennFor !== null ? (
        <FixWithVennDialog
          slug={slug}
          scope={{ kind: "issue", number: vennFor }}
          title={`SNAG-${vennFor}`}
          open
          onOpenChange={(o) => {
            if (!o) setVennFor(null);
          }}
          readOnly={readOnly}
          shownPlatform={platform}
        />
      ) : null}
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
    /** Same rule as the list's "Open" filter: open + suggested (still need a decision); duplicates don't count (SPEC §5). */
    openCount: shown.filter((i) => isActive(i) && i.duplicateOf === null).length,
    confirmLeave,
    /** This screen's issues and the write actions (re-check uses them). */
    screenIssues: actions,
    openNumber,
    select,
    requestOpen,
  };
}
