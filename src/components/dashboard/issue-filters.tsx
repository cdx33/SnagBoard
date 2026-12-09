"use client";

import { SearchIcon, XIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import { useReportPending } from "./pending-region";
import { ISSUE_SOURCES, ISSUE_TYPE_LABEL, ISSUE_TYPES, PLATFORM_LABEL, SEVERITIES, type Platform } from "@shared/constants";
import { useDisplayName } from "@/hooks/use-display-name";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DASHBOARD_STATUSES, DASHBOARD_TRIAGE, GROUP_LABEL, TRIAGE_LABEL, filtersToSearch, hasActiveFilters, DEFAULT_FILTERS, type DashboardFilters } from "@/lib/dashboard/filters";

const STATUS_LABEL: Record<(typeof DASHBOARD_STATUSES)[number], string> = {
  open: "Open",
  resolved: "Resolved",
  wont_fix: "Won't fix",
  suggested: "Suggested",
  all: "Any status",
};

const selectClass =
  "h-8 rounded-lg border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

/**
 * Issue-list filters (SPEC §8). Every change goes into the URL query, so a copied link shows the same list.
 */
export function IssueFilters({
  filters,
  categories,
  round,
  platforms,
  assignees,
  features = [],
}: {
  filters: DashboardFilters;
  categories: { key: string; name: string }[];
  round: number;
  /** Enabled platforms; the Platform filter shows with two. */
  platforms: readonly Platform[];
  /** Assignee names used in the project (suggestions for the Assignee field). */
  assignees: readonly string[];
  /** The project's features (key + name) for the Feature filter. */
  features?: readonly { key: string; name: string }[];
}) {
  const [me] = useDisplayName();
  const [who, setWho] = useState(filters.assignee ?? "");
  const [seenWho, setSeenWho] = useState(filters.assignee);
  if (seenWho !== filters.assignee) {
    setSeenWho(filters.assignee);
    setWho(filters.assignee ?? "");
  }
  const mine = me !== null && filters.assignee?.toLowerCase() === me.toLowerCase();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  useReportPending(pending);
  const [q, setQ] = useState(filters.q);
  const latest = useRef(filters);
  useEffect(() => {
    latest.current = filters;
  }, [filters]);

  const apply = (change: Partial<DashboardFilters>) => {
    const next = { ...latest.current, ...change };
    latest.current = next;
    startTransition(() => router.replace(`${pathname}${filtersToSearch(next)}#issues`, { scroll: false }));
  };

  // Search: wait for a pause in typing, and follow the URL when it changes elsewhere (e.g. a tile link).
  const [seenQ, setSeenQ] = useState(filters.q);
  if (seenQ !== filters.q) {
    setSeenQ(filters.q);
    if (q.trim() === seenQ) setQ(filters.q); // not while the person has typed something newer
  }
  useEffect(() => {
    if (q.trim() === latest.current.q) return;
    const t = window.setTimeout(() => apply({ q: q.trim() }), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const onSelect = <K extends keyof DashboardFilters>(key: K, parse: (v: string) => DashboardFilters[K]) => (e: ChangeEvent<HTMLSelectElement>) =>
    apply({ [key]: parse(e.target.value) } as Partial<DashboardFilters>);

  return (
    <form
      role="search"
      aria-label="Filter issues"
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply({ q: q.trim() });
      }}
    >
      <Field label="Search">
        <span className="relative">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" aria-hidden />
          <Input type="search" aria-label="Search issues" placeholder="Element, text, #12…" value={q} onChange={(e) => setQ(e.target.value)} className="w-56 pl-7" />
        </span>
      </Field>
      {platforms.length > 1 ? (
        <Field label="Platform">
          <select
            className={selectClass}
            aria-label="Platform"
            value={filters.platform ?? ""}
            onChange={onSelect("platform", (v) => (v ? (v as Platform) : null))}
          >
            <option value="">All</option>
            {platforms.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Status">
        <select className={selectClass} value={filters.status} onChange={onSelect("status", (v) => v as DashboardFilters["status"])}>
          {DASHBOARD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Severity">
        <select className={selectClass} value={filters.severity ?? ""} onChange={onSelect("severity", (v) => (v ? (v as DashboardFilters["severity"]) : null))}>
          <option value="">Any</option>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Type">
        <select className={selectClass} value={filters.type ?? ""} onChange={onSelect("type", (v) => (v ? (v as DashboardFilters["type"]) : null))}>
          <option value="">Any</option>
          {ISSUE_TYPES.map((t) => (
            <option key={t} value={t}>
              {ISSUE_TYPE_LABEL[t]}
            </option>
          ))}
          <option value="none">No type</option>
        </select>
      </Field>
      <Field label="Category">
        <select className={selectClass} value={filters.category ?? ""} onChange={onSelect("category", (v) => v || null)}>
          <option value="">Any</option>
          {categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Found in">
        <select className={selectClass} value={filters.round ?? ""} onChange={onSelect("round", (v) => (v ? Number(v) : null))}>
          <option value="">Any round</option>
          {Array.from({ length: round }, (_, i) => i + 1).map((r) => (
            <option key={r} value={r}>
              Round {r}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Source">
        <select className={selectClass} value={filters.source ?? ""} onChange={onSelect("source", (v) => (v ? (v as DashboardFilters["source"]) : null))}>
          <option value="">Any</option>
          {ISSUE_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s === "human" ? "People" : "Claude"}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Jira key">
        <select
          className={selectClass}
          value={filters.hasJira === null ? "" : String(filters.hasJira)}
          onChange={onSelect("hasJira", (v) => (v === "" ? null : v === "true"))}
        >
          <option value="">Any</option>
          <option value="true">Has a key</option>
          <option value="false">No key yet</option>
        </select>
      </Field>
      <Field label="Triage">
        <select
          className={selectClass}
          value={filters.triage ?? ""}
          onChange={onSelect("triage", (v) => (v ? (v as DashboardFilters["triage"]) : null))}
          data-testid="filter-triage"
        >
          <option value="">Any</option>
          {DASHBOARD_TRIAGE.map((t) => (
            <option key={t} value={t}>
              {TRIAGE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      {features.length > 0 || filters.feature ? (
        <Field label="Feature">
          <select className={selectClass} aria-label="Feature" value={filters.feature ?? ""} onChange={onSelect("feature", (v) => v || null)}>
            <option value="">Any</option>
            {features.map((f) => (
              <option key={f.key} value={f.key}>
                {f.name}
              </option>
            ))}
            {filters.feature && filters.feature !== "none" && !features.some((f) => f.key === filters.feature) ? (
              <option value={filters.feature}>{filters.feature}</option>
            ) : null}
            <option value="none">No feature</option>
          </select>
        </Field>
      ) : null}
      <Field label="Assignee">
        <span className="flex items-center gap-1">
          <Input
            aria-label="Assignee"
            placeholder="Anyone"
            list="dashboard-assignees"
            value={who}
            onChange={(e) => setWho(e.target.value)}
            onBlur={() => {
              if (who.trim() !== (filters.assignee ?? "")) apply({ assignee: who.trim() || null });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                apply({ assignee: who.trim() || null });
              }
            }}
            className="w-32"
          />
          <datalist id="dashboard-assignees">
            {assignees.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          {me ? (
            <Button
              type="button"
              size="sm"
              variant={mine ? "secondary" : "outline"}
              aria-pressed={mine}
              title={`Issues assigned to ${me}`}
              onClick={() => apply({ assignee: mine ? null : me })}
            >
              Mine
            </Button>
          ) : null}
        </span>
      </Field>
      {filters.group ? (
        <Button type="button" variant="secondary" size="sm" onClick={() => apply({ group: null })} aria-label={`Remove filter: ${GROUP_LABEL[filters.group]}`}>
          {GROUP_LABEL[filters.group]} <XIcon />
        </Button>
      ) : null}
      {hasActiveFilters(filters) ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => apply({ ...DEFAULT_FILTERS })}>
          Reset filters
        </Button>
      ) : null}
    </form>
  );
}
