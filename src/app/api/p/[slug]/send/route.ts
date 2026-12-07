import { NextResponse } from "next/server";
import { sendTemplateIdSchema } from "@/lib/send/types";
import { ApiError, handle } from "@/server/http";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { buildSend } from "@/server/send/sends";
import { getSendTemplate, templateInfo } from "@/server/send/templates";
import { requireViewableProject } from "@/server/services/steps";

/**
 * Send to… text (SPEC §9.1): `?template=<id>&onlyNew=true|false[&groupByFeature=true]` + the export filters (platform, status, …, numbers).
 * Returns `{ template, text, numbers }`: text = the template's instructions + the data, numbers = the issues in it.
 * Reading it records nothing; the dialog posts to `/sends` after Copy / Copy link / Download.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/send">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const search = new URL(req.url).searchParams;
  const id = sendTemplateIdSchema.safeParse(search.get("template"));
  if (!id.success) throw new ApiError("bad_request", "template: pick one of the Send to… templates.");
  const template = await getSendTemplate(id.data);
  const raw = search.get("onlyNew");
  const onlyNew = raw === null || raw === "" ? template.onlyNew : raw === "true";
  const filter = parseExportFilter(search);
  const groupByFeature = search.get("groupByFeature") === "true";
  const { text, numbers } = await buildSend(project, template, filter, onlyNew, appOrigin(req), { groupByFeature });
  return NextResponse.json({ template: templateInfo(template), onlyNew, text, numbers }, { headers: { "cache-control": "no-store" } });
});
