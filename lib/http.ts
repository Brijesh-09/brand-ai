import "server-only";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function json(data: unknown, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

/** Wraps a route handler so thrown errors become friendly JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof HttpError) {
        return json({ error: err.message, code: err.code, ...err.extra }, err.status);
      }
      if (err instanceof ZodError) {
        return json({ error: "Some of the details you sent look invalid.", issues: err.issues }, 400);
      }
      const status = (err as { status?: number })?.status;
      if (status && status >= 400 && status < 600 && err instanceof Error) {
        return json({ error: err.message }, status);
      }
      console.error("[api] unhandled error", err);
      return json({ error: "Something went wrong on our side. Please try again." }, 500);
    }
  };
}
