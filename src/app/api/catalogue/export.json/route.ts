import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { exportCatalogue } from "@/server/services/catalogue";

/** Export catalogue (`snag-catalogue@1`, PACKAGE-FORMAT §4) as a download. Team. */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  const file = await exportCatalogue();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(`${JSON.stringify(file, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="snag-catalogue-${day}.json"`,
      "cache-control": "no-store",
    },
  });
});
