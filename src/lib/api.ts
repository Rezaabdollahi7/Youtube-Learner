import "server-only";
import { NextResponse } from "next/server";
import { isOwner } from "@/lib/auth/owner";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { AppError, ERROR_MESSAGES_FA, type ErrorCode } from "@/lib/errors";

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; issues?: string[] };
}

export function apiError(code: ErrorCode, status: number, issues?: string[]) {
  return NextResponse.json<ApiErrorBody>(
    { error: { code, message: ERROR_MESSAGES_FA[code], ...(issues?.length && { issues }) } },
    { status },
  );
}

/**
 * Wraps a route handler: requires a session, maps AppError to a JSON error with a Persian
 * message, and hides unexpected errors behind a generic 500 (details only in server logs).
 */
export function withUser<A extends unknown[]>(handler: (user: SessionUser, ...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const user = await getSessionUser();
    if (!user) return apiError("UNAUTHENTICATED", 401);
    try {
      return await handler(user, ...args);
    } catch (err) {
      if (err instanceof AppError) {
        if (err.status >= 500) console.error(`[api] ${err.code}`, err.detail ?? "", err.cause ?? "");
        return apiError(err.code, err.status, err.issues);
      }
      console.error("[api] unexpected error", err);
      return apiError("PROCESSING_FAILED", 500);
    }
  };
}

/** Like withUser, for instance-wide settings: only the owner (first account) gets through. */
export function withOwner<A extends unknown[]>(handler: (user: SessionUser, ...args: A) => Promise<Response>) {
  return withUser<A>(async (user, ...args) => {
    if (!(await isOwner(prisma, user.id))) return apiError("FORBIDDEN", 403);
    return handler(user, ...args);
  });
}
