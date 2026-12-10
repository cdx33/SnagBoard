import "server-only";
import { sql } from "drizzle-orm";

/**
 * A screen's own design-note count (map mark, Notes badge; SPEC §6.1, §7): every note except component descriptions
 * whose exact text is also a component description on another live screen of the project (shared component notes are
 * shown once per project, not counted per screen). Use inside a select from `screens` (unaliased: the outer columns
 * are written out, since Drizzle may leave them unqualified in a single-table select).
 */
export const ownNotesCount = sql<number>`(
  select count(*)::int
  from jsonb_array_elements(coalesce("screens"."design_context"->'items', '[]'::jsonb)) as i(item)
  where not (
    i.item->>'source' = 'component'
    and exists (
      select 1
      from screens o
      cross join lateral jsonb_array_elements(coalesce(o.design_context->'items', '[]'::jsonb)) as j(item)
      where o.project_id = "screens"."project_id"
        and o.id <> "screens"."id"
        and o.deleted_at is null
        and j.item->>'source' = 'component'
        and j.item->>'text' = i.item->>'text'
    )
  )
)`;
