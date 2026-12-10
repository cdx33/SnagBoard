import { parseDesignContext, type DesignContext } from "@shared/design-context";

/** The `designContext` of an annotations file from a package (B15), or null (none, or an older package). */
export function designContextFromAnnotations(bytes: ArrayBuffer): DesignContext | null {
  try {
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return json && typeof json === "object" ? parseDesignContext((json as { designContext?: unknown }).designContext) : null;
  } catch {
    return null;
  }
}
