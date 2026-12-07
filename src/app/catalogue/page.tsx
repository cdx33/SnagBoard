import type { Metadata } from "next";
import { LockButton } from "@/components/app/lock-button";
import { NameChip } from "@/components/app/name-chip";
import { PageShell } from "@/components/app/top-bar";
import { UnlockForm } from "@/components/app/unlock-form";
import { CatalogueView } from "@/components/catalogue/catalogue-view";
import { getTeam } from "@/server/auth/team";
import { listCatalogue, listIgnored } from "@/server/services/catalogue";

export const metadata: Metadata = { title: "Feature catalogue" };

/** Team-wide feature catalogue (SPEC §8.2). */
export default async function CataloguePage() {
  if (!(await getTeam())) {
    return (
      <PageShell right={<NameChip />}>
        <div className="mx-auto mt-16 flex max-w-sm flex-col gap-4">
          <h1 className="text-xl font-semibold">Feature catalogue</h1>
          <p className="text-muted-foreground">The catalogue is for the team. Unlock with the team passcode to see it.</p>
          <div className="rounded-xl border bg-white p-4">
            <UnlockForm />
          </div>
        </div>
      </PageShell>
    );
  }
  const [features, ignored] = await Promise.all([listCatalogue(), listIgnored()]);
  return (
    <PageShell
      right={
        <>
          <NameChip />
          <LockButton />
        </>
      }
    >
      <CatalogueView initial={{ features, ignored }} />
    </PageShell>
  );
}
