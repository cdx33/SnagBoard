import { handle } from "@/server/http";
import { CURSOR_RULES_FILE, cursorRules } from "@/server/cursor-rules";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** `snagboard.mdc` for the app repo's `.cursor/rules/` (SPEC §9.5). Any link holder. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/cursor-rules.mdc">) => {
  await requireViewableProject(slugParam((await params).slug));
  return new Response(await cursorRules(), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${CURSOR_RULES_FILE}"`,
      "cache-control": "no-store",
    },
  });
});
