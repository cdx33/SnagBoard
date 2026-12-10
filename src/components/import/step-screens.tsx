"use client";

import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import type { Manifest } from "@shared/package-schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { candidateScreens, type CandidateScreen, type ImportChoices } from "@/lib/import/plan";
import { CATEGORY_NAME_MAX } from "@/lib/import/schemas";
import { useHoverPreview } from "@/components/images/hover-preview";
import { useLightboxSet } from "@/components/images/lightbox";
import { ThumbButton } from "@/components/images/thumb-button";
import { ThumbSizeControl } from "@/components/images/thumb-size-control";
import type { LightboxItem } from "@/components/images/types";
import { useThumbSize } from "@/components/images/use-thumb-size";
import { useWizardImages } from "./wizard-images";

export function StepScreens({
  manifest,
  thumbs,
  choices,
  onChange,
}: {
  manifest: Manifest;
  thumbs: Record<string, string>;
  choices: ImportChoices;
  onChange: (c: ImportChoices) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const candidates = candidateScreens(manifest, choices);
  const excluded = new Set(choices.excluded);
  const byCategory = new Map<string, CandidateScreen[]>();
  for (const c of candidates) byCategory.set(c.screen.categoryKey, [...(byCategory.get(c.screen.categoryKey) ?? []), c]);
  const order = choices.categoryOrder.filter((k) => byCategory.has(k));
  const images = useWizardImages();
  const lightbox = useLightboxSet();
  const preview = useHoverPreview();
  const thumbSize = useThumbSize("wizard");
  // The Lightbox shows every screen in the current order (SPEC §10).
  const inOrder = order.flatMap((k) => byCategory.get(k)!.map((c) => c.screen.key));
  const enlarge = (key: string) => {
    const items = inOrder.map((k) => images.item(k)).filter((i): i is LightboxItem => i !== null);
    lightbox.show(items, Math.max(0, items.findIndex((i) => i.id === key)));
  };

  const setExcluded = (keys: string[], include: boolean) => {
    const next = new Set(excluded);
    keys.forEach((k) => (include ? next.delete(k) : next.add(k)));
    onChange({ ...choices, excluded: [...next] });
  };

  const move = (key: string, delta: -1 | 1) => {
    const visible = [...order];
    const i = visible.indexOf(key);
    const j = i + delta;
    if (j < 0 || j >= visible.length) return;
    [visible[i], visible[j]] = [visible[j]!, visible[i]!];
    // Keep categories that have no candidates at the end; they are dropped on import anyway.
    const rest = choices.categoryOrder.filter((k) => !byCategory.has(k));
    onChange({ ...choices, categoryOrder: [...visible, ...rest] });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="text-muted-foreground text-sm">Click a thumbnail to see the screen large.</p>
        <ThumbSizeControl size={thumbSize.size} onChange={thumbSize.setSize} className="ml-auto" />
      </div>
      {preview.element}
      {lightbox.element}
      {order.map((key, index) => {
        const items = byCategory.get(key)!;
        const included = items.filter((c) => !excluded.has(c.screen.key)).length;
        const open = !collapsed.has(key);
        const name = choices.categoryNames[key] ?? "";
        return (
          <section key={key} className="rounded-xl border bg-white" aria-label={`Category ${name}`}>
            <header className="flex items-center gap-2 border-b px-3 py-2">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={open ? "Collapse" : "Expand"}
                aria-expanded={open}
                onClick={() => {
                  const next = new Set(collapsed);
                  if (open) next.add(key);
                  else next.delete(key);
                  setCollapsed(next);
                }}
              >
                {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
              </Button>
              <Checkbox
                aria-label={`Include all screens in ${name}`}
                checked={included === items.length ? true : included === 0 ? false : "indeterminate"}
                onCheckedChange={(v) => setExcluded(items.map((c) => c.screen.key), v === true)}
              />
              <Input
                aria-label="Category name"
                value={name}
                maxLength={CATEGORY_NAME_MAX}
                aria-invalid={name.trim() === "" ? true : undefined}
                onChange={(e) => onChange({ ...choices, categoryNames: { ...choices.categoryNames, [key]: e.target.value } })}
                className="h-8 max-w-sm"
              />
              <span className="text-muted-foreground ml-auto text-sm whitespace-nowrap">
                {included} of {items.length}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => move(key, -1)}>
                <ArrowUpIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Move ${name} down`}
                disabled={index === order.length - 1}
                onClick={() => move(key, 1)}
              >
                <ArrowDownIcon />
              </Button>
            </header>
            {open ? (
              <ul className="divide-y">
                {items.map(({ screen, variantKind }) => {
                  const id = `include-${screen.key}`;
                  return (
                    <li key={screen.key} className="flex items-center gap-3 px-3 py-2">
                      <Checkbox
                        id={id}
                        checked={!excluded.has(screen.key)}
                        onCheckedChange={(v) => setExcluded([screen.key], v === true)}
                      />
                      {thumbs[screen.key] ? (
                        <ThumbButton
                          src={thumbs[screen.key]!}
                          name={screen.displayName}
                          thumbW={screen.thumb.width}
                          thumbH={screen.thumb.height}
                          height={thumbSize.px}
                          onClick={() => enlarge(screen.key)}
                          {...preview.bind(images.preview(screen.key))}
                        />
                      ) : null}
                      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <span
                          className="min-w-0 flex-1 truncate text-sm"
                          title={screen.stateLabel ? `${screen.displayName} · ${screen.stateLabel}` : screen.displayName}
                        >
                          {screen.displayName}
                          {screen.stateLabel ? <span className="text-muted-foreground"> · {screen.stateLabel}</span> : null}
                        </span>
                        {variantKind ? <Badge variant="outline">{variantKind === "phone" ? "Phone" : "Full"}</Badge> : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
