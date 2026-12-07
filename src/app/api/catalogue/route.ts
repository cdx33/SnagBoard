import { NextResponse } from "next/server";
import { createCatalogueBodySchema } from "@/lib/features/schemas";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { createFeature, listCatalogue, listIgnored } from "@/server/services/catalogue";

/** The feature catalogue and the ignored component names (team, SPEC §8.2). Seeds itself on first use. */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  const [features, ignored] = await Promise.all([listCatalogue(), listIgnored()]);
  return NextResponse.json({ features, ignored });
});

/** Add a catalogue feature (team). 409 when the name is taken. */
export const POST = handle(async (req: Request) => {
  await requireTeam(req);
  const fields = await parseJson(req, createCatalogueBodySchema);
  return NextResponse.json({ feature: await createFeature(fields) }, { status: 201 });
});
