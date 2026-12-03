/** Small fetch helper for our JSON API: returns data or throws an Error with the API's message. */
export async function postJson<T = unknown>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data
        ? String((data as { error: { message?: unknown } }).error.message ?? "")
        : "";
    throw new Error(message || `Request failed (${res.status}). Try again.`);
  }
  return data as T;
}
