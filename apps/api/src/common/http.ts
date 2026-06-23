import { IncomingMessage, ServerResponse } from "node:http";
import { parse } from "node:url";
import { ApiError } from "./errors";
import type { ApiFailure, ApiSuccess } from "../../../../packages/shared/src";

export type RequestContext = {
  requestId: string;
  tenantId: string;
  userId: string;
  method: string;
  path: string;
  query: Record<string, string>;
};

export type RouteHandler = (
  req: IncomingMessage,
  context: RequestContext,
) => Promise<unknown> | unknown;

export function buildContext(req: IncomingMessage): RequestContext {
  const parsed = parse(req.url ?? "/", true);
  const header = (name: string) => req.headers[name.toLowerCase()];
  const requestId =
    String(header("x-request-id") ?? "") ||
    `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  return {
    requestId,
    tenantId: String(header("x-tenant-id") ?? "tenant_demo"),
    userId: String(header("x-user-id") ?? "user_demo_admin"),
    method: req.method ?? "GET",
    path: parsed.pathname ?? "/",
    query: Object.fromEntries(
      Object.entries(parsed.query).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] ?? "" : value ?? "",
      ]),
    ),
  };
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage,
): Promise<T> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const rawBody = Buffer.concat(chunks).toString("utf8").trim();
  if (!rawBody) {
    return {} as T;
  }

  try {
    return JSON.parse(rawBody) as T;
  } catch {
    throw new ApiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }
}

export function sendSuccess<T>(
  res: ServerResponse,
  requestId: string,
  data: T,
  statusCode = 200,
) {
  const payload: ApiSuccess<T> = {
    success: true,
    data,
    requestId,
  };

  sendJson(res, statusCode, payload);
}

export function sendFailure(
  res: ServerResponse,
  requestId: string,
  error: unknown,
) {
  const apiError =
    error instanceof ApiError
      ? error
      : new ApiError("INTERNAL_ERROR", "Internal server error", 500);

  const payload: ApiFailure = {
    success: false,
    error: {
      code: apiError.code,
      message: apiError.message,
      details: apiError.details,
    },
    requestId,
  };

  sendJson(res, apiError.statusCode, payload);
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

