/** Link to a Jira issue when `NEXT_PUBLIC_JIRA_BASE_URL` is set (SPEC §9), else null. */
export function jiraUrl(key: string): string | null {
  const base = process.env.NEXT_PUBLIC_JIRA_BASE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/browse/${encodeURIComponent(key)}` : null;
}
