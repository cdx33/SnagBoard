"use client";

import { FileSpreadsheetIcon, Loader2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  IMPORT_COLUMNS,
  IMPORT_COLUMN_LABEL,
  guessColumns,
  parseCsv,
  rowsToEntries,
  type Cell,
  type ColumnMapping,
  type ImportColumn,
  type MergePlan,
} from "@shared/catalogue-import";
import { FEATURE_LIMITS } from "@shared/features";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postJson } from "@/lib/api-client";
import { plural } from "@/lib/format";

type Sheet = { name: string; rows: Cell[][] };
const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Reads an .xlsx (every sheet) or a .csv in the browser. */
async function readFile(file: File): Promise<Sheet[]> {
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is too large (max 10 MB).");
  if (/\.csv$/i.test(file.name)) return [{ name: file.name, rows: parseCsv(await file.text()) }];
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an .xlsx or .csv file.");
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  const sheets = await readXlsxFile(file);
  return sheets.map((s) => ({ name: s.sheet, rows: s.data as Cell[][] }));
}

const trimRows = (rows: Cell[][]) => rows.filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));

/**
 * Import from Excel/CSV (team, SPEC §8.2, PACKAGE-FORMAT §4): file → sheet → column mapping → preview counts →
 * Import. Merge by name; never deletes.
 */
export function ImportDialog({ open, onOpenChange, onImported }: { open: boolean; onOpenChange: (open: boolean) => void; onImported: () => void }) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const sheet = sheets?.[sheetIndex] ?? null;
  const rows = sheet ? trimRows(sheet.rows) : [];
  const headers = (rows[0] ?? []).map((c) => (c === null || c === undefined ? "" : String(c)));

  const reset = () => {
    setSheets(null);
    setSheetIndex(0);
    setMapping({});
    setPlan(null);
    setError(null);
    setBusy(null);
  };

  const pickSheet = (list: Sheet[], i: number) => {
    setSheetIndex(i);
    setPlan(null);
    const first = trimRows(list[i]?.rows ?? [])[0] ?? [];
    setMapping(guessColumns(first.map((c) => (c === null || c === undefined ? "" : String(c)))));
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    reset();
    setBusy("Reading the file…");
    try {
      const list = await readFile(file);
      if (list.length === 0) throw new Error("This file has no sheets.");
      setSheets(list);
      const best = Math.max(0, list.findIndex((s) => guessColumns((trimRows(s.rows)[0] ?? []).map((c) => String(c ?? ""))).name !== undefined));
      pickSheet(list, best);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This file can't be read.");
    } finally {
      setBusy(null);
    }
  };

  const entries = () => rowsToEntries(rows.slice(1), mapping);

  const preview = async () => {
    setError(null);
    const { entries: list, skipped } = entries();
    if (list.length > FEATURE_LIMITS.importRows) return setError(`At most ${FEATURE_LIMITS.importRows} rows at once.`);
    setBusy("Comparing with the catalogue…");
    try {
      const res = await postJson<{ plan: MergePlan }>("/api/catalogue/import", { rows: list, skipped, dryRun: true });
      setPlan(res.plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check the file.");
    } finally {
      setBusy(null);
    }
  };

  const run = async () => {
    const { entries: list, skipped } = entries();
    setBusy("Importing…");
    try {
      const res = await postJson<{ result: { created: number; updated: number } }>("/api/catalogue/import", { rows: list, skipped, dryRun: false });
      toast.success(`Imported: ${res.result.created} new · ${res.result.updated} updated`);
      reset();
      onOpenChange(false);
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't import. Try again.");
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import features from Excel or CSV</DialogTitle>
          <DialogDescription>
            One row per feature, headers in the first row. Existing features (same name) are updated: filled cells replace text,
            keywords and states are added. Nothing is deleted.
          </DialogDescription>
        </DialogHeader>

        <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" data-testid="catalogue-import-file" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void choose(f);
        }} />
        <Button variant="outline" className="self-start" onClick={() => input.current?.click()} disabled={busy !== null}>
          <FileSpreadsheetIcon /> {sheets ? "Choose another file" : "Choose an .xlsx or .csv"}
        </Button>

        {sheets && sheets.length > 1 ? (
          <label className="flex items-center gap-2 text-sm">
            Sheet
            <select value={sheetIndex} onChange={(e) => pickSheet(sheets, Number(e.target.value))} className="h-8 rounded-md border bg-white px-2 text-sm">
              {sheets.map((s, i) => (
                <option key={s.name + i} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {sheet ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Columns · {plural(Math.max(0, rows.length - 1), "row")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {IMPORT_COLUMNS.map((col: ImportColumn) => (
                <label key={col} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {IMPORT_COLUMN_LABEL[col]}
                    {col === "name" ? " *" : ""}
                  </span>
                  <select
                    value={mapping[col] ?? ""}
                    aria-label={`Column for ${IMPORT_COLUMN_LABEL[col]}`}
                    onChange={(e) => {
                      setPlan(null);
                      setMapping((m) => ({ ...m, [col]: e.target.value === "" ? undefined : Number(e.target.value) }));
                    }}
                    className="h-8 w-44 rounded-md border bg-white px-2 text-sm"
                  >
                    <option value="">— not in the file —</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        {plan ? (
          <div className="flex flex-col gap-2 rounded-lg border bg-neutral-50 p-3 text-sm" data-testid="import-preview">
            <p className="font-medium">
              {plan.create.length} new · {plan.update.length} updated · {plan.unchanged} unchanged · {plan.skipped.length} skipped
            </p>
            {plan.create.length ? <p className="text-xs text-neutral-600">New: {plan.create.slice(0, 12).map((c) => c.name).join(", ")}{plan.create.length > 12 ? ", …" : ""}</p> : null}
            {plan.update.length ? (
              <p className="text-xs text-neutral-600">
                Updated: {plan.update.slice(0, 12).map((u) => `${u.name} (${Object.keys(u.changes).join(", ")})`).join("; ")}
                {plan.update.length > 12 ? "; …" : ""}
              </p>
            ) : null}
            {plan.skipped.length ? (
              <ul className="text-xs text-amber-800">
                {plan.skipped.slice(0, 10).map((s) => (
                  <li key={s.row}>
                    Row {s.row}
                    {s.name ? ` (${s.name})` : ""}: {s.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {busy ? (
          <p className="flex items-center gap-2 text-sm" role="status">
            <Loader2Icon className="size-4 animate-spin" /> {busy}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {plan ? (
            <Button onClick={() => void run()} disabled={busy !== null || plan.create.length + plan.update.length === 0}>
              Import
            </Button>
          ) : (
            <Button onClick={() => void preview()} disabled={!sheet || mapping.name === undefined || busy !== null}>
              Preview
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
