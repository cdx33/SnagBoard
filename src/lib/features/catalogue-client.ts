import type { CatalogueFeature, CatalogueFields } from "@shared/features";
import { getJson, postJson, requestJson } from "@/lib/api-client";
import type { IgnoredName } from "./types";

/** Browser calls of the team catalogue API (SPEC §8.2, §8.3). */

export type CatalogueData = { features: CatalogueFeature[]; ignored: IgnoredName[] };

export const fetchCatalogue = () => getJson<CatalogueData>("/api/catalogue");

export const createCatalogueFeature = (fields: Partial<CatalogueFields> & { name: string }) =>
  postJson<{ feature: CatalogueFeature }>("/api/catalogue", fields).then((r) => r.feature);

export const updateCatalogueFeature = (id: string, version: number, fields: Partial<CatalogueFields>) =>
  requestJson<{ feature: CatalogueFeature }>("PATCH", `/api/catalogue/${id}`, { version, ...fields }).then((r) => r.feature);

/** "Map to existing feature": adds the exact component name as a rule. */
export const addCatalogueRule = (id: string, rule: string) =>
  requestJson<{ feature: CatalogueFeature }>("PATCH", `/api/catalogue/${id}`, { addRule: rule }).then((r) => r.feature);

export const ignoreComponentName = (name: string) => postJson<{ ignored: IgnoredName[] }>("/api/catalogue/ignored", { name }).then((r) => r.ignored);
export const unignoreComponentName = (name: string) =>
  requestJson<{ ignored: IgnoredName[] }>("DELETE", "/api/catalogue/ignored", { name }).then((r) => r.ignored);
