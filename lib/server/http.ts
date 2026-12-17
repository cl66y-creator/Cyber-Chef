import { createHash, timingSafeEqual } from "node:crypto";

export class ApiProblem extends Error {
  status: number;
  code: string;
  headers?: Record<string, string>;
  retryAfterSec?: number;

  constructor(status: number, code: string, message: string, options: { headers?: Record<string, string>; retryAfterSec?: number } = {}) {
    super(message);
    this.name = "ApiProblem";
    this.status = status;
    this.code = code;
    this.headers = options.headers;
    this.retryAfterSec = options.retryAfterSec;
  }
}

export function errorResponse(problem: ApiProblem): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(problem.headers ?? {}),
  };
  if (problem.retryAfterSec !== undefined) headers["Retry-After"] = String(problem.retryAfterSec);
  return new Response(
    JSON.stringify({ error: { code: problem.code, message: problem.message, ...(problem.retryAfterSec !== undefined ? { retryAfterSec: problem.retryAfterSec } : {}) } }),
    { status: problem.status, headers },
  );
}

export function problemFromUnknown(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) return error;
  // Never include the thrown message: it could contain provider details.
  return new ApiProblem(500, "internal_error", "Something went wrong on the server. Try again in a moment.");
}

/** Best-effort client IP for rate limiting behind Vercel or a reverse proxy. */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const vercel = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel.slice(0, 64);
  return "unknown";
}

function safeEqual(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a, "utf8").digest();
  const digestB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

/**
 * If ACCESS_CODE is configured, the request must provide a matching header
 * (x-access-code) or body field. Throws 401 when it is missing or wrong.
 */
export function requireAccess(request: Request, bodyCode?: unknown): void {
  const expected = process.env.ACCESS_CODE?.trim();
  if (!expected) return;
  const header = request.headers.get("x-access-code")?.trim() ?? "";
  const fromBody = typeof bodyCode === "string" ? bodyCode.trim() : "";
  const provided = header || fromBody;
  if (!provided || !safeEqual(provided, expected)) {
    const hadCode = Boolean(provided);
    throw new ApiProblem(401, hadCode ? "invalid_access_code" : "access_code_required", hadCode ? "That access code is not correct." : "This AI assistant is protected. Enter the access code to continue.");
  }
}

export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new ApiProblem(415, "unsupported_media_type", "Requests must use Content-Type: application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ApiProblem(413, "payload_too_large", "The request is too large. Remove an attachment and try again.");
  }
  const raw = await request.text();
  if (raw.length > maxBytes) throw new ApiProblem(413, "payload_too_large", "The request is too large. Remove an attachment and try again.");
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ApiProblem(400, "invalid_json", "The request body is not valid JSON.");
  }
}
