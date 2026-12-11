import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { NameChip } from "@/components/app/name-chip";
import { CursorRulesActions } from "@/components/cursor/cursor-rules-actions";
import { cursorRules } from "@/server/cursor-rules";
import { getProjectBySlug } from "@/server/services/projects";

export const metadata: Metadata = { title: "Cursor rules" };

/** Cursor rules (SPEC §9.5, B19): `snagboard.mdc` for Fix with Venn proposal tasks, with Copy, Download and how to install it. */
export default async function CursorRulesPage({ params }: PageProps<"/p/[slug]/cursor-rules">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  const text = await cursorRules();
  return (
    <PageShell right={<NameChip />}>
      <div className="flex flex-col gap-4">
        <div>
          <Link href={`/p/${slug}/dashboard`} className="text-muted-foreground text-sm underline-offset-2 hover:underline">
            ← {project.name}
          </Link>
          <h1 className="mt-1 text-xl font-semibold">Cursor rules</h1>
          <p className="text-muted-foreground text-sm">
            A rules file that tells Cursor (with the Venn MCP) how to handle Fix with Venn proposal tasks: investigate the store config read-only, draft the
            minimal UAT proposal (never production), and finish with lines to paste back into Snagboard.
          </p>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm" aria-label="How to install">
          <li>
            In the workspace you open in Cursor (with the Venn MCP connected), create the folder <code>.cursor/rules/</code>.
          </li>
          <li>
            Save this file there as <code>snagboard.mdc</code>.
          </li>
          <li>
            Commit it (or paste it as a Cursor User Rule). Cursor then applies it to the tasks you paste from Fix with Venn proposal; paste its{" "}
            <code>SNAG-n → proposal …</code> lines back with Paste from Claude.
          </li>
        </ol>
        <CursorRulesActions slug={slug} text={text} />
        <pre className="bg-muted overflow-x-auto rounded-lg border p-4 text-xs leading-relaxed whitespace-pre-wrap" data-testid="cursor-rules-text">
          {text}
        </pre>
      </div>
    </PageShell>
  );
}
