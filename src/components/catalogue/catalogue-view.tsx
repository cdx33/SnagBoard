"use client";

import { DownloadIcon, PencilIcon, PlusIcon, UploadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { invalidRules } from "@shared/feature-match";
import { FEATURE_KINDS, FEATURE_KIND_LABEL, FEATURE_KIND_PLURAL, compareFeatures, type CatalogueFeature, type FeatureKind } from "@shared/features";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { fetchCatalogue, unignoreComponentName, updateCatalogueFeature, type CatalogueData } from "@/lib/features/catalogue-client";
import { FeatureEditDialog } from "./feature-edit-dialog";
import { ImportDialog } from "./import-dialog";

/** Feature catalogue (team, SPEC §8.2): search, filter, add, edit, (de)activate, import, export, ignored names. */
export function CatalogueView({ initial }: { initial: CatalogueData }) {
  const [data, setData] = useState(initial);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<FeatureKind | "all">("all");
  const [showInactive, setShowInactive] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [editing, setEditing] = useState<CatalogueFeature | "new" | null>(null);
  const [importing, setImporting] = useState(false);

  const reload = async () => setData(await fetchCatalogue());
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.features
      .filter((f) => showInactive || f.active)
      .filter((f) => kind === "all" || f.kind === kind)
      .filter((f) => !needle || [f.name, f.vendor ?? "", ...f.matchRules].some((t) => t.toLowerCase().includes(needle)))
      .sort(compareFeatures);
  }, [data, q, kind, showInactive]);
  const inactive = data.features.filter((f) => !f.active).length;

  const toggleActive = async (f: CatalogueFeature) => {
    try {
      const saved = await updateCatalogueFeature(f.id, f.version, { active: !f.active });
      setData((d) => ({ ...d, features: d.features.map((x) => (x.id === saved.id ? saved : x)) }));
      toast.success(saved.active ? `${saved.name} is active again` : `${saved.name} is inactive: it isn't detected or offered any more`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save.");
      void reload();
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-xl font-semibold">Feature catalogue</h1>
        <span className="text-muted-foreground text-sm">{data.features.length - inactive} active · team-wide</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/catalogue/export.json" download>
              <DownloadIcon /> Export catalogue
            </a>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
            <UploadIcon /> Import from Excel/CSV
          </Button>
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon /> Add feature
          </Button>
        </div>
      </div>
      <p className="text-sm text-neutral-600">
        Features, modules, flows and integrations to check in every project. They are found on screens by their match keywords;
        re-detect a project after changing them.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, vendors, keywords" aria-label="Search the catalogue" className="h-8 w-64" />
        <select value={kind} onChange={(e) => setKind(e.target.value as FeatureKind | "all")} aria-label="Kind" className="h-8 rounded-md border bg-white px-2 text-sm">
          <option value="all">All kinds</option>
          {FEATURE_KINDS.map((k) => (
            <option key={k} value={k}>
              {FEATURE_KIND_PLURAL[k]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(v === true)} /> Show inactive · {inactive}
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <Checkbox checked={showIgnored} onCheckedChange={(v) => setShowIgnored(v === true)} /> Show ignored names · {data.ignored.length}
        </label>
      </div>

      {showIgnored ? (
        <section aria-label="Ignored component names" className="rounded-lg border bg-white p-3">
          <h2 className="mb-2 text-sm font-medium">Ignored component names</h2>
          {data.ignored.length === 0 ? (
            <p className="text-sm text-neutral-500">None. Ignore names from the unmapped components list of a project.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {data.ignored.map((n) => (
                <li key={n.name} className="flex items-center gap-1.5 rounded-full border py-0.5 pr-1 pl-2.5 text-sm">
                  {n.displayName}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    onClick={async () => {
                      try {
                        const ignored = await unignoreComponentName(n.name);
                        setData((d) => ({ ...d, ignored }));
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Couldn't save.");
                      }
                    }}
                  >
                    Un-ignore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-sm">
          <thead className="border-b bg-neutral-50 text-left text-xs text-neutral-600">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Kind</th>
              <th className="px-3 py-2 font-medium">Match keywords</th>
              <th className="px-3 py-2 font-medium">States to check</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {list.map((f) => {
              const bad = invalidRules(f.matchRules);
              return (
                <tr key={f.id} className={f.active ? "border-b last:border-0" : "border-b bg-neutral-50 text-neutral-500 last:border-0"} data-testid="catalogue-row" data-name={f.name}>
                  <td className="px-3 py-2 align-top">
                    <span className="font-medium">{f.name}</span>
                    {f.vendor ? <span className="block text-xs text-neutral-500">{f.vendor}</span> : null}
                    {f.notes ? <span className="block max-w-56 truncate text-xs text-neutral-500" title={f.notes}>{f.notes}</span> : null}
                  </td>
                  <td className="px-3 py-2 align-top">{FEATURE_KIND_LABEL[f.kind]}</td>
                  <td className="max-w-64 px-3 py-2 align-top text-xs">
                    {f.matchRules.join(" · ")}
                    {bad.length ? <span className="text-destructive block">Invalid: {bad.join(", ")}</span> : null}
                  </td>
                  <td className="max-w-64 px-3 py-2 align-top text-xs">{f.statesToCheck.join(" · ") || "—"}</td>
                  <td className="px-3 py-2 text-right align-top whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(f)} aria-label={`Edit ${f.name}`}>
                      <PencilIcon /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void toggleActive(f)}>
                      {f.active ? "Deactivate" : "Activate"}
                    </Button>
                  </td>
                </tr>
              );
            })}
            {list.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-neutral-500">
                  No features match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <FeatureEditDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        feature={editing === "new" ? null : editing}
        onSaved={(saved) => {
          setEditing(null);
          setData((d) => ({
            ...d,
            features: d.features.some((x) => x.id === saved.id) ? d.features.map((x) => (x.id === saved.id ? saved : x)) : [...d.features, saved],
          }));
        }}
      />
      <ImportDialog open={importing} onOpenChange={setImporting} onImported={() => void reload()} />
    </div>
  );
}
