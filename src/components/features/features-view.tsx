"use client";

import { DownloadIcon, LayoutDashboardIcon, ListChecksIcon, PlusIcon, RefreshCwIcon, ScanSearchIcon, SearchIcon, UploadCloudIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import type { UnmappedName } from "@shared/feature-match";
import { FEATURE_KINDS, FEATURE_KIND_PLURAL, compareFeatures, statusOn, type FeatureKind } from "@shared/features";
import { EmptyState } from "@/components/app/empty-state";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postJson, getJson } from "@/lib/api-client";
import { fetchCatalogue, type CatalogueData } from "@/lib/features/catalogue-client";
import { useHoverPreview } from "@/components/images/hover-preview";
import { designImage } from "@/components/images/items";
import { ThumbSizeControl } from "@/components/images/thumb-size-control";
import { useThumbSize } from "@/components/images/use-thumb-size";
import { openIssuesOf, type FeatureScreenInfo, type ProjectFeatureDto, type ProjectFeaturesData } from "@/lib/features/types";
import { plural } from "@/lib/format";
import { FeaturePickerDialog } from "./feature-picker-dialog";
import { FeatureRow } from "./feature-row";
import { RefreshDesignDialog } from "./refresh-design-dialog";
import { UnmappedList } from "./unmapped-list";
import { useProjectFeatures } from "./use-project-features";

export type Show = "all" | "not_checked" | "has_issues";

/** Features page (SPEC §8.1): grouped checklist, filters, add feature; team: re-detect, unmapped, refresh design data. */
export function FeaturesView({
  slug,
  projectId,
  projectName,
  round,
  platforms,
  figmaFileKey,
  screens,
  initial,
  isTeam,
  readOnly,
  userName,
  initialShow = "all",
}: {
  slug: string;
  projectId: string;
  projectName: string;
  round: number;
  platforms: Platform[];
  figmaFileKey: string;
  screens: FeatureScreenInfo[];
  initial: ProjectFeaturesData;
  isTeam: boolean;
  readOnly: boolean;
  userName: string | null;
  /** `?show=` from a dashboard link. */
  initialShow?: Show;
}) {
  const api = useProjectFeatures(slug, initial, userName);
  const thumbs = useThumbSize("features");
  const preview = useHoverPreview();
  const data = api.data ?? initial;
  const [show, setShow] = useState<Show>(initialShow);
  const [kind, setKind] = useState<FeatureKind | "all">("all");
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [unmapped, setUnmapped] = useState<{ items: UnmappedName[]; catalogue: CatalogueData } | null>(null);
  const [loadingUnmapped, setLoadingUnmapped] = useState(false);

  const screenMap = useMemo(() => new Map(screens.map((s) => [s.key, s])), [screens]);
  const shownPlatforms = useMemo(() => (platform === "all" ? platforms : [platform]), [platform, platforms]);
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.features
      .filter((f) => kind === "all" || f.kind === kind)
      .filter((f) => !needle || f.name.toLowerCase().includes(needle) || f.vendor?.toLowerCase().includes(needle))
      .filter((f) => {
        if (show === "not_checked") return shownPlatforms.some((p) => statusOn(f.platformState, p) === "not_checked");
        if (show === "has_issues")
          return shownPlatforms.some((p) => statusOn(f.platformState, p) === "has_issues" || openIssuesOf(data.issues, f.id, p).length > 0);
        return true;
      })
      .sort(compareFeatures);
  }, [data, kind, q, show, shownPlatforms]);

  const present = new Set(data.features.map((f) => f.id));
  const addable = data.options.filter((o) => !present.has(o.id));
  const noComponents = data.detection === null || data.detection.screensWithComponents === 0;
  const coverage = platforms.map((p) => ({ p, checked: data.features.filter((f) => statusOn(f.platformState, p) !== "not_checked").length }));

  const loadUnmapped = async () => {
    setLoadingUnmapped(true);
    try {
      const [res, catalogue] = await Promise.all([getJson<{ unmapped: UnmappedName[] }>(`/api/p/${slug}/features/unmapped`), fetchCatalogue()]);
      setUnmapped({ items: res.unmapped, catalogue });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load the components.");
    } finally {
      setLoadingUnmapped(false);
    }
  };

  const redetect = async (quiet = false) => {
    setDetecting(true);
    try {
      const { summary } = await postJson<{ summary: { features: number; screens: number } }>(`/api/p/${slug}/features/detect`);
      if (!quiet) toast.success(`Detected ${plural(summary.features, "feature")} on ${plural(summary.screens, "screen")}`);
      await api.refresh();
      if (unmapped) await loadUnmapped();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't detect features.");
    } finally {
      setDetecting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="min-w-0 truncate text-xl font-semibold" title={projectName}>
          {projectName}
        </h1>
        <span className="text-muted-foreground text-sm">Features · Round {round}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/p/${slug}/dashboard`}>
              <LayoutDashboardIcon /> Dashboard
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/p/${slug}/features.md`} download>
              <DownloadIcon /> features.md
            </a>
          </Button>
          {readOnly ? null : (
            <Button size="sm" onClick={() => setAdding(true)}>
              <PlusIcon /> Add feature
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-neutral-600" data-testid="feature-coverage">
          {coverage.map(({ p, checked }) => `${PLATFORM_LABEL[p]} ${checked} / ${data.features.length} checked`).join(" · ")}
          {data.detection ? ` · detected ${new Date(data.detection.at).toLocaleDateString()}` : ""}
        </p>
        <ThumbSizeControl size={thumbs.size} onChange={thumbs.setSize} className="ml-auto" />
      </div>
      {preview.element}

      {noComponents ? (
        <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Detection is limited for this project: its design data has no component names (it was packaged before features
          existed), so only screen names are matched.{" "}
          {isTeam ? (
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => setRefreshing(true)}>
              Refresh design data
            </button>
          ) : (
            "Ask your team to refresh the design data."
          )}
        </p>
      ) : null}

      {isTeam ? (
        <div className="flex flex-wrap gap-2 rounded-lg border bg-white p-2">
          <Button size="sm" variant="ghost" disabled={detecting} onClick={() => void redetect()}>
            <RefreshCwIcon className={detecting ? "animate-spin" : undefined} /> Re-detect features
          </Button>
          <Button size="sm" variant="ghost" disabled={loadingUnmapped} onClick={() => (unmapped ? setUnmapped(null) : void loadUnmapped())}>
            <ScanSearchIcon /> {unmapped ? "Hide unmapped components" : loadingUnmapped ? "Reading components…" : "Unmapped components"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRefreshing(true)}>
            <UploadCloudIcon /> Refresh design data
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/catalogue">Catalogue</Link>
          </Button>
        </div>
      ) : null}

      {unmapped ? (
        <UnmappedList
          items={unmapped.items}
          catalogue={unmapped.catalogue.features}
          thumb={(k) => {
            const s = screenMap.get(k);
            return s ? { url: s.thumbUrl, frameW: s.frameW, frameH: s.frameH, name: s.displayName, full: designImage(s) } : null;
          }}
          onChanged={() => redetect(true)}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: "All" },
            { value: "not_checked", label: "Not checked" },
            { value: "has_issues", label: "Has issues" },
          ]}
        />
        <select value={kind} onChange={(e) => setKind(e.target.value as FeatureKind | "all")} aria-label="Kind" className="h-8 rounded-md border bg-white px-2 text-sm">
          <option value="all">All kinds</option>
          {FEATURE_KINDS.map((k) => (
            <option key={k} value={k}>
              {FEATURE_KIND_PLURAL[k]}
            </option>
          ))}
        </select>
        {platforms.length > 1 ? (
          <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform | "all")} aria-label="Platform" className="h-8 rounded-md border bg-white px-2 text-sm">
            <option value="all">Both platforms</option>
            {platforms.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_LABEL[p]}
              </option>
            ))}
          </select>
        ) : null}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search features" className="h-8 w-48" />
      </div>

      {data.features.length === 0 ? (
        <EmptyState
          size="lg"
          icon={ListChecksIcon}
          title="No features in this project yet"
          text={readOnly ? "Nothing to check here." : "Add one from the catalogue, or ask your team to re-detect after updating the catalogue."}
          action={
            readOnly ? undefined : (
              <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
                <PlusIcon /> Add a feature
              </Button>
            )
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          text="No features match these filters."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShow("all");
                setKind("all");
                setPlatform("all");
                setQ("");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        FEATURE_KINDS.map((k) => {
          const list: ProjectFeatureDto[] = visible.filter((f) => f.kind === k);
          if (list.length === 0) return null;
          return (
            <section key={k} aria-label={FEATURE_KIND_PLURAL[k]} className="flex flex-col gap-2">
              <h2 className="font-medium">
                {FEATURE_KIND_PLURAL[k]} <span className="text-sm font-normal text-neutral-500">· {list.length}</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {list.map((f) => (
                  <FeatureRow key={f.id} slug={slug} feature={f} data={data} platforms={shownPlatforms} screens={screenMap} api={api} readOnly={readOnly} isTeam={isTeam} thumbPx={thumbs.px} hover={preview.bind} />
                ))}
              </ul>
            </section>
          );
        })
      )}

      <FeaturePickerDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a feature"
        description="Pick a feature from the team catalogue to check in this project."
        options={addable}
        canCreate={isTeam}
        onPick={(id) => api.addFeature(id)}
      />
      {isTeam ? (
        <RefreshDesignDialog
          open={refreshing}
          onOpenChange={setRefreshing}
          slug={slug}
          projectId={projectId}
          figmaFileKey={figmaFileKey}
          screenKeys={screens.map((s) => s.key)}
          onDone={() => void api.refresh()}
        />
      ) : null}
    </div>
  );
}
