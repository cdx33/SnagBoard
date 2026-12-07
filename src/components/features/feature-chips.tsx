"use client";

import { cn } from "cn";
import Link from "next/link";
import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import type { Platform } from "@shared/constants";
import { FEATURE_KIND_LABEL, FEATURE_STATUS_LABEL, FEATURE_STATUS_MARK, compareFeatures, statusOn } from "@shared/features";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { openIssuesOf, type FeatureOccurrenceDto, type ProjectFeatureDto, type ProjectFeaturesData } from "@/lib/features/types";
import { FeaturePickerDialog } from "./feature-picker-dialog";
import { StatesChecklist } from "./states-checklist";
import { STATUS_TONE, StatusPills, ZeroOpenHint } from "./status-pills";
import type { ProjectFeaturesApi } from "./use-project-features";

/**
 * Feature chips above the design (SPEC §6.1): one per feature on this screen with its status mark for the shown
 * platform, and "+ Feature". A chip opens a small drawer: status, states, linked issues, Open in Features.
 */
export function FeatureChips({
  slug,
  screenKey,
  platform,
  multi,
  data,
  api,
  readOnly,
  isTeam,
  highlight,
  onHighlight,
  onOpenIssue,
}: {
  slug: string;
  screenKey: string;
  platform: Platform;
  multi: boolean;
  data: ProjectFeaturesData;
  api: ProjectFeaturesApi;
  readOnly: boolean;
  isTeam: boolean;
  /** The feature outlined thicker (from `?feature=` or the open drawer). */
  highlight: string | null;
  onHighlight: (featureId: string | null) => void;
  onOpenIssue: (n: number) => void;
}) {
  const [picking, setPicking] = useState(false);
  const here = data.occurrences.filter((o) => o.screenKey === screenKey);
  const ids = new Set(here.map((o) => o.featureId));
  const features = data.features.filter((f) => ids.has(f.id)).sort(compareFeatures);
  const options = data.options.filter((o) => !ids.has(o.id));

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-1 overflow-x-auto" data-testid="feature-chips">
      {features.map((f) => (
        <FeatureChip
          key={f.id}
          slug={slug}
          feature={f}
          occurrences={here.filter((o) => o.featureId === f.id)}
          data={data}
          api={api}
          platform={platform}
          multi={multi}
          readOnly={readOnly}
          highlighted={highlight === f.id}
          onHighlight={onHighlight}
          onOpenIssue={onOpenIssue}
        />
      ))}
      {readOnly ? null : (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex shrink-0 items-center gap-0.5 rounded-full border border-dashed border-neutral-300 px-2 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-50"
        >
          <PlusIcon className="size-3" /> Feature
        </button>
      )}
      <FeaturePickerDialog
        open={picking}
        onOpenChange={setPicking}
        title="Add a feature to this screen"
        description="It shows as a chip here and on the Features page."
        options={options}
        canCreate={isTeam}
        onPick={async (featureId) => {
          if (await api.attach(featureId, screenKey)) setPicking(false);
        }}
      />
    </div>
  );
}

function FeatureChip({
  slug,
  feature: f,
  occurrences,
  data,
  api,
  platform,
  multi,
  readOnly,
  highlighted,
  onHighlight,
  onOpenIssue,
}: {
  slug: string;
  feature: ProjectFeatureDto;
  occurrences: readonly FeatureOccurrenceDto[];
  data: ProjectFeaturesData;
  api: ProjectFeaturesApi;
  platform: Platform;
  multi: boolean;
  readOnly: boolean;
  highlighted: boolean;
  onHighlight: (featureId: string | null) => void;
  onOpenIssue: (n: number) => void;
}) {
  const status = statusOn(f.platformState, platform);
  const linked = data.issues.filter((i) => i.featureId === f.id);
  const openHere = openIssuesOf(data.issues, f.id, platform).length;
  const manual = occurrences.find((o) => o.source === "manual" && o.box === null);
  const onlyManual = occurrences.every((o) => o.source === "manual");
  return (
    <Popover onOpenChange={(open) => onHighlight(open ? f.id : null)}>
      <PopoverTrigger
        className={cn(
          "flex max-w-44 shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
          STATUS_TONE[status].chip,
          highlighted && "ring-2 ring-teal-500",
        )}
        data-testid="feature-chip"
        data-feature={f.key}
        data-status={status}
        title={`${f.name}: ${FEATURE_STATUS_LABEL[status]}`}
      >
        <span aria-hidden>{FEATURE_STATUS_MARK[status]}</span>
        <span className="truncate">{f.name}</span>
        <span className="sr-only">, {FEATURE_STATUS_LABEL[status]}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80" aria-label={`${f.name} feature`} data-testid="feature-drawer">
        <div>
          <p className="text-sm font-semibold">{f.name}</p>
          <p className="text-xs text-neutral-500">
            {FEATURE_KIND_LABEL[f.kind]}
            {f.vendor ? ` · ${f.vendor}` : ""}
          </p>
        </div>
        <StatusPills
          name={f.name}
          platform={platform}
          status={status}
          openIssues={openHere}
          readOnly={readOnly}
          showPlatform={multi}
          onChange={(s) => void api.setStatus(f.id, platform, s)}
        />
        {status === "has_issues" && openHere === 0 ? <ZeroOpenHint readOnly={readOnly} onWorks={() => void api.setStatus(f.id, platform, "works")} /> : null}
        <StatesChecklist
          featureName={f.name}
          states={f.statesToCheck}
          platformState={f.platformState}
          platform={platform}
          showPlatform={multi}
          readOnly={readOnly}
          onToggle={(state, checked) => void api.setState(f.id, platform, state, checked)}
        />
        {linked.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-neutral-600">Linked issues</p>
            <ul className="flex max-h-32 flex-col gap-0.5 overflow-y-auto">
              {linked.map((i) => (
                <li key={i.number}>
                  <button
                    type="button"
                    className="w-full truncate rounded px-1 py-0.5 text-left text-xs hover:bg-neutral-100"
                    onClick={() => onOpenIssue(i.number)}
                  >
                    #{i.number} · {i.severity} · {i.elementName}
                    {i.status === "open" ? "" : ` (${i.status === "resolved" ? "resolved" : "closed"})`}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs">
          <Link href={`/p/${slug}/features#feature-${f.key}`} className="font-medium text-indigo-700 hover:underline">
            Open in Features
          </Link>
          {manual && onlyManual && !readOnly ? (
            <button type="button" className="flex items-center gap-0.5 text-neutral-500 hover:text-neutral-800" onClick={() => void api.detach(manual.id)}>
              <XIcon className="size-3" /> Remove from this screen
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
