"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { LIMITS, PLATFORM_LABEL, POLL_INTERVAL_MS, UNDO_TOAST_MS, type Platform } from "@shared/constants";
import { NameGate } from "@/components/app/name-gate";
import { preloadScreenIssues } from "@/components/issues/use-screen-issues";
import { useIssueWorkspace } from "@/components/issues/use-issue-workspace";
import { Segmented } from "@/components/app/segmented";
import { preloadAnnotations, useAnnotations } from "@/hooks/use-annotations";
import { DesignNotes } from "./design-notes";
import { designImage } from "@/components/images/items";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectPrefs } from "@/hooks/use-project-prefs";
import { isTypingTarget, useShortcuts } from "@/hooks/use-shortcuts";
import { getJson, postJson } from "@/lib/api-client";
import { parsePlatform, pickPlatform } from "@/lib/issues/platforms";
import { hasAspectWarning } from "@/lib/step/aspect";
import { nextPending } from "@/lib/step/recheck";
import type { RecheckSummary } from "@/lib/stats-types";
import { BUILD_SHOT_TYPES } from "@/lib/step/build-shot";
import { saveLastScreen } from "@/lib/step/last-screen";
import { fontKey, type SpecsSelection } from "@/lib/step/specs";
import { designStatusBarHeight, isIdentity } from "@/lib/step/overlay";
import { nextReviewStep, type NextReviewStep } from "@/lib/step/review-flow";
import { stepPath, type StepBuildShot, type StepData, type StepReview, type StepScreen } from "@/lib/step/types";
import { SendDialog } from "@/components/send/send-dialog";
import { BuildDropZone, BuildShotHeader, UploadingNotice } from "./build-shot-parts";
import type { IssueDto } from "@/lib/issues/types";
import type { CanvasCoords, CanvasTarget } from "./canvas-coords";
import { DeleteScreenDialog } from "./delete-screen-dialog";
import { MarkDuplicateDialog } from "./mark-duplicate-dialog";
import { FixWithVennDialog } from "@/components/venn/fix-with-venn-dialog";
import { Button } from "@/components/ui/button";
import type { MarkDuplicateResult } from "@/lib/step/duplicates";
import { FirstPassDialog } from "./first-pass-dialog";
import { MapDialog, preloadMap } from "./map-dialog";
import { RecheckFooter, RecheckPanel } from "./recheck-panel";
import { ScreenCanvas } from "./screen-canvas";
import { ScreenNotFound } from "./screen-not-found";
import { ExportClaudeDialog } from "@/components/claude/export-claude-dialog";
import { PasteFromClaudeDialog } from "@/components/outputs/paste-from-claude-dialog";
import { HelpPopover } from "./shortcuts-dialog";
import { ReviewFooter, SidePanel, type ReviewNextLabel } from "./side-panel";
import { AlignPanel } from "./align-panel";
import { StepTour, useStepTour } from "./step-tour";
import { BuildTargetOutline, InspectLayer } from "./inspect-layer";
import { InspectorCard } from "./inspector-card";
import { PickerLayer } from "./picker-layer";
import { SpecsLayer } from "./specs-layer";
import { FeatureChips } from "@/components/features/feature-chips";
import { FeatureLayer, type ScreenFeatureBox } from "@/components/features/feature-layer";
import { useProjectFeatures } from "@/components/features/use-project-features";
import type { FeatureChoice } from "@/components/issues/feature-select";
import { useDisplayName } from "@/hooks/use-display-name";
import type { PlacedFeature } from "@shared/feature-match";
import { SpecsList, type InspectedSpecs } from "./specs-list";
import { useInspector } from "./use-inspector";
import { useTargeting } from "./use-targeting";
import { PreciseTargetingBanner } from "./precise-targeting-banner";
import { useOverlayAlign } from "./use-overlay-align";
import { StepTopBar } from "./step-top-bar";
import { ScreenStatusBadge } from "./screen-status-badge";
import { JourneyActionsProvider } from "@/components/journey/journey-actions";
import { JourneyCompact, useJourney } from "@/components/journey/journey-compact";
import { NextStepBanner } from "@/components/journey/next-step-banner";
import { screenStatus, SCREEN_STATUS_LABEL } from "@/lib/step/screen-status";
import { snapshotFiles } from "@/lib/stitch/snapshot";
import { useBuildShotUpload } from "./use-build-shot-upload";
import { useStitch } from "./use-stitch";
import { StitchTray } from "./stitch-tray";
import { StitchDialog } from "./stitch-dialog";
import { isLongScreen } from "@/lib/step/zoom";

const NARROW_QUERY = "(max-width: 899px)";

/** Step URL search: re-check mode and the shown platform (kept so a copied link shows the same platform). */
function stepSearch(recheck: boolean, platform: Platform | null): string {
  const p = new URLSearchParams();
  if (recheck) p.set("recheck", "1");
  if (platform) p.set("platform", platform);
  const q = p.toString();
  return q ? `?${q}` : "";
}

function keyFromPath(pathname: string | null): string | null {
  const m = /\/s\/([^/?#]+)/.exec(pathname ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

/**
 * The step view (SPEC §6.1): one screen with design and build side by side. Server-rendered with real
 * data; screen changes after that are client-side (`history.pushState`), the list polls every 10 s.
 */
export function StepView({
  initial,
  initialIssues,
  resumed,
  isTeam = false,
}: {
  initial: StepData;
  /** Issues of the server-rendered screen and the `?issue=` to open. */
  initialIssues: { screenKey: string; issues: IssueDto[]; open: number | null };
  resumed: boolean;
  /** Team cookie present: shows team-only actions (delete screen). */
  isTeam?: boolean;
}) {
  const { project, categories } = initial;
  const slug = project.slug;
  const pathname = usePathname();
  const router = useRouter();
  const currentKey = keyFromPath(pathname) ?? "";

  // Visible screens, then hidden duplicates (B17: `duplicate` set; reachable only by their URL, never in navigation).
  const fallback = useMemo(() => [...initial.screens, ...initial.hidden], [initial.screens, initial.hidden]);
  const { data: allScreens = fallback, mutate } = useSWR(
    `/api/p/${slug}/screens`,
    (url: string) => getJson<{ screens: StepScreen[]; hidden: StepScreen[] }>(url).then((r) => [...r.screens, ...r.hidden]),
    { fallbackData: fallback, refreshInterval: POLL_INTERVAL_MS, refreshWhenHidden: false, revalidateOnFocus: true, revalidateOnMount: false },
  );
  // The navigation list: visible screens, plus the hidden one being viewed (in its place, with a banner).
  const screens = useMemo(() => {
    const list = allScreens.filter((s) => !s.duplicate || s.key === currentKey);
    return list.length === allScreens.length || list.every((s) => !s.duplicate) ? list : [...list].sort((a, b) => a.position - b.position);
  }, [allScreens, currentKey]);

  // `fallbackData` isn't written to the SWR cache, so optimistic updaters fall back to what is rendered.
  const latest = useRef(allScreens);
  useEffect(() => {
    latest.current = allScreens;
  }, [allScreens]);

  const index = screens.findIndex((s) => s.key === currentKey);
  const screen = index >= 0 ? screens[index]! : null;
  const screenByKey = useMemo(() => new Map(screens.map((s) => [s.key, s])), [screens]);
  const mapImages = useCallback((key: string) => screenByKey.get(key) ?? null, [screenByKey]);
  const [prefs, setPrefs] = useProjectPrefs(slug);
  const narrow = useMediaQuery(NARROW_QUERY);
  const [narrowTarget, setNarrowTarget] = useState<CanvasTarget>("design");
  const [mapOpen, setMapOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // B17: Mark screen as duplicate (⋯ / screen menu / Shift+D) and Fix with Venn proposal — this screen.
  const [dupFor, setDupFor] = useState<{ key: string; displayName: string } | null>(null);
  const [vennOpen, setVennOpen] = useState(false);
  const [selection, setSelection] = useState<SpecsSelection>(null);
  const [viewing, setViewing] = useState<{ key: string; shot: StepBuildShot } | null>(null);
  const [firstPassDone, setFirstPassDone] = useState(project.firstPassCompletedAt !== null);
  const [firstPassDialog, setFirstPassDialog] = useState<number | null>(null);
  const [sendIssue, setSendIssue] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const coordsRef = useRef<CanvasCoords | null>(null);

  // ---------- platform (SPEC §6.1): `?platform=` wins, else the remembered one, else the first ----------
  const searchParams = useSearchParams();
  const multi = project.platforms.length > 1;
  // Held in state: the URL is written with `history.replaceState`, which `useSearchParams` may not see at once.
  const urlPlatform = parsePlatform(searchParams.get("platform"));
  const [chosenPlatform, setChosenPlatform] = useState<Platform | null>(urlPlatform);
  const [seenUrlPlatform, setSeenUrlPlatform] = useState(urlPlatform);
  if (seenUrlPlatform !== urlPlatform) {
    // Back/forward or a link changed `?platform=`: follow it.
    setSeenUrlPlatform(urlPlatform);
    if (urlPlatform) setChosenPlatform(urlPlatform);
  }
  const platform = pickPlatform(project.platforms, chosenPlatform ?? prefs.platform);
  const platformRef = useRef(platform);
  useEffect(() => {
    platformRef.current = platform;
  }, [platform]);
  const linkPlatform = useCallback((p: Platform) => (multi ? p : null), [multi]);

  // ---------- re-check mode (SPEC §8): `?recheck=1` ----------
  const archived = project.status === "archived";
  const recheckMode = searchParams.get("recheck") === "1" && !narrow && !archived;
  const recheckOn = useRef(recheckMode);
  useEffect(() => {
    recheckOn.current = recheckMode;
  }, [recheckMode]);

  const switchPlatform = useCallback(
    (p: Platform) => {
      if (!project.platforms.includes(p)) return;
      platformRef.current = p;
      setChosenPlatform(p);
      setPrefs({ platform: p });
      setViewing(null);
      const url = new URL(window.location.href);
      if (multi) url.searchParams.set("platform", p);
      else url.searchParams.delete("platform");
      // `null` state (not Next's own) so Next syncs the new URL into `useSearchParams`.
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    },
    [multi, project.platforms, setPrefs],
  );
  const togglePlatform = useCallback(() => {
    const list = project.platforms;
    if (list.length < 2) return;
    switchPlatform(list[(list.indexOf(platformRef.current) + 1) % list.length]!);
  }, [project.platforms, switchPlatform]);

  const { data: recheckData, mutate: mutateRecheck } = useSWR(
    recheckMode ? `/api/p/${slug}/recheck?platform=${platform}` : null,
    (url: string) => getJson<{ recheck: RecheckSummary }>(url).then((r) => r.recheck),
    { refreshInterval: POLL_INTERVAL_MS, refreshWhenHidden: false, revalidateOnFocus: true },
  );
  const recheckRound = recheckData?.round ?? project.currentRound;

  // ---------- navigation ----------
  const goNow = useCallback(
    (key: string) => {
      if (keyFromPath(window.location.pathname) === key) return;
      window.history.pushState(null, "", `${stepPath(slug, key)}${stepSearch(recheckOn.current, linkPlatform(platformRef.current))}`);
      setSelection(null);
    },
    [linkPlatform, slug],
  );
  // Set below once the issue workspace exists: asks before dropping an unsaved comment.
  const leaveGuard = useRef<(then: () => void) => void>((then) => then());
  const go = useCallback((key: string) => leaveGuard.current(() => goNow(key)), [goNow]);
  const pendingKeys = useMemo(() => new Set(recheckData?.pending.map((p) => p.key) ?? []), [recheckData]);
  const goRelative = useCallback(
    (delta: 1 | -1) => {
      const here = keyFromPath(window.location.pathname) ?? "";
      if (recheckOn.current) {
        const target = nextPending(screens.map((s) => s.key), pendingKeys, here, delta);
        if (target) go(target);
        return;
      }
      const at = screens.findIndex((s) => s.key === here);
      const next = screens[at + delta];
      if (at >= 0 && next) go(next.key);
    },
    [go, pendingKeys, screens],
  );

  useEffect(() => {
    if (screen) saveLastScreen(slug, screen.key);
  }, [slug, screen]);

  const resumedShown = useRef(false);
  useEffect(() => {
    if (!resumed || resumedShown.current) return;
    resumedShown.current = true;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    const first = initial.screens[0];
    toast("Resumed where you left off", {
      action: first ? { label: "Go to start", onClick: () => go(first.key) } : undefined,
    });
  }, [go, initial.screens, resumed]);

  // Prefetch the next screen's image and specs (SPEC §6.1).
  const next = index >= 0 ? screens[index + 1] : undefined;
  useEffect(() => {
    if (!next) return;
    const img = new Image();
    img.crossOrigin = "anonymous"; // same cache entry as the canvas image (CORS mode)
    img.decoding = "async";
    img.src = next.imageUrl;
    preloadAnnotations(next.annotationsUrl);
    preloadScreenIssues(slug, next.key);
  }, [next, slug]);

  // Warm the map's data so it opens at once (SPEC §7).
  useEffect(() => {
    const t = window.setTimeout(() => preloadMap(slug, platformRef.current), 1500);
    return () => window.clearTimeout(t);
  }, [slug]);

  // ---------- reviewed (per screen per platform) ----------
  // Saves go out one after another, so quick toggles can't land out of order on the server.
  const reviewQueue = useRef<Promise<unknown>>(Promise.resolve());
  const setReviewed = useCallback(
    async (s: StepScreen, reviewed: boolean, p: Platform) => {
      const patch = (list: StepScreen[] | undefined, value: StepReview | null) =>
        (list ?? latest.current).map((x) => (x.key === s.key ? { ...x, reviewed: { ...x.reviewed, [p]: value } } : x));
      const before = s.reviewed[p];
      void mutate((list) => patch(list, reviewed ? { at: new Date().toISOString(), by: before?.by ?? null } : null), {
        revalidate: false,
      });
      try {
        const run = reviewQueue.current.then(() => postJson<{
          reviewedAt: string | null;
          reviewedBy: string | null;
          firstPassCompletedAt: string | null;
          firstPassJustCompleted: boolean;
          issueCount: number | null;
        }>(`/api/p/${slug}/s/${s.key}/reviewed`, { reviewed, platform: p }));
        reviewQueue.current = run.catch(() => undefined);
        const res = await run;
        void mutate((list) => patch(list, res.reviewedAt ? { at: res.reviewedAt, by: res.reviewedBy } : null), { revalidate: false });
        if (res.firstPassCompletedAt && !firstPassDone) {
          setFirstPassDone(true);
          // One-time dialog for the person who finished it (SPEC §8); others just see the dashboard unlock.
          if (res.firstPassJustCompleted) setFirstPassDialog(res.issueCount ?? 0);
        }
      } catch (err) {
        void mutate((list) => patch(list, before), { revalidate: false });
        toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.");
      }
    },
    [firstPassDone, mutate, slug],
  );

  // ---------- build shots ----------
  const onUploaded = useCallback(
    (key: string, shot: StepBuildShot) => {
      setViewing(null);
      void mutate(
        (list) => (list ?? latest.current).map((x) => (x.key === key ? { ...x, buildShots: { ...x.buildShots, [shot.platform]: shot } } : x)),
        { revalidate: false },
      );
    },
    [mutate],
  );
  /** Overlay Align saved (SPEC §6.1): patch the shot in the list (and the older shot being viewed). */
  const onAlignSaved = useCallback(
    (shot: StepBuildShot) => {
      void mutate(
        (list) =>
          (list ?? latest.current).map((x) =>
            x.buildShots[shot.platform]?.id === shot.id ? { ...x, buildShots: { ...x.buildShots, [shot.platform]: shot } } : x,
          ),
        { revalidate: false },
      );
      setViewing((v) => (v && v.shot.id === shot.id ? { ...v, shot } : v));
    },
    [mutate],
  );
  const { uploading, start, startStitched, gate } = useBuildShotUpload({ slug, projectId: project.id, onUploaded });
  // Archived projects are read-only for everyone (B08); small screens are read-only too (SPEC §11).
  const readOnly = narrow || archived;

  // ---------- stitch (B18, SPEC §6.1 Stitch) ----------
  const stitch = useStitch();
  const { cancelTray, closeSession } = stitch;
  const trayOpen = stitch.tray !== null;
  /**
   * Files from a drop, the file input or a paste. Each is copied into memory right now, inside the event (a pasted or dragged
   * screenshot can stop being readable afterwards); then: into the open tray, else 1 = upload, 2–6 = the tray.
   */
  const takeFiles = useCallback(
    (files: File[], target: StepScreen) => {
      if (!files.length) return;
      void snapshotFiles(files).then(({ files: copies, problems }) => {
        for (const problem of problems) toast.error(problem);
        if (!copies.length) return;
        // Routed by what was given, not by what could be read: 2 files with one unreadable still means "stitch".
        if (trayOpen) void stitch.addFiles(copies);
        else if (files.length === 1) start(copies[0]!, target, platformRef.current);
        else if (files.length > LIMITS.stitchMaxParts) toast.error(`Stitch up to ${LIMITS.stitchMaxParts} screenshots.`);
        else void stitch.addFiles(copies);
      });
    },
    [start, stitch, trayOpen],
  );
  // Another screen or platform: the tray and the preview belong to the one they were opened on.
  const stitchTarget = `${screen?.key}:${platform}`;
  useEffect(() => {
    cancelTray();
    closeSession();
  }, [stitchTarget, cancelTray, closeSession]);

  useEffect(() => {
    if (readOnly || !screen) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      takeFiles(trayOpen ? files : files.slice(0, 1), screen);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [readOnly, screen, takeFiles, trayOpen]);

  // ---------- specs ----------
  const annotations = useAnnotations(screen?.annotationsUrl ?? null);

  // ---------- issues ----------
  const currentShot = screen?.buildShots[platform] ?? null;
  const viewingShot =
    screen && viewing && viewing.key === screen.key && viewing.shot.platform === platform && viewing.shot.id !== currentShot?.id
      ? viewing.shot
      : null;
  const shownShot = viewingShot ?? currentShot;
  const onViewShot = useCallback(
    (shot: StepBuildShot | null) => {
      const key = keyFromPath(window.location.pathname);
      setViewing(shot && key ? { key, shot } : null);
    },
    [],
  );
  // ---------- features on this screen (SPEC §6.1): chips, outlines (F, `?feature=`), issue auto-link ----------
  const [displayName] = useDisplayName();
  const featuresApi = useProjectFeatures(slug, undefined, displayName);
  const featureData = featuresApi.data;
  const urlFeatureKey = searchParams.get("feature");
  const urlFeature = featureData?.features.find((f) => f.key === urlFeatureKey)?.id ?? null;
  const [drawerFeature, setDrawerFeature] = useState<string | null>(null);
  const highlightFeature = drawerFeature ?? urlFeature;
  const outlinesOn = prefs.featureOutlines || urlFeature !== null;
  const screenFeatures = useMemo(() => {
    const placed: PlacedFeature[] = [];
    const boxes: ScreenFeatureBox[] = [];
    const choices: FeatureChoice[] = [];
    if (!featureData || !screen) return { placed, boxes, choices };
    const byId = new Map(featureData.features.map((f) => [f.id, f]));
    const onScreen = new Set<string>();
    for (const o of featureData.occurrences) {
      const f = byId.get(o.featureId);
      if (o.screenKey !== screen.key || !f) continue;
      onScreen.add(f.id);
      placed.push({ featureId: f.id, box: o.box, kind: f.kind, name: f.name });
      if (o.box) boxes.push({ id: o.id, featureId: f.id, name: f.name, box: o.box });
    }
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    const project = featureData.features.filter((f) => f.active).sort(byName);
    choices.push(...project.filter((f) => onScreen.has(f.id)).map((f) => ({ id: f.id, name: f.name, onScreen: true })));
    choices.push(...project.filter((f) => !onScreen.has(f.id)).map((f) => ({ id: f.id, name: f.name, onScreen: false })));
    const inProject = new Set(project.map((f) => f.id));
    choices.push(...[...featureData.options].sort(byName).filter((o) => !inProject.has(o.id) && !byId.has(o.id)).map((o) => ({ id: o.id, name: o.name, onScreen: false })));
    return { placed, boxes, choices };
  }, [featureData, screen]);
  const refreshFeatures = featuresApi.refresh;
  const issueFeatures = useMemo(
    () => ({ placed: screenFeatures.placed, choices: screenFeatures.choices, onLinked: () => void refreshFeatures() }),
    [refreshFeatures, screenFeatures],
  );

  // ---------- inspect, colour picker, overlay Align (SPEC §6.1) ----------
  const frame = useMemo(() => ({ width: screen?.frameW ?? 1, height: screen?.frameH ?? 1 }), [screen?.frameW, screen?.frameH]);
  const align = useOverlayAlign({
    slug,
    screenKey: screen?.key ?? "",
    shot: shownShot,
    frame,
    enabled: prefs.overlay && shownShot !== null && !readOnly,
    onSaved: onAlignSaved,
  });
  const liveShot = useMemo(
    () => (shownShot ? { ...shownShot, overlay: isIdentity(align.transform) ? null : align.transform } : null),
    [align.transform, shownShot],
  );
  // B16: the design tree (packages made before B16 have none → texts and named layers as before).
  const targeting = useTargeting({ annotations: annotations.data, frame, shot: liveShot });

  const issues = useIssueWorkspace({
    slug,
    screen,
    shownShot,
    initial: initialIssues,
    annotations: annotations.data,
    canvasFilter: prefs.canvasFilter,
    listFilter: prefs.listFilter,
    setPrefs,
    readOnly,
    coordsRef,
    onViewShot,
    go: goNow,
    platform,
    platforms: project.platforms,
    isTeam,
    onPlatform: switchPlatform,
    assignees: initial.assignees,
    features: issueFeatures,
    onSend: (issue) => setSendIssue(issue.number),
    targeting,
    figmaFileKey: project.figmaFileKey,
  });
  useEffect(() => {
    leaveGuard.current = issues.confirmLeave;
  }, [issues.confirmLeave]);

  const inspector = useInspector({
    coordsRef,
    annotations: annotations.data,
    frame,
    tool: issues.tool,
    designUrl: screen?.imageUrl ?? "",
    shot: liveShot,
    targeting,
  });
  const inspectedSpecs = useMemo<InspectedSpecs>(() => {
    const s = inspector.shown?.specs;
    return s?.kind === "text" ? { fontKey: fontKey(s.font), hex: s.color } : null;
  }, [inspector.shown]);

  // ---------- re-check actions ----------
  /** Issues open on the shown platform from earlier rounds (re-check is per platform, SPEC §5). */
  const earlierOpen = useMemo(
    () =>
      issues.screenIssues.issues.filter(
        (i) => i.status !== "suggested" && i.duplicateOf === null && i.roundCreated < recheckRound && i.platforms.some((e) => e.platform === platform && e.status === "open"),
      ),
    [issues.screenIssues.issues, platform, recheckRound],
  );
  const confirmedOn = useCallback(
    (i: IssueDto) => i.platforms.find((e) => e.platform === platform)?.lastConfirmedRound ?? null,
    [platform],
  );
  const leftHere = earlierOpen.filter((i) => confirmedOn(i) !== recheckRound).length;
  const exitRecheck = useCallback(() => issues.confirmLeave(() => router.push(`/p/${slug}/dashboard`)), [issues, router, slug]);

  /** Re-syncs the progress after a decision; `counted` = the issue was waiting (so progress moves). */
  const afterRecheck = useCallback(
    (key: string, counted: boolean) => {
      void mutateRecheck(
        (cur) =>
          cur && counted
            ? {
                ...cur,
                done: cur.done + 1,
                pending: cur.pending.map((p) => (p.key === key ? { ...p, count: p.count - 1 } : p)).filter((p) => p.count > 0),
              }
            : cur,
        { revalidate: true },
      );
    },
    [mutateRecheck],
  );
  const stillThere = useCallback(
    (issue: IssueDto) => {
      const counted = confirmedOn(issue) !== recheckRound;
      issues.screenIssues
        .stillThere(issue, recheckRound, platform)
        .then(() => afterRecheck(issue.screenKey, counted))
        .catch(() => void mutateRecheck());
    },
    [afterRecheck, confirmedOn, issues.screenIssues, mutateRecheck, platform, recheckRound],
  );
  const fixed = useCallback(
    (issue: IssueDto) => {
      const counted = confirmedOn(issue) !== recheckRound;
      issues.screenIssues
        .setStatus(issue, "resolved", platform)
        .then(() => afterRecheck(issue.screenKey, counted))
        .catch(() => void mutateRecheck());
    },
    [afterRecheck, confirmedOn, issues.screenIssues, mutateRecheck, platform, recheckRound],
  );

  // Everything re-checked → toast and back to the dashboard (once).
  const recheckFinished = useRef(false);
  useEffect(() => {
    if (!recheckMode || !recheckData || recheckFinished.current || recheckData.pending.length > 0) return;
    recheckFinished.current = true;
    if (recheckData.total > 0) toast.success("Re-check complete — every issue is checked");
    else toast("Nothing to re-check yet");
    router.push(`/p/${slug}/dashboard`);
  }, [recheckData, recheckMode, router, slug]);

  // ---------- review flow (SPEC §6.1): both platforms per screen, or one platform at a time ----------
  const toggleReviewedFor = useCallback(
    (p: Platform) => {
      if (screen && !readOnly && !recheckOn.current) void setReviewed(screen, screen.reviewed[p] === null, p);
    },
    [readOnly, screen, setReviewed],
  );
  const toggleReviewed = useCallback(() => toggleReviewedFor(platform), [platform, toggleReviewedFor]);
  const reviewStep = useMemo<NextReviewStep | null>(
    () => (index >= 0 ? nextReviewStep({ screens, index, platform, platforms: project.platforms, order: prefs.reviewOrder }) : null),
    [index, platform, prefs.reviewOrder, project.platforms, screens],
  );
  /** Goes where the review continues (another platform here, or the next screen) without marking anything. */
  const followStep = useCallback(
    (step: NextReviewStep | null) => {
      if (!step || step.kind === "end") return;
      if (step.kind === "platform") {
        switchPlatform(step.platform);
        return;
      }
      leaveGuard.current(() => {
        if (step.platform !== platformRef.current) switchPlatform(step.platform);
        goNow(step.key);
      });
    },
    [goNow, switchPlatform],
  );
  const reviewAndNext = useCallback(() => {
    if (!screen || !reviewStep) return;
    void setReviewed(screen, true, platform);
    if (reviewStep.kind === "platform") toast(`${PLATFORM_LABEL[platform]} ✓ — now check ${PLATFORM_LABEL[reviewStep.platform]}`);
    else if (reviewStep.missingOther)
      toast(`${PLATFORM_LABEL[platform]} ✓ — no ${PLATFORM_LABEL[reviewStep.missingOther]} screenshot on this screen yet`);
    followStep(reviewStep);
  }, [followStep, platform, reviewStep, screen, setReviewed]);

  // ---------- Align (SPEC §6.1): A or the toolbar button; turns Overlay on ----------
  const canAlign = !readOnly && shownShot !== null;
  const toggleAlign = useCallback(() => {
    if (!canAlign) return;
    if (align.active) {
      align.setActive(false);
      return;
    }
    if (!prefs.overlay) setPrefs({ overlay: true });
    align.setActive(true);
  }, [align, canAlign, prefs.overlay, setPrefs]);
  const designBar = useMemo(() => designStatusBarHeight(annotations.data), [annotations.data]);

  // ---------- first-visit tips ----------
  const tour = useStepTour(!narrow && !recheckMode);
  const journey = useJourney(slug);
  const guideRef = useRef<(() => void) | null>(null);
  const openGuide = useCallback(() => guideRef.current?.(), []);
  const setupRef = useRef<(() => void) | null>(null);

  // ---------- duplicate screens (SPEC §6.3) ----------
  const canMarkDuplicate = Boolean(screen && !readOnly && !recheckMode && !screen.duplicate);
  const unhide = useCallback(
    async (key: string, undoMove: boolean, navigate = true) => {
      try {
        const r = await postJson<{ key: string; movedBack: number[] }>(`/api/p/${slug}/s/${key}/unhide`, { undoMove });
        await mutate();
        issues.screenIssues.revalidate();
        toast.success(undoMove ? `Screen is back${r.movedBack.length ? ` with ${r.movedBack.length === 1 ? "1 issue" : `${r.movedBack.length} issues`}` : ""}` : "Screen is visible again");
        if (navigate) goNow(key);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't unhide the screen.");
      }
    },
    [goNow, issues.screenIssues, mutate, slug],
  );
  const afterMarked = useCallback(
    (r: MarkDuplicateResult) => {
      const here = latest.current.find((s) => s.key === r.key);
      const visible = latest.current.filter((s) => !s.duplicate && s.key !== r.key);
      const target = here ? (visible.find((s) => s.position > here.position) ?? [...visible].reverse().find((s) => s.position < here.position)) : visible[0];
      void mutate(
        (list) => (list ?? latest.current).map((x) => (x.key === r.key ? { ...x, duplicate: { of: r.original.key, ofName: r.original.name, note: null, markedAt: new Date().toISOString(), markedBy: null } } : x)),
        { revalidate: true },
      );
      if (target && keyFromPath(window.location.pathname) === r.key) goNow(target.key);
      issues.screenIssues.revalidate();
      const moved = r.moved.length ? ` · ${r.moved.length === 1 ? "1 issue" : `${r.moved.length} issues`} moved` : "";
      toast(`Hidden as duplicate of ${r.original.name}${moved}`, {
        duration: UNDO_TOAST_MS,
        action: { label: "Undo", onClick: () => void unhide(r.key, true) },
      });
    },
    [goNow, issues.screenIssues, mutate, unhide],
  );

  // ---------- shortcuts ----------
  useShortcuts({
    ArrowRight: () => goRelative(1),
    ArrowLeft: () => goRelative(-1),
    r: toggleReviewed,
    p: togglePlatform,
    m: () => setMapOpen(true),
    "?": () => setHelpOpen(true),
    a: toggleAlign,
    c: () => issues.setTool("comment"),
    h: () => issues.setTool(issues.tool === "hand" ? "comment" : "hand"),
    ...(narrow ? {} : { i: () => issues.setTool(issues.tool === "picker" ? "comment" : "picker") }),
    ...(issues.tool === "picker" ? { Escape: () => issues.setTool("comment") } : {}),
    ...(targeting ? { "[": inspector.levelUp, "]": inspector.levelDown } : {}),
    ...(canMarkDuplicate && screen ? { D: () => setDupFor(screen) } : {}),
  });

  const categoryName = useMemo(
    () => categories.find((c) => c.id === screen?.categoryId)?.name ?? "",
    [categories, screen?.categoryId],
  );

  if (!screen) {
    return (
      <ScreenNotFound
        projectName={project.name}
        firstHref={screens[0] ? stepPath(slug, screens[0].key) : null}
        dashboardHref={`/p/${slug}/dashboard`}
      />
    );
  }

  const reviewNextLabel: ReviewNextLabel =
    readOnly
      ? index < screens.length - 1
        ? { kind: "screen", text: screens[index + 1]!.displayName }
        : null
      : reviewStep?.kind === "platform"
        ? { kind: "platform", text: `${PLATFORM_LABEL[reviewStep.platform]} on this screen` }
        : reviewStep?.kind === "screen"
          ? {
              kind: "screen",
              text: `${screens[reviewStep.index]!.displayName}${multi && reviewStep.platform !== platform ? ` (${PLATFORM_LABEL[reviewStep.platform]})` : ""}`,
            }
          : null;
  const firstUnreviewed = (p: Platform) => screens.find((s) => s.reviewed[p] === null && !(s.key === screen.key && p === platform));
  const leftOn = screens.filter((s) => s.reviewed[platform] === null && s.key !== screen.key).length;
  const otherLeft = project.platforms.find((p) => p !== platform && firstUnreviewed(p));
  const reviewEnd =
    leftOn > 0
      ? {
          kind: "unreviewed" as const,
          text: `${leftOn === 1 ? "1 screen" : `${leftOn} screens`} not reviewed${multi ? ` on ${PLATFORM_LABEL[platform]}` : ""} — go there`,
          onClick: () => {
            const first = firstUnreviewed(platform);
            if (first) go(first.key);
          },
        }
      : otherLeft
        ? {
            kind: "other" as const,
            text: `${PLATFORM_LABEL[platform]} done — start ${PLATFORM_LABEL[otherLeft]}`,
            onClick: () => {
              const first = firstUnreviewed(otherLeft);
              switchPlatform(otherLeft);
              if (first && first.key !== screen.key) go(first.key);
            },
          }
        : { kind: "dashboard" as const, onClick: () => router.push(`/p/${slug}/dashboard`) };
  const aspectWarning = shownShot ? hasAspectWarning({ width: screen.frameW, height: screen.frameH }, shownShot) : false;
  const platformToggle = multi ? (
    <div data-tour="platform" className="flex">
      <Segmented
        label="Platform"
        value={platform}
        onChange={switchPlatform}
        options={project.platforms.map((p) => ({ value: p, label: PLATFORM_LABEL[p], hint: `Check the ${PLATFORM_LABEL[p]} build · P switches` }))}
      />
    </div>
  ) : null;
  const sendTarget = sendIssue !== null ? issues.screenIssues.issues.find((i) => i.number === sendIssue) : undefined;
  const specsList = (size: "compact" | "large") => (
    <SpecsList
      annotations={annotations.data}
      loading={annotations.isLoading}
      error={Boolean(annotations.error)}
      selection={selection}
      onSelect={setSelection}
      inspected={inspectedSpecs}
      size={size}
    />
  );

  // Screen status per platform (SPEC §7) from this screen's issues; duplicates and suggestions don't count.
  const counted = issues.screenIssues.issues.filter((i) => i.status !== "suggested" && i.duplicateOf === null);
  const countOn = (p: Platform, status: "open" | "resolved") => counted.filter((i) => i.platforms.some((x) => x.platform === p && x.status === status)).length;
  const statusOf = (p: Platform) => screenStatus({ reviewed: screen.reviewed[p] !== null, open: countOn(p, "open"), resolved: countOn(p, "resolved") });

  return (
    <JourneyActionsProvider
      slug={slug}
      round={project.currentRound}
      platforms={project.platforms}
      readOnly={archived}
      current={journey.data?.journey.current ?? null}
      categories={categories.map((c) => ({ key: c.key, name: c.name }))}
      guideRef={guideRef}
      setupRef={setupRef}
    >
    <div className={narrow ? "flex min-h-dvh flex-col" : "flex h-dvh flex-col overflow-hidden"} data-screen-key={screen?.key}>
      <StepTopBar
        journey={narrow ? null : <JourneyCompact slug={slug} data={journey.data} />}
        screenStatus={
          <span className="hidden shrink-0 md:inline-flex" title={project.platforms.map((p) => `${PLATFORM_LABEL[p]}: ${SCREEN_STATUS_LABEL[statusOf(p)]}`).join(" · ")}>
            <ScreenStatusBadge status={statusOf(platform)} open={countOn(platform, "open")} tag={multi ? PLATFORM_LABEL[platform] : null} className="text-xs" labelClassName="sr-only 2xl:not-sr-only" />
          </span>
        }
        onGuide={openGuide}
        project={project}
        categoryName={categoryName}
        screen={screen}
        index={index}
        total={screens.length}
        onPrev={() => goRelative(-1)}
        onNext={() => goRelative(1)}
        onFirst={() => screens[0] && go(screens[0].key)}
        onToggleReviewedFor={toggleReviewedFor}
        onMap={() => setMapOpen(true)}
        onHelp={() => setHelpOpen(true)}
        onShowTips={narrow ? undefined : tour.restart}
        reviewOrder={prefs.reviewOrder}
        onReviewOrder={(reviewOrder) => setPrefs({ reviewOrder })}
        onPasteFromClaude={() => setPasteOpen(true)}
        onExportClaude={() => setExportOpen(true)}
        onSetupClaude={() => setupRef.current?.()}
        onDeleteScreen={isTeam && !readOnly && !recheckMode ? () => setDeleteOpen(true) : undefined}
        onMarkDuplicate={canMarkDuplicate ? () => setDupFor(screen) : undefined}
        onFixWithVenn={() => setVennOpen(true)}
        readOnly={readOnly}
        platform={platform}
        recheck={
          recheckMode
            ? {
                done: recheckData?.done ?? null,
                total: recheckData?.total ?? null,
                canPrev: nextPending(screens.map((s) => s.key), pendingKeys, screen.key, -1) !== null,
                canNext: nextPending(screens.map((s) => s.key), pendingKeys, screen.key, 1) !== null,
                onExit: exitRecheck,
              }
            : undefined
        }
      />
      {archived ? (
        <p role="note" className="border-b bg-neutral-100 px-4 py-2 text-sm text-neutral-700">
          This project is archived, so it is read-only. Ask your team to restore it to add issues or build shots.
        </p>
      ) : narrow ? (
        <p role="note" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Read-only on small screens — use a wider window to upload or comment.
        </p>
      ) : null}
      {screen.duplicate ? (
        <p role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-neutral-100 px-4 py-2 text-sm text-neutral-800" data-testid="hidden-banner">
          <span>
            Hidden as duplicate of <strong>{screen.duplicate.ofName}</strong>
            {screen.duplicate.markedBy ? ` by ${screen.duplicate.markedBy}` : ""}. It isn&apos;t in navigation, counts or exports.
            {screen.duplicate.note ? <span className="text-neutral-600"> “{screen.duplicate.note}”</span> : null}
          </span>
          <Button variant="outline" size="xs" onClick={() => go(screen.duplicate!.of)}>
            Go to original
          </Button>
          {readOnly ? null : (
            <Button variant="outline" size="xs" onClick={() => void unhide(screen.key, false)} data-testid="banner-unhide">
              Unhide
            </Button>
          )}
        </p>
      ) : null}
      {annotations.data && !annotations.data.tree ? (
        <PreciseTargetingBanner
          slug={slug}
          refresh={isTeam && !archived ? { projectId: project.id, figmaFileKey: project.figmaFileKey, screenKeys: screens.map((s) => s.key) } : null}
          onRefreshed={() => window.location.reload()}
        />
      ) : null}
      <div className={narrow ? "flex flex-col" : "flex min-h-0 flex-1"}>
        <ScreenCanvas
          className={narrow ? "h-[70dvh]" : "flex-1"}
          frame={{ width: screen.frameW, height: screen.frameH }}
          design={{ url: screen.imageUrl, width: screen.imageW, height: screen.imageH }}
          build={shownShot ? { url: shownShot.url, width: shownShot.width, height: shownShot.height } : null}
          prefs={prefs}
          setPrefs={setPrefs}
          legend={specsList("compact")}
          designLayer={
            <>
              {annotations.data ? (
                <>
                  <SpecsLayer annotations={annotations.data} overlayOn={prefs.specsOverlay} selection={selection} />
                  <InspectLayer hover={inspector.hover} measurement={inspector.measurement} frame={frame} />
                </>
              ) : null}
              {outlinesOn ? <FeatureLayer boxes={screenFeatures.boxes} frame={frame} highlight={highlightFeature} /> : null}
            </>
          }
          designHeader={
            featureData ? (
              <FeatureChips
                slug={slug}
                screenKey={screen.key}
                platform={platform}
                multi={multi}
                data={featureData}
                api={featuresApi}
                readOnly={readOnly}
                isTeam={isTeam}
                highlight={highlightFeature}
                onHighlight={setDrawerFeature}
                onOpenIssue={(n) => leaveGuard.current(() => issues.requestOpen(n))}
              />
            ) : null
          }
          buildLayer={<BuildTargetOutline hover={inspector.hover} targeting={targeting} />}
          renderLayer={issues.renderLayer}
          topLayer={inspector.picker ? (target) => <PickerLayer target={target} onPick={inspector.pick} /> : undefined}
          overlayTransform={align.transform}
          align={align.active ? { onChange: align.change } : null}
          alignButton={readOnly ? null : { active: align.active, onToggle: toggleAlign }}
          alignPanel={align.active ? <AlignPanel align={align} platform={platform} designStatusBar={designBar} frame={frame} /> : null}
          help={<HelpPopover open={helpOpen} onOpenChange={setHelpOpen} onGuide={openGuide} />}
          viewportHeight={project.viewportHeight}
          tool={issues.tool}
          onToolChange={issues.setTool}
          canComment={!readOnly}
          toolbarExtra={issues.toolbarFilter}
          coordsRef={coordsRef}
          buildHeader={
            <>
              {narrow ? null : platformToggle}
              {currentShot ? (
                <BuildShotHeader
                  slug={slug}
                  screenKey={screen.key}
                  platform={platform}
                  viewing={viewingShot}
                  shown={shownShot ?? currentShot}
                  onStitch={stitch.openTray}
                  onRestitch={stitch.restitch}
                  aspectWarning={aspectWarning}
                  onBackToCurrent={() => setViewing(null)}
                  onView={(shot) => setViewing(shot ? { key: screen.key, shot } : null)}
                  onReplace={() => fileInput.current?.click()}
                  readOnly={readOnly}
                  design={designImage(screen)}
                />
              ) : null}
            </>
          }
          buildEmpty={
            <BuildDropZone
              platform={multi ? PLATFORM_LABEL[platform] : null}
              onChoose={() => fileInput.current?.click()}
              onStitch={stitch.openTray}
              long={isLongScreen(screen.frameH, project.viewportHeight)}
              readOnly={archived ? "archived" : narrow ? "narrow" : false}
            />
          }
          buildBusy={uploading === screen.key ? <UploadingNotice /> : null}
          buildPanel={readOnly ? null : <StitchTray api={stitch} onAddFiles={() => fileInput.current?.click()} />}
          onDropFiles={readOnly ? undefined : (files) => takeFiles(files, screen)}
          narrow={
            narrow
              ? {
                  target: narrowTarget,
                  switcher: (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Segmented
                        label="Image"
                        value={narrowTarget}
                        onChange={setNarrowTarget}
                        options={[
                          { value: "design", label: "Design" },
                          { value: "build", label: "Build" },
                        ]}
                      />
                      {platformToggle}
                    </div>
                  ),
                }
              : null
          }
        />
        <SidePanel
          prefs={prefs}
          setPrefs={setPrefs}
          narrow={narrow}
          notice={recheckMode ? null : <NextStepBanner slug={slug} next={journey.data?.next} round={project.currentRound} />}
          specs={specsList("large")}
          notes={
            screen ? (
              <DesignNotes slug={slug} context={annotations.data?.designContext} stateLabel={screen.stateLabel} fileKey={project.figmaFileKey} loading={annotations.isLoading} />
            ) : null
          }
          noteCount={screen?.notes ?? 0}
          issues={issues.list}
          issueCount={issues.openCount}
          inspector={
            inspector.enabled && !narrow ? (
              <InspectorCard hit={inspector.shown} picker={inspector.picker} measurement={inspector.measurement} samplerError={inspector.samplerError} />
            ) : null
          }
          top={
            recheckMode ? (
              <RecheckPanel
                platform={platform}
                label={multi ? PLATFORM_LABEL[platform] : null}
                round={recheckRound}
                issues={earlierOpen}
                openNumber={issues.openNumber}
                onSelect={issues.select}
                onStillThere={stillThere}
                onFixed={fixed}
              />
            ) : undefined
          }
          footer={
            recheckMode ? (
              <RecheckFooter
                leftHere={leftHere}
                hasNext={nextPending(screens.map((s) => s.key), pendingKeys, screen.key, 1) !== null}
                onNext={() => goRelative(1)}
              />
            ) : (
            <ReviewFooter
              reviewed={screen.reviewed[platform] !== null}
              readOnly={readOnly}
              next={reviewNextLabel}
              onReviewNext={reviewAndNext}
              onFollow={() => (readOnly ? goRelative(1) : followStep(reviewStep))}
              onToggleReviewed={toggleReviewed}
              end={reviewEnd}
            />
            )
          }
        />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept={BUILD_SHOT_TYPES.join(",")}
        multiple
        aria-label="Build shot file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          takeFiles(files, screen); // the copies are being read; only then is the input cleared
          e.target.value = "";
        }}
      />
      {stitch.session ? (
        <StitchDialog
          open
          onOpenChange={(o) => (o ? undefined : stitch.closeSession())}
          items={stitch.session.items}
          initial={stitch.session.initial}
          design={{ url: screen.imageUrl, width: screen.imageW, height: screen.imageH }}
          onUse={async (upload) => {
            const saved = await startStitched(upload, screen, platform);
            if (saved) stitch.finished();
            return saved;
          }}
        />
      ) : null}
      <NameGate open={gate.open} onOpenChange={gate.onOpenChange} onDone={gate.onDone} />
      {issues.dialogs}
      <MapDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        slug={slug}
        currentKey={screen.key}
        platform={platform}
        size={prefs.mapSize}
        onSize={(mapSize) => setPrefs({ mapSize })}
        images={mapImages}
        duplicates={
          readOnly || recheckMode
            ? undefined
            : {
                onMarkDuplicate: (key, displayName) => {
                  setMapOpen(false);
                  setDupFor({ key, displayName });
                },
                onUnhide: (key) => unhide(key, false, false),
              }
        }
        onGo={(key) => {
          setMapOpen(false);
          go(key);
        }}
        onOpenIssue={(_screenKey, n) => {
          setMapOpen(false);
          leaveGuard.current(() => issues.requestOpen(n));
        }}
      />
      <FirstPassDialog
        issueCount={firstPassDialog}
        onClose={() => setFirstPassDialog(null)}
        onOpenDashboard={() => {
          setFirstPassDialog(null);
          router.push(`/p/${slug}/dashboard`);
        }}
      />
      {tour.open ? <StepTour step={tour.step} onNext={tour.next} onSkip={tour.skip} multi={multi} onGuide={openGuide} /> : null}
      {sendTarget ? (
        <SendDialog
          slug={slug}
          scope={{ kind: "issue", number: sendTarget.number }}
          open
          onOpenChange={(o) => !o && setSendIssue(null)}
          readOnly={archived}
        />
      ) : null}
      {isTeam ? (
        <DeleteScreenDialog
          slug={slug}
          screen={screen}
          issueCount={issues.screenIssues.issues.length}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onDeleted={(key) => {
            const at = screens.findIndex((s) => s.key === key);
            const target = screens[at + 1] ?? screens[at - 1];
            void mutate((list) => (list ?? latest.current).filter((x) => x.key !== key), { revalidate: false });
            if (target) goNow(target.key);
            else router.refresh(); // no screens left → "This project has no screens"
          }}
          onRestored={(key) => {
            void mutate().then(() => goNow(key));
          }}
        />
      ) : null}
      {dupFor ? (
        <MarkDuplicateDialog slug={slug} screen={dupFor} open onOpenChange={(o) => !o && setDupFor(null)} onDone={afterMarked} />
      ) : null}
      {vennOpen ? (
        <FixWithVennDialog
          slug={slug}
          scope={{ kind: "screen", key: screen.key }}
          title={`Open issues on ${screen.displayName}`}
          open
          onOpenChange={setVennOpen}
          readOnly={archived}
        />
      ) : null}
      <PasteFromClaudeDialog open={pasteOpen} onOpenChange={setPasteOpen} slug={slug} isTeam={isTeam} onChanged={() => issues.screenIssues.revalidate()} />
      <ExportClaudeDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        slug={slug}
        round={project.currentRound}
        platforms={project.platforms}
        categories={categories.map((c) => ({ key: c.key, name: c.name }))}
      />
    </div>
    </JourneyActionsProvider>
  );
}
