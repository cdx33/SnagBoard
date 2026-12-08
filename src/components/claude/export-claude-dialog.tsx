"use client";

import { CopyIcon, DownloadIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useDisplayName } from "@/hooks/use-display-name";
import { getJson } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import type { ClaudeEstimate } from "@/lib/claude/estimate";
import { CLAUDE_MODES, CLAUDE_MODE_LABEL, CLAUDE_PRESETS, CLAUDE_PRESET_HINT, CLAUDE_PRESET_LABEL, presetSettings, type ClaudeOptions, type ClaudePreset } from "@/lib/claude/options";
import { claudeExportSearch, claudeLiveSearch, scopeFilters, type ClaudeScope } from "@/lib/claude/scope";
import { hasActiveFilters, type DashboardFilters } from "@/lib/dashboard/filters";
import { cn } from "@/lib/utils";

const selectClass = "border-input h-8 rounded-md border bg-transparent px-2 text-sm";

type ScopeKind = ClaudeScope["kind"];

interface EstimateResponse extends ClaudeEstimate {
  text: string;
  note: string | null;
}

/**
 * Export for Claude (SPEC §9.2): presets, scope, status, mode, cards / full screens, a live estimate, then Download
 * ZIP or Copy live link. Link holders.
 */
export function ExportClaudeDialog({
  open,
  onOpenChange,
  slug,
  round,
  platforms,
  filters = null,
  categories = [],
  features = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  round: number;
  platforms: Platform[];
  /** The dashboard's filters ("Current filters" scope); null where there are none. */
  filters?: DashboardFilters | null;
  categories?: { key: string; name: string }[];
  features?: { key: string; name: string }[];
}) {
  const [name] = useDisplayName();
  const withFilters = filters !== null && hasActiveFilters(filters);
  const [preset, setPreset] = useState<ClaudePreset | null>("round");
  const [scopeKind, setScopeKind] = useState<ScopeKind>(withFilters ? "filters" : "all");
  const [platform, setPlatform] = useState<Platform>(platforms[0] ?? "ios");
  const [category, setCategory] = useState(categories[0]?.key ?? "");
  const [feature, setFeature] = useState(features[0]?.key ?? "");
  const [scopeRound, setScopeRound] = useState(round);
  const [status, setStatus] = useState<"open" | "all">(presetSettings("round", round).status);
  const [options, setOptions] = useState<ClaudeOptions>(presetSettings("round", round).options);
  const [result, setResult] = useState<{ query: string; estimate: EstimateResponse | null; error: string | null } | null>(null);

  const scope: ClaudeScope = useMemo(() => {
    switch (scopeKind) {
      case "platform":
        return { kind: "platform", platform };
      case "category":
        return { kind: "category", key: category };
      case "feature":
        return { kind: "feature", key: feature };
      case "round":
        return { kind: "round", round: scopeRound };
      case "mine":
        return { kind: "mine", name: name ?? "" };
      default:
        return { kind: scopeKind };
    }
  }, [scopeKind, platform, category, feature, scopeRound, name]);
  const f = useMemo(() => scopeFilters(scope, status, filters), [scope, status, filters]);
  const query = claudeExportSearch(f, options);
  const zipPath = `/api/p/${slug}/claude.zip${query}`;
  const livePath = `/p/${slug}/claude.md${claudeLiveSearch(f)}`;

  const applyPreset = (p: ClaudePreset) => {
    const s = presetSettings(p, round);
    setPreset(p);
    setStatus(s.status);
    setOptions(s.options);
  };
  const edit = (next: Partial<ClaudeOptions>) => {
    setPreset(null);
    setOptions((o) => {
      const merged = { ...o, ...next };
      if (merged.mode === "since" && !merged.since) merged.since = { kind: "round", round };
      if (merged.mode !== "since") merged.since = null;
      if (merged.mode === "compact") merged.screens = false;
      return merged;
    });
  };

  // Debounced estimate whenever the settings change; the last answer stays visible (dimmed) until the new one is in.
  const estimate = result?.estimate ?? null;
  const estimateError = result?.query === query ? result.error : null;
  const loading = result?.query !== query;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(() => {
      getJson<EstimateResponse>(`/api/p/${slug}/claude/estimate${query}`)
        .then((e) => !cancelled && setResult({ query, estimate: e, error: null }))
        .catch((err: unknown) => {
          if (!cancelled) setResult((r) => ({ query, estimate: r?.estimate ?? null, error: err instanceof Error && err.message ? err.message : "Couldn't estimate the size." }));
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, slug, query]);

  const sinceValue = options.since?.kind === "date" ? options.since.at.slice(0, 10) : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Export for Claude</DialogTitle>
          <DialogDescription>
            One ZIP with the numbers, issues, activity and a card image per issue — data only. Attach it to a Claude chat or Project, then paste Claude&apos;s answer back with Paste from Claude.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Preset" className="grid gap-2 sm:grid-cols-3">
          {CLAUDE_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={preset === p}
              onClick={() => applyPreset(p)}
              className={cn("rounded-lg border p-2.5 text-left text-sm hover:bg-neutral-50", preset === p && "border-indigo-500 bg-indigo-50 hover:bg-indigo-50")}
            >
              <span className="block font-medium">{CLAUDE_PRESET_LABEL[p]}</span>
              <span className="text-muted-foreground block text-xs">{CLAUDE_PRESET_HINT[p]}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="claude-scope">Scope</Label>
            <div className="flex gap-2">
              <select id="claude-scope" className={selectClass} value={scopeKind} onChange={(e) => setScopeKind(e.target.value as ScopeKind)}>
                <option value="all">All issues</option>
                {withFilters ? <option value="filters">Current filters</option> : null}
                {platforms.length > 1 ? <option value="platform">One platform</option> : null}
                {categories.length > 0 ? <option value="category">One category</option> : null}
                {features.length > 0 ? <option value="feature">One feature</option> : null}
                <option value="round">Created in a round</option>
                {name ? <option value="mine">Mine ({name})</option> : null}
              </select>
              {scopeKind === "platform" ? (
                <select aria-label="Platform" className={selectClass} value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
                  {platforms.map((p) => (
                    <option key={p} value={p}>
                      {PLATFORM_LABEL[p]}
                    </option>
                  ))}
                </select>
              ) : null}
              {scopeKind === "category" ? (
                <select aria-label="Category" className={cn(selectClass, "min-w-0")} value={category} onChange={(e) => setCategory(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {scopeKind === "feature" ? (
                <select aria-label="Feature" className={cn(selectClass, "min-w-0")} value={feature} onChange={(e) => setFeature(e.target.value)}>
                  {features.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {scopeKind === "round" ? (
                <select aria-label="Round" className={selectClass} value={scopeRound} onChange={(e) => setScopeRound(Number(e.target.value))}>
                  {Array.from({ length: round }, (_, n) => n + 1).map((r) => (
                    <option key={r} value={r}>
                      Round {r}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="claude-status">Status</Label>
            <select
              id="claude-status"
              className={selectClass}
              value={scopeKind === "filters" ? "filters" : status}
              disabled={scopeKind === "filters"}
              onChange={(e) => {
                setPreset(null);
                setStatus(e.target.value === "all" ? "all" : "open");
              }}
            >
              {scopeKind === "filters" ? <option value="filters">From the filters</option> : null}
              <option value="open">Open</option>
              <option value="all">All (open, resolved, won&apos;t fix)</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="claude-mode">Mode</Label>
            <select id="claude-mode" className={selectClass} value={options.mode} onChange={(e) => edit({ mode: e.target.value as ClaudeOptions["mode"] })}>
              {CLAUDE_MODES.map((m) => (
                <option key={m} value={m}>
                  {CLAUDE_MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </div>
          {options.mode === "since" ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="claude-since">Since</Label>
              <div className="flex gap-2">
                <select
                  id="claude-since"
                  className={selectClass}
                  value={options.since?.kind === "date" ? "date" : String(options.since?.round ?? round)}
                  onChange={(e) =>
                    edit({
                      since: e.target.value === "date" ? { kind: "date", at: new Date(Date.now() - 7 * 86_400_000).toISOString() } : { kind: "round", round: Number(e.target.value) },
                    })
                  }
                >
                  {Array.from({ length: round }, (_, n) => n + 1).map((r) => (
                    <option key={r} value={r}>
                      Round {r} started
                    </option>
                  ))}
                  <option value="date">A date…</option>
                </select>
                {options.since?.kind === "date" ? (
                  <input
                    type="date"
                    aria-label="Since date"
                    className={selectClass}
                    value={sinceValue}
                    onChange={(e) => e.target.value && edit({ since: { kind: "date", at: new Date(`${e.target.value}T00:00:00Z`).toISOString() } })}
                  />
                ) : null}
              </div>
            </div>
          ) : (
            <div />
          )}
        </div>

        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={options.cards} onCheckedChange={(v) => edit({ cards: v === true })} /> Include issue cards
            <span className="text-muted-foreground text-xs">design and build crop side by side{options.mode === "compact" ? " · P1/P2 only in Compact" : ""}</span>
          </label>
          <label className={cn("flex items-center gap-2 text-sm", options.mode === "compact" && "opacity-50")}>
            <Checkbox checked={options.screens} disabled={options.mode === "compact"} onCheckedChange={(v) => edit({ screens: v === true })} /> Include full screens
            <span className="text-muted-foreground text-xs">only screens with issues in scope · large</span>
          </label>
        </div>

        <div className="rounded-lg border bg-neutral-50 p-3 text-sm" aria-live="polite" data-testid="claude-estimate">
          {estimateError ? (
            <span className="text-destructive">{estimateError}</span>
          ) : estimate ? (
            <>
              <span className={cn("font-medium", loading && "opacity-60")}>{estimate.text}</span>
              <span className="text-muted-foreground block text-xs">
                {estimate.issues} issue{estimate.issues === 1 ? "" : "s"} in scope{estimate.note ? ` · ${estimate.note}` : ""}
              </span>
              {estimate.warnings.map((w) => (
                <span key={w} role="alert" className="mt-1 block font-medium text-amber-700">
                  {w}
                </span>
              ))}
            </>
          ) : (
            <span className="text-muted-foreground">Estimating…</span>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => void copyText(`${window.location.origin}${livePath}`, "Live link copied — paste it into Claude", "Couldn't copy the link.")}
            data-testid="claude-copy-live"
          >
            <CopyIcon /> Copy live link
          </Button>
          {estimate && estimate.issues === 0 ? (
            <Button disabled>
              <DownloadIcon /> No issues in this scope
            </Button>
          ) : (
            <Button asChild>
              <a href={zipPath} download data-testid="claude-download">
                <DownloadIcon /> Download ZIP
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
