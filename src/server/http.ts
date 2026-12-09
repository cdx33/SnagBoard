import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { LIMITS } from "@shared/constants";
import { EnvError } from "./env";

/** Consistent API errors (SPEC §12): `{ error: { code, message } }`. */
export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "precondition_failed"
  | "payload_too_large"
  | "unprocessable"
  | "rate_limited"
  | "not_configured"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  precondition_failed: 412,
  payload_too_large: 413,
  unprocessable: 422,
  rate_limited: 429,
  not_configured: 500,
  internal: 500,
};

export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorResponse(code: ErrorCode, message: string, extra?: Record<string, unknown>, headers?: HeadersInit) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status: STATUS[code], headers });
}

/**
 * Reads a JSON body of at most `maxBytes` (SPEC §12: 413 for oversized bodies). Checks
 * `Content-Length` first and then counts the bytes actually read, so chunked bodies can't skip it.
 */
export async function readJsonLimited(req: Request, maxBytes: number = LIMITS.jsonBodyBytes): Promise<unknown> {
  const tooLarge = () => new ApiError("payload_too_large", `Request body is too large (max ${formatBytes(maxBytes)}).`);
  const declared = req.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  if (total === 0) return undefined; // empty body: routes with an optional body accept this
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiError("bad_request", "Request body must be JSON.");
  }
}

export function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${Math.round((n / (1024 * 1024)) * 10) / 10} MB` : `${Math.round(n / 1024)} KB`;
}

/** Parse a JSON body (size-limited, default 64 KB) with zod; throws ApiError(400/413) with a readable message. */
export async function parseJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  maxBytes: number = LIMITS.jsonBodyBytes,
): Promise<z.infer<T>> {
  const body = await readJsonLimited(req, maxBytes);
  const result = schema.safeParse(body);
  if (!result.success) {
    if (body === undefined) throw new ApiError("bad_request", "Request body must be JSON.");
    const first = result.error.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    throw new ApiError("bad_request", `${where}${first?.message ?? "Invalid request."}`);
  }
  return result.data;
}

/** Parse the URL query with zod (empty values dropped); throws ApiError(400) with a readable message. */
export function parseQuery<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  const raw: Record<string, string> = {};
  for (const [k, v] of new URL(req.url).searchParams) if (v !== "") raw[k] = v;
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ApiError("bad_request", `${first?.path.length ? `${first.path.join(".")}: ` : ""}${first?.message ?? "Invalid query."}`);
  }
  return result.data;
}

/** Wrap a route handler so thrown ApiError/EnvError become proper JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err.code, err.message, err.extra);
      if (err instanceof EnvError) return errorResponse("not_configured", "The app is not configured. Ask your team.");
      console.error(err);
      return errorResponse("internal", "Something went wrong. Try again.");
    }
  };
}
