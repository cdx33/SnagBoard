"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getJson, postJson } from "@/lib/api-client";
import type { CreateProjectBody, CreateProjectResult, ImportState } from "@/lib/import/schemas";
import type { LoadedPackage } from "./types";
import { runImport } from "./upload-runner";

export type ImportJob = { kind: "new"; body: CreateProjectBody } | { kind: "resume"; projectId: string };

export type RunState =
  | { status: "idle" }
  | { status: "running"; phase: "starting" | "uploading" | "finishing"; done: number; total: number }
  | { status: "paused"; done: number; total: number; projectId: string }
  | { status: "failed"; message: string; done: number; total: number; projectId: string | null }
  | { status: "done"; slug: string };

/** Drives one import (create or resume → upload → finish). Started from a click, never from an effect. */
export function useImportRun(pkg: LoadedPackage | null) {
  const [state, setState] = useState<RunState>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);
  const progress = useRef({ done: 0, total: 0 });

  useEffect(() => () => controller.current?.abort(), []);

  const running = state.status === "running";
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const start = useCallback(
    async (job: ImportJob) => {
      if (!pkg || controller.current) return;
      const ctrl = new AbortController();
      controller.current = ctrl;
      let projectId: string | null = job.kind === "resume" ? job.projectId : null;
      setState({ status: "running", phase: "starting", ...progress.current });
      try {
        let plan;
        let registeredKeys: string[];
        if (job.kind === "new") {
          const res = await postJson<CreateProjectResult>("/api/projects", job.body, { signal: ctrl.signal });
          if (res.resumed) toast.info("Continuing the unfinished import of this package with its earlier choices.");
          projectId = res.projectId;
          plan = res.plan;
          registeredKeys = res.registeredKeys;
        } else {
          const res = await getJson<ImportState>(`/api/projects/${job.projectId}/import`, { signal: ctrl.signal });
          if (res.project.status !== "importing") {
            setState({ status: "done", slug: res.project.slug });
            return;
          }
          if (!res.plan) throw new Error("This import can't be resumed. Delete it on the projects page and import again.");
          plan = res.plan;
          registeredKeys = res.registeredKeys;
        }
        if (!projectId) throw new Error("The project could not be created. Try again.");
        const { slug } = await runImport({
          projectId,
          manifest: pkg.manifest,
          plan,
          registeredKeys,
          read: (path) => pkg.reader.read(path),
          signal: ctrl.signal,
          onProgress: (p) => {
            progress.current = { done: p.done, total: p.total };
            setState({ status: "running", ...p });
          },
        });
        setState({ status: "done", slug });
      } catch (err) {
        ctrl.abort(); // stop sibling uploads
        if (ctrl.signal.reason instanceof PauseSignal && projectId) {
          setState({ status: "paused", ...progress.current, projectId });
        } else {
          setState({
            status: "failed",
            message: err instanceof Error ? err.message : "The import stopped. Try again.",
            ...progress.current,
            projectId,
          });
        }
      } finally {
        controller.current = null;
      }
    },
    [pkg],
  );

  const cancel = useCallback(() => controller.current?.abort(new PauseSignal()), []);

  return { state, start, cancel };
}

class PauseSignal extends Error {
  constructor() {
    super("Import paused.");
    this.name = "AbortError";
  }
}
