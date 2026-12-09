"use client";

import { LightbulbIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";

/** Once per browser (SPEC §6.1 first-visit tips). */
export const TOUR_STORAGE_KEY = "snag:tour";

type Side = "top" | "bottom" | "left";

interface TourStep {
  /** `data-tour` value of the element it points at. */
  anchor: string;
  side: Side;
  title: string;
  body: string;
  /** Only on two-platform projects. */
  multiOnly?: boolean;
}

const STEPS: readonly TourStep[] = [
  {
    anchor: "journey",
    side: "bottom",
    title: "Where the project is",
    body: "This shows the project's stage — screenshots, review, hand-off, fixing, re-check. Click it for the full journey and the next step.",
  },
  {
    anchor: "toolbar",
    side: "top",
    title: "Your tools are down here",
    body: "Comment, Hand and Colour picker on the left; Side by side, Overlay and Align under Compare. Hover a button for its name and key — ? lists them all.",
  },
  {
    anchor: "platform",
    side: "bottom",
    title: "iOS or Android",
    body: "Pick the build you are checking (or press P). Its screenshot, pins, counts and Reviewed follow.",
    multiOnly: true,
  },
  {
    anchor: "side-panel",
    side: "left",
    title: "Inspector and Specs",
    body: "Hover the design to see an element's font, colour and size at the top of this panel. The Specs tab lists every font and colour.",
  },
  {
    anchor: "review-next",
    side: "left",
    title: "Mark reviewed & next",
    body: "When a screen is checked, mark it here (R marks the shown platform). It takes you to the other platform or the next screen.",
  },
];

function stepsFor(multi: boolean): readonly TourStep[] {
  return STEPS.filter((s) => multi || !s.multiOnly);
}

function isDone(): boolean {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "done";
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

/** Tour state: opens once (after a short pause) when `enabled` and not done in this browser; "Show tips again" restarts. */
export function useStepTour(enabled: boolean) {
  const [state, setState] = useState({ open: false, step: 0 });
  useEffect(() => {
    if (!enabled || isDone()) return;
    const t = window.setTimeout(() => setState({ open: true, step: 0 }), 800);
    return () => window.clearTimeout(t);
  }, [enabled]);
  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "done");
    } catch {
      // storage blocked: closes for this page only
    }
    setState({ open: false, step: 0 });
  }, []);
  return {
    open: enabled && state.open,
    step: state.step,
    next: (count: number) => (state.step + 1 >= count ? finish() : setState({ open: true, step: state.step + 1 })),
    skip: finish,
    restart: () => setState({ open: true, step: 0 }),
  };
}

type Rect = { top: number; left: number; width: number; height: number };

function cardStyle(r: Rect | null, side: Side): CSSProperties {
  const W = 300;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!r) return { top: vh / 2 - 90, left: vw / 2 - W / 2, width: W };
  const clampX = (x: number) => Math.min(vw - W - 12, Math.max(12, x));
  if (side === "top") return { bottom: vh - r.top + 14, left: clampX(r.left + r.width / 2 - W / 2), width: W };
  if (side === "bottom") return { top: r.top + r.height + 14, left: clampX(r.left + r.width / 2 - W / 2), width: W };
  return { top: Math.min(vh - 200, Math.max(12, r.top + r.height / 2 - 80)), right: vw - r.left + 14, width: W };
}

/** The tips card next to the highlighted element. Skippable; Esc skips. */
export function StepTour({
  step,
  onNext,
  onSkip,
  multi,
  onGuide,
}: {
  step: number;
  onNext: (count: number) => void;
  onSkip: () => void;
  multi: boolean;
  /** The last tip offers "Open the guide" (SPEC §6.1). */
  onGuide?: () => void;
}) {
  const steps = stepsFor(multi);
  const current = steps[Math.min(step, steps.length - 1)]!;
  const [rect, setRect] = useState<Rect | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector(`[data-tour="${current.anchor}"]`);
      const r = el?.getBoundingClientRect();
      setRect(r && r.width > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current.anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);

  const last = step >= steps.length - 1;
  return (
    <>
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[60] rounded-xl ring-4 ring-indigo-500/70 ring-offset-2 transition-all"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      ) : null}
      <div
        role="dialog"
        aria-label="Tips"
        aria-describedby="tour-body"
        data-testid="tour"
        className="fixed z-[61] flex flex-col gap-2 rounded-xl border bg-white p-4 text-sm shadow-xl"
        style={cardStyle(rect, current.side)}
      >
        <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-700">
          <LightbulbIcon className="size-3.5" aria-hidden /> Tip {step + 1} of {steps.length}
        </p>
        <h2 className="font-semibold">{current.title}</h2>
        <p id="tour-body" className="text-muted-foreground leading-snug">
          {current.body}
        </p>
        <div className="mt-1 flex items-center justify-between">
          {last && onGuide ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onNext(steps.length);
                onGuide();
              }}
            >
              Open the guide
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={onSkip}>
              Skip tips
            </Button>
          )}
          <Button size="sm" onClick={() => onNext(steps.length)} autoFocus>
            {last ? "Done" : "Next"}
          </Button>
        </div>
      </div>
    </>
  );
}
