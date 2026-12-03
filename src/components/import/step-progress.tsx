"use client";

import { CheckCircle2Icon, Loader2Icon, PauseCircleIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { RunState } from "./use-import-run";

export function StepProgress({ state, onCancel, onRetry }: { state: RunState; onCancel: () => void; onRetry: () => void }) {
  if (state.status === "idle") return null;

  if (state.status === "done") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border bg-white p-6">
        <CheckCircle2Icon className="size-5 text-green-600" aria-hidden /> Import complete. Opening the project…
      </div>
    );
  }

  const { done, total } = state;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-white p-6">
      {state.status === "running" ? (
        <p role="status" className="flex items-center gap-2 font-medium">
          <Loader2Icon className="size-4 animate-spin" aria-hidden />
          {state.phase === "starting"
            ? "Creating the project…"
            : state.phase === "finishing"
              ? "Finishing…"
              : `Uploading ${done} / ${total} screens`}
        </p>
      ) : state.status === "paused" ? (
        <p role="status" className="flex items-center gap-2 font-medium">
          <PauseCircleIcon className="size-4" aria-hidden /> Import paused — {done} of {total} screens saved.
        </p>
      ) : (
        <div role="alert" className="flex flex-col gap-1">
          <p className="flex items-center gap-2 font-medium text-red-900">
            <TriangleAlertIcon className="size-4" aria-hidden /> The import stopped
          </p>
          <p className="text-sm text-red-900">{state.message}</p>
        </div>
      )}

      <Progress value={percent} aria-label="Import progress" />

      {state.status === "running" ? (
        <>
          <p className="text-muted-foreground text-sm">Keep this tab open. If it closes, you can resume from the projects page.</p>
          <div>
            <Button variant="outline" onClick={onCancel} disabled={state.phase !== "uploading"}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            What is uploaded is kept. Resume now, or later from the projects page (“Import incomplete — Resume”).
          </p>
          <div className="flex gap-2">
            <Button onClick={onRetry}>{state.status === "paused" ? "Resume now" : "Try again"}</Button>
            <Button variant="outline" asChild>
              <Link href="/">Back to projects</Link>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
