"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { POLL_INTERVAL_MS } from "@shared/constants";
import { NameGate } from "@/components/app/name-gate";
import { preloadScreenIssues } from "@/components/issues/use-screen-issues";
import { useIssueWorkspace } from "@/components/issues/use-issue-workspace";
import { Segmented } from "@/components/app/segmented";
import { preloadAnnotations, useAnnotations } from "@/hooks/use-annotations";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useProjectPrefs } from "@/hooks/use-project-prefs";
import { isTypingTarget, useShortcuts } from "@/hooks/use-shortcuts";
import { getJson, postJson } from "@/lib/api-client";
import { hasAspectWarning } from "@/lib/step/aspect";
import { BUILD_SHOT_TYPES } from "@/lib/step/build-shot";
import { saveLastScreen } from "@/lib/step/last-screen";
import type { SpecsSelection } from "@/lib/step/specs";
import { stepPath, type StepBuildShot, type StepData, type StepScreen } from "@/lib/step/types";
import { BuildDropZone, BuildShotHeader, UploadingNotice } from "./build-shot-parts";
import type { IssueDto } from "@/lib/issues/types";
import type { CanvasCoords, CanvasTarget } from "./canvas-coords";
import { MapDialog } from "./map-dialog";
import { ScreenCanvas } from "./screen-canvas";
import { ScreenNotFound } from "./screen-not-found";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { ReviewFooter, SidePanel } from "./side-panel";
import { SpecsLayer } from "./specs-layer";
import { SpecsList } from "./specs-list";
import { StepTopBar } from "./step-top-bar";
import { useBuildShotUpload } from "./use-build-shot-upload";

const NARROW_QUERY = "(max-width: 899px)";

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
}: {
  initial: StepData;
  /** Issues of the server-rendered screen and the `?issue=` to open. */
  initialIssues: { screenKey: string; issues: IssueDto[]; open: number | null };
  resumed: boolean;
}) {
  const { project, categories } = initial;
  const slug = project.slug;
  const pathname = usePathname();
  const router = useRouter();
  const currentKey = keyFromPath(pathname) ?? "";

  const { data: screens = initial.screens, mutate } = useSWR(
    `/api/p/${slug}/screens`,
    (url: string) => getJson<{ screens: StepScreen[] }>(url).then((r) => r.screens),
    { fallbackData: initial.screens, refreshInterval: POLL_INTERVAL_MS, refreshWhenHidden: false, revalidateOnFocus: true, revalidateOnMount: false },
  );

  // `fallbackData` isn't written to the SWR cache, so optimistic updaters fall back to what is rendered.
  const latest = useRef(screens);
  useEffect(() => {
    latest.current = screens;
  }, [screens]);

  const index = screens.findIndex((s) => s.key === currentKey);
  const screen = index >= 0 ? screens[index]! : null;
  const [prefs, setPrefs] = useProjectPrefs(slug);
  const narrow = useMediaQuery(NARROW_QUERY);
  const [narrowTarget, setNarrowTarget] = useState<CanvasTarget>("design");
  const [mapOpen, setMapOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [selection, setSelection] = useState<SpecsSelection>(null);
  const [viewing, setViewing] = useState<{ key: string; shot: StepBuildShot } | null>(null);
  const [firstPassDone, setFirstPassDone] = useState(project.firstPassCompletedAt !== null);
  const fileInput = useRef<HTMLInputElement>(null);
  const coordsRef = useRef<CanvasCoords | null>(null);

  // ---------- navigation ----------
  const goNow = useCallback(
    (key: string) => {
      if (keyFromPath(window.location.pathname) === key) return;
      window.history.pushState(null, "", stepPath(slug, key));
      setSelection(null);
    },
    [slug],
  );
  // Set below once the issue workspace exists: asks before dropping an unsaved comment.
  const leaveGuard = useRef<(then: () => void) => void>((then) => then());
  const go = useCallback((key: string) => leaveGuard.current(() => goNow(key)), [goNow]);
  const goRelative = useCallback(
    (delta: 1 | -1) => {
      const at = screens.findIndex((s) => s.key === keyFromPath(window.location.pathname));
      const next = screens[at + delta];
      if (at >= 0 && next) go(next.key);
    },
    [go, screens],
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
    img.decoding = "async";
    img.src = next.imageUrl;
    preloadAnnotations(next.annotationsUrl);
    preloadScreenIssues(slug, next.key);
  }, [next, slug]);

  // ---------- reviewed ----------
  const setReviewed = useCallback(
    async (s: StepScreen, reviewed: boolean) => {
      const patch = (list: StepScreen[] | undefined, value: Pick<StepScreen, "reviewedAt" | "reviewedBy">) =>
        (list ?? latest.current).map((x) => (x.key === s.key ? { ...x, ...value } : x));
      const before = { reviewedAt: s.reviewedAt, reviewedBy: s.reviewedBy };
      void mutate((list) => patch(list, { reviewedAt: reviewed ? new Date().toISOString() : null, reviewedBy: s.reviewedBy }), {
        revalidate: false,
      });
      try {
        const res = await postJson<{ reviewedAt: string | null; reviewedBy: string | null; firstPassCompletedAt: string | null }>(
          `/api/p/${slug}/s/${s.key}/reviewed`,
          { reviewed },
        );
        void mutate((list) => patch(list, { reviewedAt: res.reviewedAt, reviewedBy: res.reviewedBy }), { revalidate: false });
        if (res.firstPassCompletedAt && !firstPassDone) {
          setFirstPassDone(true);
          toast.success("First pass complete — every screen is reviewed", {
            action: { label: "Open dashboard", onClick: () => router.push(`/p/${slug}/dashboard`) },
          });
        }
      } catch (err) {
        void mutate((list) => patch(list, before), { revalidate: false });
        toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.");
      }
    },
    [firstPassDone, mutate, router, slug],
  );

  // ---------- build shots ----------
  const onUploaded = useCallback(
    (key: string, shot: StepBuildShot) => {
      setViewing(null);
      void mutate((list) => (list ?? latest.current).map((x) => (x.key === key ? { ...x, buildShot: shot } : x)), { revalidate: false });
    },
    [mutate],
  );
  const { uploading, start, gate } = useBuildShotUpload({ slug, projectId: project.id, onUploaded });
  const readOnly = narrow;

  useEffect(() => {
    if (readOnly || !screen) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      start(file, screen);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [readOnly, screen, start]);

  // ---------- specs ----------
  const annotations = useAnnotations(screen?.annotationsUrl ?? null);

  // ---------- issues ----------
  const viewingShot = screen && viewing && viewing.key === screen.key && viewing.shot.id !== screen.buildShot?.id ? viewing.shot : null;
  const shownShot = viewingShot ?? screen?.buildShot ?? null;
  const onViewShot = useCallback(
    (shot: StepBuildShot | null) => {
      const key = keyFromPath(window.location.pathname);
      setViewing(shot && key ? { key, shot } : null);
    },
    [],
  );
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
  });
  useEffect(() => {
    leaveGuard.current = issues.confirmLeave;
  }, [issues.confirmLeave]);

  // ---------- shortcuts ----------
  const toggleReviewed = useCallback(() => {
    if (screen && !readOnly) void setReviewed(screen, screen.reviewedAt === null);
  }, [readOnly, screen, setReviewed]);
  useShortcuts({
    ArrowRight: () => goRelative(1),
    ArrowLeft: () => goRelative(-1),
    r: toggleReviewed,
    m: () => setMapOpen(true),
    "?": () => setShortcutsOpen(true),
    c: () => issues.setTool("comment"),
    h: () => issues.setTool(issues.tool === "hand" ? "comment" : "hand"),
  });

  const categoryName = useMemo(
    () => categories.find((c) => c.id === screen?.categoryId)?.name ?? "",
    [categories, screen?.categoryId],
  );

  if (!screen) {
    return <ScreenNotFound projectName={project.name} firstHref={screens[0] ? stepPath(slug, screens[0].key) : null} />;
  }

  const aspectWarning = shownShot ? hasAspectWarning({ width: screen.frameW, height: screen.frameH }, shownShot) : false;
  const specsList = (size: "compact" | "large") => (
    <SpecsList
      annotations={annotations.data}
      loading={annotations.isLoading}
      error={Boolean(annotations.error)}
      selection={selection}
      onSelect={setSelection}
      size={size}
    />
  );

  return (
    <div className={narrow ? "flex min-h-dvh flex-col" : "flex h-dvh flex-col overflow-hidden"}>
      <StepTopBar
        project={project}
        categoryName={categoryName}
        screen={screen}
        index={index}
        total={screens.length}
        onPrev={() => goRelative(-1)}
        onNext={() => goRelative(1)}
        onFirst={() => screens[0] && go(screens[0].key)}
        onToggleReviewed={toggleReviewed}
        onMap={() => setMapOpen(true)}
        onShortcuts={() => setShortcutsOpen(true)}
        readOnly={readOnly}
      />
      {narrow ? (
        <p role="note" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Read-only on small screens — use a wider window to upload or comment.
        </p>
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
            annotations.data ? <SpecsLayer annotations={annotations.data} overlayOn={prefs.specsOverlay} selection={selection} /> : null
          }
          renderLayer={issues.renderLayer}
          tool={issues.tool}
          onToolChange={issues.setTool}
          canComment={!readOnly}
          toolbarExtra={issues.toolbarFilter}
          coordsRef={coordsRef}
          buildHeader={
            screen.buildShot ? (
              <BuildShotHeader
                slug={slug}
                screenKey={screen.key}
                viewing={viewingShot}
                aspectWarning={aspectWarning}
                onBackToCurrent={() => setViewing(null)}
                onView={(shot) => setViewing(shot ? { key: screen.key, shot } : null)}
                onReplace={() => fileInput.current?.click()}
                readOnly={readOnly}
              />
            ) : null
          }
          buildEmpty={<BuildDropZone onChoose={() => fileInput.current?.click()} readOnly={readOnly} />}
          buildBusy={uploading === screen.key ? <UploadingNotice /> : null}
          onDropFile={readOnly ? undefined : (file) => start(file, screen)}
          narrow={
            narrow
              ? {
                  target: narrowTarget,
                  switcher: (
                    <Segmented
                      label="Image"
                      value={narrowTarget}
                      onChange={setNarrowTarget}
                      options={[
                        { value: "design", label: "Design" },
                        { value: "build", label: "Build" },
                      ]}
                    />
                  ),
                }
              : null
          }
        />
        <SidePanel
          prefs={prefs}
          setPrefs={setPrefs}
          narrow={narrow}
          specs={specsList("large")}
          issues={issues.list}
          issueCount={issues.openCount}
          footer={
            <ReviewFooter
              reviewed={screen.reviewedAt !== null}
              isLast={index === screens.length - 1}
              readOnly={readOnly}
              onNext={() => goRelative(1)}
              onToggleReviewed={toggleReviewed}
              onReviewNext={() => {
                void setReviewed(screen, true);
                goRelative(1);
              }}
            />
          }
        />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept={BUILD_SHOT_TYPES.join(",")}
        aria-label="Build shot file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) start(file, screen);
        }}
      />
      <NameGate open={gate.open} onOpenChange={gate.onOpenChange} onDone={gate.onDone} />
      {issues.dialogs}
      <MapDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        categories={categories}
        screens={screens}
        currentKey={screen.key}
        onGo={(key) => {
          setMapOpen(false);
          go(key);
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
