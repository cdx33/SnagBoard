"use client";

import { cn } from "cn";
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, WrenchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { FixInCursorDialog } from "@/components/cursor/fix-in-cursor-dialog";
import { ProgressChips } from "@/components/issues/progress-chips";
import { useState } from "react";
import { toast } from "sonner";
import type { MatchableSource } from "@shared/design-context";
import { requestJson } from "@/lib/api-client";
import { suggestStates } from "@/lib/features/suggest-states";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { statesChecked, statusOn } from "@shared/features";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { firstLine } from "@/lib/issues/rules";
import { issueLink } from "@/lib/issues/types";
import {
  featureScreens,
  featureStepHref,
  openIssuesOf,
  type FeatureScreenInfo,
  type ProjectFeatureDto,
  type ProjectFeaturesData,
} from "@/lib/features/types";
import { Lightbox, useLightbox } from "@/components/images/lightbox";
import { screenItem } from "@/components/images/items";
import { ThumbButton } from "@/components/images/thumb-button";
import type { useHoverPreview } from "@/components/images/hover-preview";
import { StatesChecklist } from "./states-checklist";
import { StatusPills, ZeroOpenHint } from "./status-pills";
import type { ProjectFeaturesApi } from "./use-project-features";

const THUMBS = 4;
const VIA: Record<MatchableSource, string> = { label: "label", note: "note", category_note: "category note", annotation: "annotation", component: "component description" };

/** One feature on the Features page (SPEC §8.1): where, status per platform, states, open issues; expand for the rest. */
export function FeatureRow({
  slug,
  feature,
  data,
  platforms,
  screens,
  api,
  readOnly,
  isTeam,
  thumbPx,
  hover,
}: {
  slug: string;
  feature: ProjectFeatureDto;
  data: ProjectFeaturesData;
  platforms: readonly Platform[];
  screens: ReadonlyMap<string, FeatureScreenInfo>;
  api: ProjectFeaturesApi;
  readOnly: boolean;
  isTeam: boolean;
  /** Thumbnail height (S/M/L). */
  thumbPx: number;
  hover: ReturnType<typeof useHoverPreview>["bind"];
}) {
  const [open, setOpen] = useState(false);
  const [cursorOpen, setCursorOpen] = useState(false);
  const lightbox = useLightbox();
  const multi = platforms.length > 1;
  const keys = featureScreens(data.occurrences, feature.id);
  const openAll = openIssuesOf(data.issues, feature.id, null);
  const linked = data.issues.filter((i) => i.featureId === feature.id);
  const manual = data.occurrences.filter((o) => o.featureId === feature.id && o.source === "manual");
  const viaNote = data.occurrences.filter((o) => o.featureId === feature.id && o.via);
  const suggested = suggestStates(
    feature.statesToCheck,
    keys.flatMap((k) => screens.get(k) ?? []),
  );

  return (
    <li id={`feature-${feature.key}`} className="scroll-mt-20 rounded-lg border bg-white" data-testid="feature-row" data-feature={feature.key}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 p-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} details of ${feature.name}`}
          className="mt-0.5 rounded text-neutral-500 hover:text-neutral-900"
        >
          {open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
        </button>
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <span className="font-medium">
            {feature.name}
            {feature.vendor ? <span className="ml-1.5 text-sm font-normal text-neutral-500">{feature.vendor}</span> : null}
            {!feature.active ? <span className="ml-1.5 text-xs font-normal text-neutral-500">(inactive in the catalogue)</span> : null}
          </span>
          <div className="flex items-center gap-1.5 text-xs text-neutral-500">
            {keys.length === 0 ? (
              "Not detected on a screen"
            ) : (
              <>
                <span>{keys.length === 1 ? "1 screen" : `${keys.length} screens`}</span>
                {keys.slice(0, THUMBS).map((k, n) => {
                  const sc = screens.get(k);
                  return sc ? (
                    <ThumbButton
                      key={k}
                      src={sc.thumbUrl}
                      name={sc.displayName}
                      thumbW={sc.thumbW}
                      thumbH={sc.thumbH}
                      height={thumbPx}
                      onClick={() => lightbox.open(n)}
                      {...hover({ src: sc.imageUrl, width: sc.imageW, height: sc.imageH, alt: sc.displayName })}
                    />
                  ) : null;
                })}
              </>
            )}
          </div>
          {feature.notes ? <p className="truncate text-xs text-neutral-600">{firstLine(feature.notes)}</p> : null}
        </div>
        <div className="flex flex-col gap-1">
          {platforms.map((p) => {
            const status = statusOn(feature.platformState, p);
            const openHere = openIssuesOf(data.issues, feature.id, p).length;
            return (
              <div key={p} className="flex flex-wrap items-center gap-2">
                <StatusPills
                  name={feature.name}
                  platform={p}
                  status={status}
                  openIssues={openHere}
                  readOnly={readOnly}
                  showPlatform={multi}
                  onChange={(s) => void api.setStatus(feature.id, p, s)}
                />
                {feature.statesToCheck.length ? (
                  <span className="text-xs text-neutral-500" title="States checked">
                    {statesChecked(feature.statesToCheck, feature.platformState, p)} / {feature.statesToCheck.length}
                  </span>
                ) : null}
                {status === "has_issues" && openHere === 0 ? <ZeroOpenHint readOnly={readOnly} onWorks={() => void api.setStatus(feature.id, p, "works")} /> : null}
              </div>
            );
          })}
        </div>
        <div className="flex w-32 flex-col items-end gap-1 text-sm">
          {openAll.length ? (
            <>
              <Link href={`/p/${slug}/dashboard?feature=${feature.key}#issues`} className="font-medium text-amber-800 underline-offset-2 hover:underline">
                {openAll.length} open {openAll.length === 1 ? "issue" : "issues"}
              </Link>
              <Button variant="ghost" size="xs" onClick={() => setCursorOpen(true)} data-testid="feature-fix-in-cursor">
                <WrenchIcon /> Fix in Cursor
              </Button>
            </>
          ) : (
            <span className="text-neutral-400">No open issues</span>
          )}
          {feature.assignee ? <span className="text-xs text-neutral-600">{feature.assignee}</span> : null}
        </div>
      </div>
      {open ? (
        <div className="grid gap-4 border-t bg-neutral-50/60 p-3 pl-10 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            {feature.statesToCheck.length === 0 ? (
              <p className="text-xs text-neutral-500">No states to check. Add them in the catalogue.</p>
            ) : (
              platforms.map((p) => (
                <StatesChecklist
                  key={p}
                  featureName={feature.name}
                  states={feature.statesToCheck}
                  platformState={feature.platformState}
                  platform={p}
                  showPlatform={multi}
                  readOnly={readOnly}
                  onToggle={(state, checked) => void api.setState(feature.id, p, state, checked)}
                />
              ))
            )}
            {suggested.length ? (
              <FromTheDesign feature={feature} states={suggested} canAdd={isTeam && !readOnly} onAdded={() => void api.refresh()} />
            ) : null}
            {viaNote.length ? (
              <div className="flex flex-col gap-1" data-testid="matched-via-note">
                <h4 className="text-xs font-medium text-neutral-600">Found in design notes</h4>
                <ul className="flex flex-col gap-0.5 text-xs text-neutral-700">
                  {viaNote.map((o) => (
                    <li key={o.id}>
                      <Link href={featureStepHref(slug, o.screenKey, feature.key)} className="font-medium hover:underline">
                        {screens.get(o.screenKey)?.displayName ?? o.screenKey}
                      </Link>{" "}
                      <span className="text-neutral-500">
                        matched via {VIA[o.via!]}: ‘{o.matchedName}’
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <h4 className="text-xs font-medium text-neutral-600">Linked issues</h4>
              {linked.length === 0 ? (
                <p className="text-xs text-neutral-500">None yet. Issues drawn inside this feature on a screen are linked automatically.</p>
              ) : (
                <ul className="flex flex-col gap-0.5 text-sm">
                  {linked.map((i) => (
                    <li key={i.number}>
                      <Link href={issueLink(slug, i.screenKey, i.number, i.openOn[0])} className="hover:underline">
                        #{i.number} · {i.severity} · {i.elementName}
                      </Link>{" "}
                      <span className="text-xs text-neutral-500">
                        {i.status === "open" ? `open on ${i.openOn.map((p) => PLATFORM_LABEL[p]).join(", ")}` : i.status.replace("_", " ")}
                      </span>
                      <ProgressChips chips={i.chips} className="ml-1 inline-flex" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {manual.length ? (
              <div className="flex flex-col gap-1">
                <h4 className="text-xs font-medium text-neutral-600">Added by hand</h4>
                <ul className="flex flex-wrap gap-1">
                  {manual.map((o) => (
                    <li key={o.id} className="flex items-center gap-1 rounded-full border bg-white py-0.5 pr-1 pl-2 text-xs">
                      {screens.get(o.screenKey)?.displayName ?? o.screenKey}
                      {readOnly ? null : (
                        <button type="button" onClick={() => void api.detach(o.id)} aria-label={`Remove ${feature.name} from ${screens.get(o.screenKey)?.displayName ?? o.screenKey}`} className="rounded-full p-0.5 hover:bg-neutral-100">
                          <XIcon className="size-3" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <FeatureDetails key={feature.version} feature={feature} api={api} readOnly={readOnly} />
        </div>
      ) : null}
      {lightbox.props.open ? (
        <Lightbox
          {...lightbox.props}
          items={keys.flatMap((k) => {
            const sc = screens.get(k);
            return sc ? [screenItem(sc, { href: featureStepHref(slug, k, feature.key), hrefLabel: "Open step" })] : [];
          })}
        />
      ) : null}
      {cursorOpen ? (
        <FixInCursorDialog
          slug={slug}
          scope={{ kind: "selection", numbers: openAll.map((i) => i.number) }}
          title={`Open issues of ${feature.name}`}
          open
          onOpenChange={setCursorOpen}
          readOnly={readOnly}
        />
      ) : null}
    </li>
  );
}

/** "From the design" state chips (SPEC §8.1): the team adds one to the catalogue's States to check. */
function FromTheDesign({ feature, states, canAdd, onAdded }: { feature: ProjectFeatureDto; states: string[]; canAdd: boolean; onAdded: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (state: string) => {
    setBusy(state);
    try {
      await requestJson("PATCH", `/api/catalogue/${feature.id}`, { addState: state });
      toast.success(`Added “${state}” to States to check`);
      onAdded();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't add the state. Try again.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-col gap-1" data-testid="from-the-design">
      <h4 className="text-xs font-medium text-neutral-600">From the design</h4>
      <ul className="flex flex-wrap gap-1">
        {states.map((s) => (
          <li key={s}>
            {canAdd ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void add(s)}
                aria-label={`Add ${s} to the states to check of ${feature.name}`}
                className="flex items-center gap-0.5 rounded-full border border-dashed bg-white px-2 py-0.5 text-xs hover:border-indigo-400 hover:text-indigo-700 disabled:opacity-60"
              >
                <PlusIcon className="size-3" />
                {s}
              </button>
            ) : (
              <span className="rounded-full border border-dashed bg-white px-2 py-0.5 text-xs text-neutral-600">{s}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">{canAdd ? "State labels found near its screens. Add one to check it on every project." : "State labels found near its screens."}</p>
    </div>
  );
}

function FeatureDetails({ feature, api, readOnly }: { feature: ProjectFeatureDto; api: ProjectFeaturesApi; readOnly: boolean }) {
  const [notes, setNotes] = useState(feature.notes ?? "");
  const [assignee, setAssignee] = useState(feature.assignee ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = notes !== (feature.notes ?? "") || assignee !== (feature.assignee ?? "");
  const save = async () => {
    setSaving(true);
    await api.saveDetails(feature, { notes, assignee });
    setSaving(false);
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
        Assignee
        <Input value={assignee} onChange={(e) => setAssignee(e.target.value)} disabled={readOnly} maxLength={80} placeholder="Who checks this feature" className="bg-white" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
        Notes
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} disabled={readOnly} maxLength={2000} rows={3} placeholder="How to test it, test accounts, what to watch for" className="bg-white" />
      </label>
      {readOnly ? null : (
        <Button type="submit" size="sm" disabled={!dirty || saving} className={cn("self-start")}>
          {saving ? "Saving…" : "Save"}
        </Button>
      )}
    </form>
  );
}
