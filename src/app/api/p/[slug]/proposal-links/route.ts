import { NextResponse } from "next/server";
import { proposalLinksBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { setProposalLinks } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

/**
 * B19 (SPEC §9 Paste from Claude): set Venn proposal links for many issues — `{ "links": { "12": "https://…" } }`.
 * Anyone with the link (adding a link is additive). Unknown numbers come back in `missing`.
 */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/proposal-links">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { links } = await parseJson(req, proposalLinksBodySchema);
  return NextResponse.json(await setProposalLinks(project, links, await getDisplayName()));
});
