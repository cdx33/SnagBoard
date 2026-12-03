import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { EnvError } from "./env";

/** Consistent API errors (SPEC §12): `{ error: { code, message } }`. */
export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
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

/** Parse a JSON body with zod; throws ApiError(400) with a readable message. */
export async function parseJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError("bad_request", "Request body must be JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    throw new ApiError("bad_request", `${where}${first?.message ?? "Invalid request."}`);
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
