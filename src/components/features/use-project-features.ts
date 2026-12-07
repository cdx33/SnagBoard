"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { POLL_INTERVAL_MS, type Platform } from "@shared/constants";
import type { FeatureStatus } from "@shared/features";
import { ApiRequestError, getJson, postJson, requestJson } from "@/lib/api-client";
import type { FeatureOccurrenceDto, ProjectFeatureDto, ProjectFeaturesData } from "@/lib/features/types";

export const featuresKey = (slug: string) => `/api/p/${slug}/features`;

const fetchFeatures = (url: string) => getJson<ProjectFeaturesData>(url);

type Patch = (f: ProjectFeatureDto) => ProjectFeatureDto;

/**
 * The project's features checklist (SPEC §8.1): SWR with 10 s polling and optimistic status / state ticks
 * (both idempotent on the server, so a failed write just revalidates).
 */
export function useProjectFeatures(slug: string, fallback?: ProjectFeaturesData, by?: string | null) {
  const key = featuresKey(slug);
  const { data, mutate, error, isLoading } = useSWR(key, fetchFeatures, {
    fallbackData: fallback,
    refreshInterval: POLL_INTERVAL_MS,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    revalidateOnMount: fallback === undefined,
  });

  // `fallbackData` isn't written to the SWR cache, so optimistic updates start from what is rendered.
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  }, [data]);

  const patchFeature = useCallback(
    (featureId: string, fn: Patch) =>
      void mutate(
        (cur = latest.current) => (cur ? { ...cur, features: cur.features.map((f) => (f.id === featureId ? fn(f) : f)) } : cur),
        { revalidate: false },
      ),
    [mutate],
  );

  const fail = useCallback(
    (err: unknown) => {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't save. Try again.");
      void mutate();
    },
    [mutate],
  );

  const setStatus = useCallback(
    async (featureId: string, platform: Platform, status: FeatureStatus) => {
      const at = new Date().toISOString();
      patchFeature(featureId, (f) => ({
        ...f,
        platformState: { ...f.platformState, [platform]: { ...f.platformState[platform], status, by: by ?? "You", at } },
      }));
      try {
        await requestJson("PATCH", `${key}/${featureId}`, { platform, status });
      } catch (err) {
        fail(err);
      }
    },
    [key, patchFeature, fail, by],
  );

  const setState = useCallback(
    async (featureId: string, platform: Platform, state: string, checked: boolean) => {
      const at = new Date().toISOString();
      patchFeature(featureId, (f) => {
        const cur = f.platformState[platform] ?? {};
        const states = { ...cur.states };
        if (checked) states[state] = { by: by ?? "You", at };
        else delete states[state];
        return { ...f, platformState: { ...f.platformState, [platform]: { ...cur, states } } };
      });
      try {
        await requestJson("PATCH", `${key}/${featureId}`, { platform, state, checked });
      } catch (err) {
        fail(err);
      }
    },
    [key, patchFeature, fail, by],
  );

  /** Notes / assignee (versioned). Returns false on a conflict (the row is refreshed). */
  const saveDetails = useCallback(
    async (feature: ProjectFeatureDto, change: { notes?: string | null; assignee?: string | null }): Promise<boolean> => {
      try {
        const saved = await requestJson<{ notes: string | null; assignee: string | null; version: number }>("PATCH", `${key}/${feature.id}`, {
          version: feature.version,
          ...change,
        });
        patchFeature(feature.id, (f) => ({ ...f, ...saved }));
        return true;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 409) {
          toast.warning("Someone else changed this feature — updated to the latest");
          void mutate();
          return false;
        }
        fail(err);
        return false;
      }
    },
    [key, patchFeature, mutate, fail],
  );

  const addFeature = useCallback(
    async (featureId: string) => {
      try {
        await mutate(await postJson<ProjectFeaturesData>(key, { featureId }), { revalidate: false });
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    [key, mutate, fail],
  );

  const attach = useCallback(
    async (featureId: string, screenKey: string) => {
      try {
        const { occurrence } = await postJson<{ occurrence: FeatureOccurrenceDto }>(`${key}/occurrences`, { featureId, screenKey });
        await mutate();
        return occurrence;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [key, mutate, fail],
  );

  const detach = useCallback(
    async (occurrenceId: string) => {
      void mutate((cur = latest.current) => (cur ? { ...cur, occurrences: cur.occurrences.filter((o) => o.id !== occurrenceId) } : cur), {
        revalidate: false,
      });
      try {
        await requestJson("DELETE", `${key}/occurrences/${occurrenceId}`);
      } catch (err) {
        fail(err);
      }
    },
    [key, mutate, fail],
  );

  return useMemo(
    () => ({ data, error, isLoading, refresh: () => mutate(), setStatus, setState, saveDetails, addFeature, attach, detach }),
    [data, error, isLoading, mutate, setStatus, setState, saveDetails, addFeature, attach, detach],
  );
}

export type ProjectFeaturesApi = ReturnType<typeof useProjectFeatures>;
