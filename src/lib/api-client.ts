/** Error from our JSON API: carries the HTTP status and the `{ error }` body (e.g. 409 `latest`). */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

/** Small fetch helper for our JSON API: returns data or throws an ApiRequestError with the API's message. */
export async function requestJson<T = unknown>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
  init?: { signal?: AbortSignal },
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    // GETs revalidate with the server's ETag (304 when nothing changed); writes never touch the cache.
    cache: method === "GET" ? "no-cache" : "no-store",
    signal: init?.signal,
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data
        ? String((data as { error: { message?: unknown } }).error.message ?? "")
        : "";
    throw new ApiRequestError(message || `Request failed (${res.status}). Try again.`, res.status, data);
  }
  return data as T;
}

export function postJson<T = unknown>(url: string, body?: unknown, init?: { signal?: AbortSignal }): Promise<T> {
  return requestJson<T>("POST", url, body, init);
}

export function getJson<T = unknown>(url: string, init?: { signal?: AbortSignal }): Promise<T> {
  return requestJson<T>("GET", url, undefined, init);
}
